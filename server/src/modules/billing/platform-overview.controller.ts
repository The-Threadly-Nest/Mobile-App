import { Controller, Get, Header, Inject, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { SessionGuard, PlatformAdminGuard } from "../../core/auth/access.guards";
import { DatabaseService } from "../../core/database/database.service";
import { RequestInput, type ValidatedInput } from "../../core/http/endpoint-input";
import { EndpointRateGuard, RateLimit } from "../../core/http/endpoint-rate.guard";
import { decimalMoney, moneyUnits, commissionUnits } from "./payment-policy";
import { isReadyOrder } from "../../lib/order-fulfillment";

const schema = { query: z.object({ days: z.enum(["30", "90", "180"]).default("30"), orderPage: z.coerce.number().int().min(1).max(100000).default(1) }) };

@Controller("api/platform/overview")
@UseGuards(SessionGuard, PlatformAdminGuard, EndpointRateGuard)
export class PlatformOverviewController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get() @Header("Cache-Control", "no-store") @RateLimit("platform-overview", 30, 60000, true)
  async overview(@RequestInput(schema) input: ValidatedInput<typeof schema>) {
    const db = this.database.identityClient;
    const days = Number(input.query.days), now = new Date();
    const since = new Date(now.getTime() - days * 86400000);
    const [orders, houses, customers, active, statuses, daily, recent, collected, earnings, tables, latestOrders, latestHouses] = await Promise.all([
      db.order.count(), db.fashionHouse.count(), db.user.count({ where: { role: "customer" } }),
      db.order.count({ where: { status: { notIn: ["completed", "delivered", "declined", "cancelled"] } } }),
      db.order.groupBy({ by: ["status"], _count: { _all: true } }),
      db.$queryRaw<Array<{ day: Date; count: number }>>`SELECT date_trunc('day',"createdAt") AS day,count(*)::int AS count FROM orders WHERE "createdAt">=${since} GROUP BY 1 ORDER BY 1`,
      db.$queryRaw<Array<{ id: string; orderId: string; shopName: string; customerName: string; amount: string; currency: string; state: string; createdAt: Date }>>`SELECT p.id,p."orderId",h."shopName",c.name AS "customerName",p.amount::text,p.currency,p.state,p."createdAt" FROM payment_attempts p JOIN orders o ON o.id=p."orderId" JOIN fashion_houses h ON h.id=o."fashionHouseId" JOIN customers c ON c.id=o."customerId" ORDER BY p."createdAt" DESC,p.id LIMIT 8`,
      db.$queryRaw<Array<{ currency: string; amount: string; count: number }>>`SELECT currency,sum(amount)::text AS amount,count(*)::int AS count FROM payment_attempts WHERE state='collected' GROUP BY currency ORDER BY currency`,
      db.$queryRaw<Array<{ currency: string; subtotal: string; total: string | null; items: unknown; paid: string; fees: string | null; valid: boolean; estimated: boolean }>>`SELECT p.currency,COALESCE(i.subtotal,o.price)::text AS subtotal,i.total::text AS total,o.items,sum(CASE WHEN p.state='collected' THEN p.amount ELSE 0 END)::text AS paid,CASE WHEN bool_and(COALESCE(p."processingFee",p."estimatedFee") IS NOT NULL AND p."paymentId" IS NOT NULL) THEN sum(COALESCE(p."processingFee",p."estimatedFee"))::text END AS fees,bool_or(p."processingFee" IS NULL AND p."estimatedFee" IS NOT NULL) AS estimated,bool_and(p.state='collected' AND p.currency=COALESCE(i.currency,h.currency)) AND o.status NOT IN ('declined','cancelled') AND o."cancellationRequestedAt" IS NULL AS valid FROM payment_attempts p JOIN orders o ON o.id=p."orderId" JOIN fashion_houses h ON h.id=o."fashionHouseId" LEFT JOIN invoices i ON i."orderId"=o.id GROUP BY o.id,i.id,h.id,p.currency`,
      db.$queryRaw<Array<{ kyc: string | null; reviews: string | null }>>`SELECT to_regclass('seller_prembly_sessions')::text AS kyc,to_regclass('payout_reviews')::text AS reviews`,
      db.order.findMany({ take: 25, skip: (input.query.orderPage - 1) * 25, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { id: true, itemName: true, items: true, status: true, createdAt: true, customer: { select: { name: true } }, fashionHouse: { select: { shopName: true } } } }),
      db.fashionHouse.findMany({ take: 8, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: { id: true, shopName: true, location: true, phone: true, createdAt: true, currency:true, _count: { select: { orders: true, staff: true, customers:true } } } }),
    ]);
    const buckets = Array.from({ length: 6 }, (_, index) => ({ start: new Date(since.getTime() + index * days * 86400000 / 6).toISOString(), count: 0 }));
    for (const day of daily) {
      const index = Math.min(5, Math.max(0, Math.floor((day.day.getTime() - since.getTime()) / (days * 86400000 / 6))));
      buckets[index].count += day.count;
    }
    const shares = new Map<string, { commission: bigint; seller: bigint; pending: number; calculated: number; estimated: boolean }>();
    for (const order of earnings) {
      const share = shares.get(order.currency) ?? { commission: 0n, seller: 0n, pending: 0, calculated: 0, estimated: false };
      // Ready-to-wear checkout currently rounds VAT to whole naira/dollars.
      // Match that quote exactly; do not infer totals for unpriced custom orders.
      const expected = order.total !== null ? moneyUnits(order.total) : isReadyOrder(order.items) ? moneyUnits(`${Number(order.subtotal) + Math.round(Number(order.subtotal) * .075)}.00`) : null;
      if (order.valid && expected !== null && moneyUnits(order.paid) === expected && order.fees !== null) {
        const subtotal = moneyUnits(order.subtotal), commission = commissionUnits(subtotal);
        const net = subtotal - commission - moneyUnits(order.fees);
        if (net > 0n) { share.commission += commission; share.seller += net; share.calculated++; share.estimated ||= order.estimated; } else share.pending++;
      } else share.pending++;
      shares.set(order.currency, share);
    }
    const [verification, reviews] = await Promise.all([
      tables[0]?.kyc ? db.$queryRaw<Array<{ count: number }>>`SELECT count(*)::int AS count FROM (SELECT DISTINCT ON ("houseId",mode) state FROM seller_prembly_sessions ORDER BY "houseId",mode,"createdAt" DESC) latest WHERE state IN ('started','review')` : null,
      tables[0]?.reviews ? db.$queryRaw<Array<{ count: number }>>`SELECT count(*)::int AS count FROM payout_reviews WHERE state='awaiting_code'` : null,
    ]);
    const houseRevenue = await db.$queryRaw<Array<{houseId:string;currency:string;amount:string}>>`SELECT o."fashionHouseId" AS "houseId",p.currency,sum(p.amount)::text AS amount FROM payment_attempts p JOIN orders o ON o.id=p."orderId" WHERE p.state='collected' GROUP BY o."fashionHouseId",p.currency`;
    return {
      name: input.authEmail?.split("@")[0] || "Admin", mode: process.env.BACHS_PAYMENTS_MODE || "disabled", updatedAt: now.toISOString(),
      totals: { orders, houses, customers, activeOrders: active },
      statuses: statuses.map(row => ({ status: row.status, count: row._count._all })),
      activity: { days, buckets, total: daily.reduce((sum, row) => sum + row.count, 0) },
      collections: collected, shares: [...shares].map(([currency, value]) => ({ currency, commission: decimalMoney(value.commission), seller: value.calculated === 0 && value.pending > 0 ? null : decimalMoney(value.seller), pending: value.pending, calculated: value.calculated, estimated: value.estimated })),
      recent, latestOrders: latestOrders.map(({ items, ...order }) => ({ ...order, orderType: isReadyOrder(items) ? 'ready_to_wear' : 'custom_fit' })), orderPagination: { page: input.query.orderPage, hasMore: input.query.orderPage * 25 < orders }, latestHouses:latestHouses.map(house=>({...house,revenue:houseRevenue.filter(row=>row.houseId===house.id).map(({currency,amount})=>({currency,amount}))})), actions: { verification: verification?.[0]?.count ?? null, reviews: reviews?.[0]?.count ?? null },
      releaseEnabled: false,
    };
  }
}
