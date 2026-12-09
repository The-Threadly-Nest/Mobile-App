import { ConflictException, Controller, Get, Header, Inject, Injectable, Post, UnauthorizedException, UseGuards } from "@nestjs/common";
import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { SessionGuard, PlatformAdminGuard, RolesGuard, AllowedRoles } from "../../core/auth/access.guards";
import { getOwnFashionHouseId } from "../../core/auth/account-identity";
import { DatabaseService } from "../../core/database/database.service";
import { RequestInput, type EndpointContext, type ValidatedInput } from "../../core/http/endpoint-input";
import { EndpointRateGuard, RateLimit } from "../../core/http/endpoint-rate.guard";
import { Prisma } from "../../generated/prisma/client";
import { sendPayoutApprovalEmail } from "../../lib/mailer";
import { isReadyOrder } from "../../lib/order-fulfillment";
import { decimalMoney, moneyUnits, commissionUnits } from "./payment-policy";

const requestSchema = { params: z.object({ orderId: z.string().uuid() }), body: z.object({ password: z.string().min(1).max(128) }).strict() };
const confirmSchema = { params: z.object({ orderId: z.string().uuid() }), body: z.object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).strict() };
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const externalBlocks = ["Bachs recipient and payout destination have not been verified.", "Settlement, refunds and disputes require fresh provider verification.", "Bank payout fees and release execution are not enabled."];
type Db = Prisma.TransactionClient;
type Challenge = { id: string; orderId: string; adminId: string; sessionHash: string; fingerprint: string; codeHash: string; attempts: number; expiresAt: Date; state: string };

