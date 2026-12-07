import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../../core/database/database.service";
import { isReadyOrder } from "../../lib/order-fulfillment";
import { decimalMoney, moneyUnits, paymentSchedule, commissionUnits } from "./payment-policy";
import { BachsSandboxClient } from "./bachs-client";
import { verifyCollectedSession, verifyPaymentFeeEvidence } from "./payment-verification";
import { appLogger } from "../../core/logging";

export interface PaymentAttempt {
  id: string; orderId: string; customerId: string; phase: string; fingerprint: string;
  amount: string; currency: "NGN" | "USD"; providerKey: string; requestBody: Record<string, unknown>;
  state: string; checkoutId: string | null; checkoutUrl: string | null; paymentId: string | null;
}

@Injectable()
export class PaymentJournal {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  // Internal journal only: caller must first verify order ownership using the
  // RLS-scoped client. Never expose arbitrary journal lookup/update endpoints.
  async reserve(input: { orderId: string; customerId: string; phase: string; fingerprint: string; key: string; amount: string; currency: string; body: (id: string) => Record<string, unknown> }) {
    return this.database.identityClient.$transaction(async tx => {
      // Lock the customer to serialize key reuse AND all order/phase attempts.
      // Locks are transaction-local and work across replicas and restarts.
      // The lock function returns PostgreSQL void, unsupported by Prisma's pg
      // adapter. Cast only the result; preserve the transaction-scoped lock.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.customerId}, 0))::text AS locked`;
      // Serialize checkout with seller discounts and reject a stale quoted amount.
      const current = await tx.$queryRaw<Array<{price:number;items:unknown}>>`SELECT price,items FROM orders WHERE id=${input.orderId} FOR UPDATE`;
      if(!current[0]) throw new ConflictException('Order no longer exists.');
      const total=current[0].price+Math.round(current[0].price*0.075);
      const schedule=paymentSchedule(`${total}.00`,!isReadyOrder(current[0].items));
      const expected=input.phase==='full'?`${total}.00`:input.phase==='balance'?schedule.balance:schedule.deposit;
      if(moneyUnits(input.amount)!==moneyUnits(expected)) throw new ConflictException('The order price changed. Refresh the order before paying.');
      const keys = await tx.$queryRaw<Array<{ fingerprint: string }>>`SELECT fingerprint FROM payment_request_keys WHERE "customerId"=${input.customerId} AND key=${input.key}`;
      if (keys[0] && keys[0].fingerprint !== input.fingerprint) throw new ConflictException("This payment key was already used for a different request.");
      const id = randomUUID();
      const body = JSON.stringify(input.body(id));
      await tx.$executeRaw`INSERT INTO payment_attempts (id,"orderId","customerId",phase,fingerprint,amount,currency,"providerKey","requestBody") VALUES (${id},${input.orderId},${input.customerId},${input.phase},${input.fingerprint},${input.amount}::numeric,${input.currency},${`owuja_${id}`},${body}::jsonb) ON CONFLICT ("orderId",phase) DO NOTHING`;
      const rows = await tx.$queryRaw<PaymentAttempt[]>`SELECT *, amount::text AS amount FROM payment_attempts WHERE "orderId"=${input.orderId} AND phase=${input.phase} FOR UPDATE`;
      const attempt = rows[0];
      if (!attempt || attempt.customerId !== input.customerId || attempt.fingerprint !== input.fingerprint) throw new ConflictException("This order's payment has changed. Reconciliation is required before another checkout.");
      await tx.$executeRaw`INSERT INTO payment_request_keys ("customerId",key,fingerprint,"attemptId") VALUES (${input.customerId},${input.key},${input.fingerprint},${attempt.id}) ON CONFLICT DO NOTHING`;
      return attempt;
    });
  }

  async claim(id: string): Promise<boolean> {
    const changed = await this.database.identityClient.$executeRaw`UPDATE payment_attempts SET state='submitting',"updatedAt"=now() WHERE id=${id} AND state='prepared'`;
    return changed === 1;
  }

  async opened(id: string, checkoutId: string, checkoutUrl: string) {
    // A fast webhook can have already collected the attempt: never downgrade it.
    await this.database.identityClient.$executeRaw`UPDATE payment_attempts SET "checkoutId"=${checkoutId},"checkoutUrl"=${checkoutUrl},state=CASE WHEN state='collected' THEN state ELSE 'open' END,"updatedAt"=now() WHERE id=${id} AND ("checkoutId" IS NULL OR "checkoutId"=${checkoutId}) AND state IN ('submitting','collected')`;
  }

  async findReference(id: string) {
    const rows = await this.database.identityClient.$queryRaw<PaymentAttempt[]>`SELECT *,amount::text AS amount FROM payment_attempts WHERE id=${id}`;
    return rows[0];
  }

