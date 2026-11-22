import { Controller, Get, Post, HttpCode, Inject, Injectable, NotFoundException, ConflictException, UseGuards, Header, BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { PaymentCheckoutService } from "./payment-checkout.service";
import { PaymentJournal } from "./payment-journal";
import { randomUUID } from "node:crypto";
import { balanceIsDue, moneyUnits } from "./payment-policy";
import { SessionGuard, RolesGuard, AllowedRoles } from "../../core/auth/access.guards";
import { EndpointRateGuard, RateLimit } from "../../core/http/endpoint-rate.guard";
import { RequestInput, type EndpointContext } from "../../core/http/endpoint-input";
import { DatabaseService } from "../../core/database/database.service";
import { isReadyOrder } from "../../lib/order-fulfillment";
import { paymentSchedule } from "./payment-policy";

@Injectable()
export class PaymentsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService, @Inject(PaymentJournal) private readonly journal: PaymentJournal) {}

  async status(input: EndpointContext) {
    // Until sandbox configuration exists, do not query tables that may not yet
    // be migrated or expose payment controls in existing production builds.
    if (process.env.BACHS_PAYMENTS_MODE !== "sandbox" || !process.env.BACHS_API_KEY?.startsWith("sk_sandbox_") || !process.env.BACHS_WEBHOOK_SECRET || !process.env.BACHS_ACCOUNT_ID || !process.env.BACHS_SUCCESS_URL) return { enabled: false };
    let quote;
    try { quote = await this.quote(input); } catch (error) {
      if (error instanceof ConflictException) return { enabled: false };
      throw error;
    }
    const attempts = await this.journal.customerAttempts(quote.orderId, input.authUserId!);
    const invalid = attempts.some(a => a.currency !== quote.currency || moneyUnits(a.amount) !== moneyUnits(a.phase === "balance" ? quote.balance : quote.deposit));
    const collected = attempts.filter(a => a.state === "collected");
    const paidUnits = collected.reduce((sum, a) => sum + moneyUnits(a.amount), 0n);
    const paid = !invalid && paidUnits === moneyUnits(quote.total);
    const hasDeposit = collected.some(a => a.phase === "deposit");
    const productionStarted = balanceIsDue(quote.status);
    const phase = quote.customFit ? hasDeposit ? "balance" : "deposit" : "full";
    const attempt = attempts.find(a => a.phase === phase);
    const needsReview = invalid || attempt?.state === "submitting" || attempt?.state === "review";
    return {
      enabled: true, sandbox: true, currency: quote.currency, total: quote.total,
      amountDue: paid ? "0.00" : phase === "balance" ? quote.balance : quote.deposit,
      phase, paid, awaitingProduction: !paid && phase === "balance" && !productionStarted,
      needsReview, canCheckout: !paid && !needsReview && (phase !== "balance" || productionStarted),
      requestKey: randomUUID(),
      message: paid ? "Payment received. Funds remain held by Owuja." : needsReview ? "Your payment is being verified. Do not pay again." : phase === "balance" && !productionStarted ? "Deposit received. The balance is due when production starts." : "Sandbox checkout — test payments only.",
    };
  }

  async quote(input: EndpointContext<unknown>) {
    // Ownership is part of the query: another customer's order is indistinguishable
    // from a nonexistent ID, and the runtime RLS client remains in use.
    if (!input.authUserId) throw new NotFoundException("Order not found.");
    const order = await this.database.client.order.findFirst({
      where: { id: input.params.orderId, customer: { userId: input.authUserId } },
      include: { invoice: true, fashionHouse: { select: { currency: true } } },
    });
    if (!order) throw new NotFoundException("Order not found.");
    if (["declined", "cancelled"].includes(order.status)) throw new ConflictException("Payment is unavailable for this order.");
    const customFit = !isReadyOrder(order.items);
    // Ready-to-wear has an agreed catalog price already. A manual invoice and
    // seller bank details must not prevent immediate platform-held checkout.
    const invoice = order.invoice || (!customFit ? {
      subtotal: order.price, taxAmount: Math.round(order.price * 0.075),
      total: order.price + Math.round(order.price * 0.075),
      currency: order.fashionHouse.currency, paymentStatus: "unpaid",
    } : null);
    if (!invoice) throw new ConflictException("The fashion house must agree the price and generate an invoice first.");
    if (invoice.paymentStatus === "paid") throw new ConflictException("This invoice is already paid.");
    if (![invoice.subtotal, invoice.taxAmount, invoice.total].every(n => Number.isSafeInteger(n) && n >= 0) ||
        invoice.subtotal !== order.price || invoice.total !== invoice.subtotal + invoice.taxAmount || invoice.total <= 0) {
      throw new ConflictException("The invoice needs review before payment.");
    }
    if (!["NGN", "USD"].includes(invoice.currency)) throw new ConflictException("This checkout currency is not supported yet.");
    return {
      orderId: order.id, status: order.status, currency: invoice.currency, total: `${invoice.total}.00`,
      ...paymentSchedule(`${invoice.total}.00`, customFit), customFit,
      commissionPercent: 10, processingFeesPaidBy: "seller",
      // Informational only. Do not enable a Pay button from this quote, or infer
      // remaining payable from the legacy invoice's unpaid/paid flag.
      checkoutEnabled: false, releaseEnabled: false,
    };
  }
}

@Controller("api/payments")
@UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
@AllowedRoles("customer")
export class PaymentsController {
  constructor(@Inject(PaymentsService) private readonly service: PaymentsService, @Inject(PaymentCheckoutService) private readonly checkoutService: PaymentCheckoutService) {}

  @Get("orders/:orderId/status")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @RateLimit("payment-status", 60, 60000, true)
  status(@RequestInput({}) input: EndpointContext) { return this.service.status(input); }

  @Post("orders/:orderId/checkout")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @RateLimit("payment-checkout", 10, 60000, true, { max: 3, windowMs: 10000 })
  async checkout(@RequestInput({ body: z.object({ phase: z.enum(["deposit", "balance", "full"]) }).strict() }) input: EndpointContext<{ phase: "deposit" | "balance" | "full" }>) {
    const key = z.string().uuid().safeParse(input.headers["idempotency-key"]);
    if (!key.success) throw new BadRequestException("Supply one UUID Idempotency-Key and reuse it when retrying this payment.");
    const quote = await this.service.quote(input);
    return this.checkoutService.checkout({ orderId: input.params.orderId, customerId: input.authUserId!, key: key.data, phase: input.body.phase, quote });
  }

  @Get("orders/:orderId/quote")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @RateLimit("payment-quote", 60, 60000, true)
  quote(@RequestInput({}) input: EndpointContext) { return this.service.quote(input); }
}