@Injectable()
export class PayoutReviewsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  private secret() {
    const secret = process.env.PAYOUT_APPROVAL_SECRET;
    if (!secret || secret.length < 32) throw new ConflictException("Payout approval email security is not configured.");
    return secret;
  }
  private session(input: Pick<EndpointContext, "headers">) {
    const token = input.headers.authorization;
    if (typeof token !== "string" || !token.startsWith("Bearer ")) throw new UnauthorizedException();
    return hash(token);
  }
  private digest(id: string, fingerprint: string, admin: string, session: string, code: string) {
    return createHmac("sha256", this.secret()).update(JSON.stringify([id, fingerprint, admin, session, code])).digest("hex");
  }
  private async audit(tx: Db, orderId: string, admin: string, event: string) {
    await tx.$executeRaw`INSERT INTO payout_audit (id,"orderId","adminId",event) VALUES (${randomUUID()},${orderId},${admin},${event})`;
  }
  private async snapshot(tx: Db, orderId: string) {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { invoice: true, fashionHouse: { select: { id: true, shopName: true, currency: true, bankName: true, accountName: true, accountNumber: true } } } });
    if (!order) throw new ConflictException("This order is no longer available.");
    const payments = await tx.$queryRaw<Array<{ id: string; state: string; amount: string; currency: string; processingFee: string | null; paymentId: string | null }>>`SELECT id,state,amount::text,currency,"processingFee"::text,"paymentId" FROM payment_attempts WHERE "orderId"=${orderId} ORDER BY id`;
    const currency = order.invoice?.currency || order.fashionHouse.currency;
    const subtotal = order.invoice?.subtotal ?? order.price;
    const total = order.invoice?.total ?? (isReadyOrder(order.items) ? subtotal + Math.round(subtotal * .075) : null);
    const collected = payments.filter(p => p.state === "collected");
    const received = collected.reduce((sum, p) => sum + moneyUnits(p.amount), 0n);
    const feesKnown = collected.length > 0 && collected.every(p => p.processingFee !== null && p.paymentId !== null);
    const fees = feesKnown ? collected.reduce((sum, p) => sum + moneyUnits(p.processingFee!), 0n) : null;
    const base = Number.isSafeInteger(subtotal) && subtotal > 0 ? moneyUnits(`${subtotal}.00`) : 0n;
    const commission = commissionUnits(base);
    const net = fees === null ? null : base - commission - fees;
    const requests = await tx.$queryRaw<Array<{mode:string;createdAt:Date}>>`SELECT mode,"createdAt" FROM seller_withdrawal_requests WHERE "orderId"=${orderId} AND "houseId"=${order.fashionHouse.id}`;
    const identity = await this.verification(tx, order.fashionHouse.id);
    const bank = order.fashionHouse;
    const destination = bank.bankName && bank.accountName && bank.accountNumber
      ? { bankName: bank.bankName, accountName: bank.accountName, accountLast4: bank.accountNumber.slice(-4), verified: false as const }
      : null;
    // A bank edit must revoke the old approval even if the last four digits match.
    // These invoice fields are display information, not provider verification.
    const destinationFingerprint = hash(JSON.stringify([bank.bankName, bank.accountName, bank.accountNumber]));
    const blockers: string[] = [];
    if (!identity) blockers.push("Seller identity verification is required.");
    if (!requests.length || requests[0].mode !== process.env.BACHS_PAYMENTS_MODE) blockers.push("Seller must submit a withdrawal request.");
    if (!order.customerCollectedAt || !["completed", "delivered"].includes(order.status)) blockers.push("Customer must confirm collection.");
    if (order.cancellationRequestedAt) blockers.push("Cancellation requires review.");
    if (total === null || !Number.isSafeInteger(total) || total <= 0 || received !== moneyUnits(`${total}.00`) || payments.some(p => p.currency !== currency || p.state !== "collected")) blockers.push("Full payment must be verified with no unresolved attempts.");
    if (!feesKnown) blockers.push("Actual processing fees are missing; estimates cannot authorize payouts.");
    if (net === null || net <= 0n) blockers.push("Seller earnings cannot yet be approved.");
    const snapshot = { orderId, houseId: order.fashionHouse.id, shopName: order.fashionHouse.shopName, currency, mode: process.env.BACHS_PAYMENTS_MODE || "disabled", subtotal: decimalMoney(base), commission: decimalMoney(commission), processingFees: fees === null ? null : decimalMoney(fees), sellerEarnings: net !== null && net > 0n ? decimalMoney(net) : null, status: order.status, customerConfirmedAt: order.customerCollectedAt?.toISOString() ?? null, cancellationRequestedAt: order.cancellationRequestedAt?.toISOString() ?? null, payments };
    return { snapshot: { ...snapshot, destination }, fingerprint: hash(JSON.stringify({...snapshot, destinationFingerprint, request:requests[0] ?? null, identity})), blockers };
  }

  private async verification(tx: Db, houseId: string) {
    const mode = process.env.PREMBLY_MODE;
    if (!['sandbox','live'].includes(mode || '') || mode !== process.env.BACHS_PAYMENTS_MODE || !process.env.PREMBLY_WIDGET_ID || !process.env.PREMBLY_ORGANISATION_ID || process.env.PREMBLY_KYC_POLICY !== 'nin-or-bvn-face-liveness-v1') return false;
    const rows = await tx.$queryRaw<Array<{state:string}>>`SELECT state FROM seller_prembly_sessions WHERE "houseId"=${houseId} AND mode=${mode!} AND "widgetId"=${process.env.PREMBLY_WIDGET_ID} AND "organisationId"=${process.env.PREMBLY_ORGANISATION_ID} ORDER BY "createdAt" DESC,reference DESC LIMIT 1`;
    return rows[0]?.state === 'verified';
  }

  async sellerList(input: EndpointContext) {
    const houseId = getOwnFashionHouseId(input);
    const verified = await this.verification(this.database.identityClient, houseId);
    const orders = await this.database.identityClient.order.findMany({where:{fashionHouseId:houseId},orderBy:{updatedAt:'desc'},take:100,select:{id:true,itemName:true}});
    const rows = [];
    for (const order of orders) {
      const item = await this.snapshot(this.database.identityClient, order.id);
      if (!item.snapshot.payments.length) continue;
      const request = await this.database.identityClient.$queryRaw<Array<{mode:string}>>`SELECT mode FROM seller_withdrawal_requests WHERE "orderId"=${order.id}`;
      const review = await this.database.identityClient.$queryRaw<Array<{state:string;fingerprint:string}>>`SELECT state,fingerprint FROM payout_reviews WHERE "orderId"=${order.id}`;
      rows.push({orderId:order.id,itemName:order.itemName,currency:item.snapshot.currency,amount:item.snapshot.sellerEarnings,requested:request[0]?.mode===process.env.BACHS_PAYMENTS_MODE,state:review[0]?.fingerprint===item.fingerprint?review[0].state:'pending_review',blockers:item.blockers.filter(reason=>reason!=="Seller must submit a withdrawal request.")});
    }
    return {verified,sandbox:process.env.PREMBLY_MODE==='sandbox',releaseEnabled:false,rows};
  }

  async sellerRequest(input: EndpointContext) {
    const houseId = getOwnFashionHouseId(input);
    await this.database.identityClient.$transaction(async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payout:${input.params.orderId}`},0))::text`;
      const order = await tx.order.findFirst({where:{id:input.params.orderId,fashionHouseId:houseId},select:{id:true}});
      if (!order) throw new ConflictException('Order unavailable.');
      const item = await this.snapshot(tx,order.id);
      const blockers=item.blockers.filter(reason=>reason!=="Seller must submit a withdrawal request.");
      if(blockers.length) throw new ConflictException(blockers[0]);
      await tx.$executeRaw`INSERT INTO seller_withdrawal_requests ("orderId","houseId","requestedBy",mode) VALUES (${order.id},${houseId},${input.authUserId!},${process.env.BACHS_PAYMENTS_MODE!}) ON CONFLICT ("orderId") DO NOTHING`;
    });
    return {message:'Withdrawal requested. Awaiting platform admin review; no funds have moved.'};
  }

  async list() {
    const requested = await this.database.identityClient.$queryRaw<Array<{orderId:string}>>`SELECT "orderId" FROM seller_withdrawal_requests WHERE mode=${process.env.BACHS_PAYMENTS_MODE || 'disabled'} ORDER BY "createdAt" DESC LIMIT 100`;
    const ids = requested.map(row=>({id:row.orderId}));
    const reviews = ids.length ? await this.database.identityClient.$queryRaw<Array<{ orderId: string; fingerprint: string; state: string; approvedAt: Date | null }>>`SELECT "orderId",fingerprint,state,"approvedAt" FROM payout_reviews WHERE "orderId" IN (${Prisma.join(ids.map(o => o.id))})` : [];
    const rows = [];
    for (const { id } of ids) {
      const item = await this.snapshot(this.database.identityClient, id);
      if (!item.snapshot.payments.length) continue;
      const review = reviews.find(r => r.orderId === id);
      const { payments: _payments, ...publicSnapshot } = item.snapshot;
      rows.push({ ...publicSnapshot, blockers: item.blockers, reviewState: review?.fingerprint === item.fingerprint ? review.state : review ? "changed" : "not_reviewed", approvedAt: review?.fingerprint === item.fingerprint ? review.approvedAt : null });
    }
    const audit = await this.database.identityClient.$queryRaw<Array<{ orderId: string; event: string; createdAt: Date }>>`SELECT "orderId",event,"createdAt" FROM payout_audit ORDER BY "createdAt" DESC LIMIT 50`;
    return { releaseEnabled: false, externalBlocks, rows, audit, limit: 100, payoutFeeBearer: 'seller' };
  }

  async request(input: ValidatedInput<typeof requestSchema>) {
    this.secret();
    const admin = await this.database.identityClient.user.findUnique({ where: { id: input.authUserId! }, select: { passwordHash: true, email: true } });
    if (!admin?.passwordHash || !await bcrypt.compare(input.body.password, admin.passwordHash)) throw new UnauthorizedException("Password confirmation failed.");
    const id = randomUUID(), code = String(randomInt(100000, 1000000)), session = this.session(input);
    const prepared = await this.database.identityClient.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payout:${input.params.orderId}`},0))::text`;
      const item = await this.snapshot(tx, input.params.orderId);
      if (item.blockers.length) throw new ConflictException(item.blockers[0]);
      const prior = await tx.$queryRaw<Array<{ state: string; fingerprint: string }>>`SELECT state,fingerprint FROM payout_reviews WHERE "orderId"=${input.params.orderId} FOR UPDATE`;
      if (prior[0]?.state === "approved_held" && prior[0].fingerprint === item.fingerprint) throw new ConflictException("This review is already approved. Funds remain held.");
      await tx.$executeRaw`INSERT INTO payout_reviews ("orderId",fingerprint,snapshot,state) VALUES (${input.params.orderId},${item.fingerprint},${JSON.stringify(item.snapshot)}::jsonb,'awaiting_code') ON CONFLICT ("orderId") DO UPDATE SET fingerprint=EXCLUDED.fingerprint,snapshot=EXCLUDED.snapshot,state='awaiting_code',"approvedBy"=NULL,"approvedAt"=NULL,"updatedAt"=now()`;
      await tx.$executeRaw`UPDATE payout_challenges SET state='revoked' WHERE "orderId"=${input.params.orderId} AND state IN ('sending','sent')`;
      const digest = this.digest(id, item.fingerprint, input.authUserId!, session, code);
      await tx.$executeRaw`INSERT INTO payout_challenges (id,"orderId","adminId","sessionHash",fingerprint,"codeHash","expiresAt",state) VALUES (${id},${input.params.orderId},${input.authUserId!},${session},${item.fingerprint},${digest},now()+interval '5 minutes','sending')`;
      await this.audit(tx, input.params.orderId, input.authUserId!, "approval_code_requested");
      return item.snapshot;
    });
    try {
      await sendPayoutApprovalEmail(admin.email, code, input.params.orderId, `${prepared.currency} ${prepared.sellerEarnings}`, id);
      await this.database.identityClient.$executeRaw`UPDATE payout_challenges SET state='sent' WHERE id=${id} AND state='sending'`;
    } catch {
      await this.database.identityClient.$executeRaw`UPDATE payout_challenges SET state='failed' WHERE id=${id} AND state='sending'`;
      throw new ConflictException("The approval code could not be delivered. Request a new code.");
    }
    return { challengeId: id, message: "Code sent to your verified administrator email. Expires in 5 minutes. This approves review only; no money will move." };
  }

  async confirm(input: ValidatedInput<typeof confirmSchema>) {
    const session = this.session(input);
    const result = await this.database.identityClient.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payout:${input.params.orderId}`},0))::text`;
      const challenges = await tx.$queryRaw<Challenge[]>`SELECT * FROM payout_challenges WHERE id=${input.body.challengeId} FOR UPDATE`;
      const c = challenges[0];
      if (!c || c.orderId !== input.params.orderId || c.adminId !== input.authUserId || c.sessionHash !== session || c.state !== "sent" || c.attempts >= 5 || c.expiresAt <= new Date()) return false;
      // Return failure rather than throwing inside the transaction: attempts must commit.
      await tx.$executeRaw`UPDATE payout_challenges SET attempts=attempts+1 WHERE id=${c.id}`;
      const expected = this.digest(c.id, c.fingerprint, c.adminId, session, input.body.code);
      if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(c.codeHash, "hex"))) {
        await this.audit(tx, c.orderId, c.adminId, "approval_code_rejected");
        return false;
      }
      const current = await this.snapshot(tx, c.orderId);
      if (current.blockers.length || current.fingerprint !== c.fingerprint) {
        await tx.$executeRaw`UPDATE payout_challenges SET state='revoked' WHERE id=${c.id}`;
        await this.audit(tx, c.orderId, c.adminId, "approval_snapshot_changed");
        return false;
      }
      await tx.$executeRaw`UPDATE payout_challenges SET state='used' WHERE id=${c.id}`;
      await tx.$executeRaw`UPDATE payout_reviews SET state='approved_held',"approvedBy"=${c.adminId},"approvedAt"=now(),"updatedAt"=now() WHERE "orderId"=${c.orderId} AND fingerprint=${c.fingerprint}`;
      await this.audit(tx, c.orderId, c.adminId, "review_approved_funds_held");
      return true;
    });
    if (!result) throw new ConflictException("Code invalid, expired, already used, or order changed. Request a new code.");
    return { message: "Review approved. Funds remain held; bank payout execution is disabled.", releaseEnabled: false };
  }
}