  async collect(event: { id: string; hash: string; type: string }, attempt: PaymentAttempt, payment: { checkoutId: string; paymentId: string; processingFee?: string | null; estimatedFee?: string | null; paymentMethod?: string }) {
    return this.database.identityClient.$transaction(async tx => {
      const locked = await tx.$queryRaw<Array<{ state: string }>>`SELECT state FROM payment_attempts WHERE id=${attempt.id} FOR UPDATE`;
      const recorded = await tx.$executeRaw`INSERT INTO payment_webhook_events (id,"payloadHash",type,"attemptId") VALUES (${event.id},${event.hash},${event.type},${attempt.id}) ON CONFLICT DO NOTHING`;
      if (!recorded) {
        const events = await tx.$queryRaw<Array<{ payloadHash: string }>>`SELECT "payloadHash" FROM payment_webhook_events WHERE id=${event.id}`;
        if (events[0]?.payloadHash !== event.hash) throw new ConflictException("Payment event ID conflict.");
        return { received: true, duplicate: true };
      }
      // Unique paymentId also prevents the same charge crediting two attempts,
      // even if Bachs sends different event IDs for it. Roll back on conflict.
      const changed = await tx.$executeRaw`UPDATE payment_attempts SET state='collected',"checkoutId"=${payment.checkoutId},"paymentId"=${payment.paymentId},"updatedAt"=now() WHERE id=${attempt.id} AND ("checkoutId" IS NULL OR "checkoutId"=${payment.checkoutId}) AND ("paymentId" IS NULL OR "paymentId"=${payment.paymentId}) AND state IN ('submitting','open','collected')`;
      if (!changed) throw new ConflictException("Payment requires reconciliation.");
      await tx.$executeRaw`UPDATE payment_attempts SET "estimatedFee"=COALESCE("estimatedFee",${payment.estimatedFee ?? null}::numeric), "paymentMethod"=COALESCE("paymentMethod",${payment.paymentMethod ?? null}) WHERE id=${attempt.id}`;
      if (payment.processingFee != null) await tx.$executeRaw`UPDATE payment_attempts SET "processingFee"=COALESCE("processingFee",${payment.processingFee}::numeric) WHERE id=${attempt.id}`;
      // Ready stock is purchased, not a bespoke request requiring acceptance.
      // Advance only on verified full collection, in the same transaction.
      if (attempt.phase === "full") {
        const order = await tx.order.findUnique({ where: { id: attempt.orderId }, include: { invoice: true, fashionHouse: { select: { currency: true } } } });
        if (order && isReadyOrder(order.items)) {
          const total = order.invoice?.total ?? order.price + Math.round(order.price * 0.075);
          const currency = order.invoice?.currency ?? order.fashionHouse.currency;
          if (Number.isSafeInteger(total) && total > 0 && currency === attempt.currency && moneyUnits(`${total}.00`) === moneyUnits(attempt.amount)) {
            await tx.order.updateMany({ where: { id: order.id, status: { in: ["pending_admin_review", "order_placed", "pending", "booked"] } }, data: { status: "in_production" } });
          }
        }
      }
      const order = locked[0]?.state !== "collected" ? await tx.order.findUnique({ where: { id: attempt.orderId }, select: { fashionHouseId: true } }) : null;
      return { received: true, duplicate: false, notifyHouseId: order?.fashionHouseId };
    });
  }

  async depositCollected(orderId: string): Promise<boolean> {
    const rows = await this.database.identityClient.$queryRaw<Array<{ id: string }>>`SELECT id FROM payment_attempts WHERE "orderId"=${orderId} AND phase='deposit' AND state='collected'`;
    return rows.length === 1;
  }

  async customerAttempts(orderId: string, customerId: string) {
    return this.database.identityClient.$queryRaw<PaymentAttempt[]>`SELECT *,amount::text AS amount FROM payment_attempts WHERE "orderId"=${orderId} AND "customerId"=${customerId}`;
  }

  // Internal financial reads, defensively joined to the server-verified tenant.
  async houseCollections(houseId: string) {
    return this.database.identityClient.$queryRaw<Array<{ currency: string; collected: string; orders: number }>>`SELECT p.currency, SUM(p.amount)::text AS collected, COUNT(DISTINCT p."orderId")::int AS orders FROM payment_attempts p JOIN orders o ON o.id=p."orderId" WHERE o."fashionHouseId"=${houseId} AND p.state='collected' GROUP BY p.currency ORDER BY p.currency`;
  }

  async houseOrderAttempts(houseId: string, orderId: string) {
    return this.database.identityClient.$queryRaw<Array<{ phase: string; amount: string; currency: string; state: string; updatedAt: Date }>>`SELECT p.phase,p.amount::text AS amount,p.currency,p.state,p."updatedAt" FROM payment_attempts p JOIN orders o ON o.id=p."orderId" WHERE o."fashionHouseId"=${houseId} AND o.id=${orderId} ORDER BY p."createdAt",p.id`;
  }