@Controller("api/platform/payouts")
@UseGuards(SessionGuard, PlatformAdminGuard, EndpointRateGuard)
export class PayoutReviewsController {
  constructor(@Inject(PayoutReviewsService) private readonly service: PayoutReviewsService) {}
  @Get() @Header("Cache-Control", "no-store") @RateLimit("payout-list", 20, 60000, true)
  list() { return this.service.list(); }
  @Post(":orderId/code") @Header("Cache-Control", "no-store") @RateLimit("payout-code", 3, 900000, true)
  request(@RequestInput(requestSchema) input: ValidatedInput<typeof requestSchema>) { return this.service.request(input); }
  @Post(":orderId/confirm") @Header("Cache-Control", "no-store") @RateLimit("payout-confirm", 10, 900000, true)
  confirm(@RequestInput(confirmSchema) input: ValidatedInput<typeof confirmSchema>) { return this.service.confirm(input); }
}

@Controller('api/seller/withdrawals')
@UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
@AllowedRoles('admin')
export class SellerWithdrawalsController {
  constructor(@Inject(PayoutReviewsService) private readonly service:PayoutReviewsService) {}
  @Get() @Header('Cache-Control','no-store') @RateLimit('withdrawal-list',20,60000,true)
  list(@RequestInput({}) input:EndpointContext){return this.service.sellerList(input);}
  @Post(':orderId') @Header('Cache-Control','no-store') @RateLimit('withdrawal-request',5,60000,true)
  request(@RequestInput({params:z.object({orderId:z.string().uuid()}),body:z.object({}).strict()}) input:EndpointContext){return this.service.sellerRequest(input);}
}