  async houseEarnings(houseId: string, range?: { gte?: Date; lt?: Date }) {
    await this.refreshMissingFeeEvidence(houseId);
    const start = range?.gte ?? new Date(0);
    const end = range?.lt ?? new Date("9999-01-01T00:00:00Z");
    const rows = await this.database.identityClient.$queryRaw<Array<{ currency: string; collected: string; fees: string | null; missing: number; estimated: number; subtotal: number; total: number; status: string }>>`
      SELECT p.currency, SUM(p.amount)::text AS collected, SUM(COALESCE(p."processingFee",p."estimatedFee"))::text AS fees,
        COUNT(*) FILTER (WHERE p."processingFee" IS NULL AND p."estimatedFee" IS NULL)::int AS missing,
        COUNT(*) FILTER (WHERE p."processingFee" IS NULL AND p."estimatedFee" IS NOT NULL)::int AS estimated,
        COALESCE(i.subtotal,o.price)::int AS subtotal,
        COALESCE(i.total,o.price+ROUND(o.price*0.075))::int AS total, o.status
      FROM payment_attempts p JOIN orders o ON o.id=p."orderId"
      LEFT JOIN invoices i ON i."orderId"=o.id
      WHERE o."fashionHouseId"=${houseId} AND p.state='collected'
      GROUP BY o.id,p.currency,i.subtotal,i.total
      HAVING MAX(p."updatedAt") >= ${start} AND MAX(p."updatedAt") < ${end}`;
    const totals = new Map<string, { units: bigint; pending: boolean; estimated: boolean }>();
    for (const row of rows) {
      const current = totals.get(row.currency) ?? { units: 0n, pending: false, estimated: false };
      current.estimated ||= row.estimated > 0;
      if (!Number.isSafeInteger(row.subtotal) || row.subtotal <= 0 || !Number.isSafeInteger(row.total) || row.total < row.subtotal) {
        current.pending = true; totals.set(row.currency, current); continue;
      }
      const subtotal = moneyUnits(`${row.subtotal}.00`);
      const fees = row.fees === null ? 0n : moneyUnits(row.fees);
      const net = subtotal - commissionUnits(subtotal) - fees;
      if (row.missing > 0 || moneyUnits(row.collected) !== moneyUnits(`${row.total}.00`) || ["cancelled", "declined"].includes(row.status) || net < 0n) current.pending = true;
      else current.units += net;
      totals.set(row.currency, current);
    }
    return [...totals].map(([currency, value]) => ({ currency, sellerEarnings: value.pending ? null : decimalMoney(value.units), pending: value.pending, estimated: value.estimated }));
  }

  private async refreshMissingFeeEvidence(houseId: string) {
    if (process.env.BACHS_PAYMENTS_MODE !== "sandbox" || !process.env.BACHS_API_KEY?.startsWith("sk_sandbox_")) return;
    const attempts = await this.database.identityClient.$queryRaw<PaymentAttempt[]>`
      SELECT p.*,p.amount::text AS amount FROM payment_attempts p JOIN orders o ON o.id=p."orderId"
      WHERE o."fashionHouseId"=${houseId} AND p.state='collected'
        AND p."processingFee" IS NULL
        AND p."checkoutId" IS NOT NULL ORDER BY p."createdAt" LIMIT 3`;
    await Promise.all(attempts.map(async attempt => {
      if (!attempt.checkoutId || !/^[A-Za-z0-9_-]{1,150}$/.test(attempt.checkoutId)) return;
      try {
        const provider = new BachsSandboxClient();
        let payment: { paymentId: string; processingFee: string | null; estimatedFee: string | null; paymentMethod: string };
        if (attempt.paymentId && /^[A-Za-z0-9_-]{1,150}$/.test(attempt.paymentId)) {
          const details = await provider.request<unknown>(`/v1/payments/${attempt.paymentId}`, { timeoutMs: 4000 });
          payment = verifyPaymentFeeEvidence(details, { checkoutId: attempt.checkoutId, paymentId: attempt.paymentId, reference: attempt.id, amount: attempt.amount, currency: attempt.currency });
        } else {
          const fresh = await provider.request<unknown>(`/v1/checkout-sessions/${attempt.checkoutId}`, { timeoutMs: 4000 });
          payment = verifyCollectedSession(fresh, { checkoutId: attempt.checkoutId, orderId: attempt.orderId, reference: attempt.id, amount: attempt.amount, currency: attempt.currency });
        }
        // No payment state/date changes, provider writes, or notifications.
        await this.database.identityClient.$executeRaw`UPDATE payment_attempts SET
          "processingFee"=COALESCE("processingFee",${payment.processingFee}::numeric),
          "estimatedFee"=COALESCE("estimatedFee",${payment.estimatedFee}::numeric),
          "paymentMethod"=CASE WHEN "paymentMethod" IS NULL OR "paymentMethod"='UNKNOWN' THEN ${payment.paymentMethod} ELSE "paymentMethod" END
          WHERE id=${attempt.id} AND state='collected' AND "paymentId"=${payment.paymentId}`;
        if (payment.processingFee === null && payment.estimatedFee === null) appLogger.warn("Seller earnings pending: verified checkout has no supported fee/payment method evidence.");
      } catch (error) {
        // No credentials, customer data or provider bodies in diagnostics.
        appLogger.warn(error instanceof Error && error.name === "ZodError"
          ? "Seller earnings pending: provider checkout response did not match the verification schema."
          : "Seller earnings pending: provider lookup or payment verification failed. Check Bachs API read access and server logs.");
      }
    }));
  }
}
