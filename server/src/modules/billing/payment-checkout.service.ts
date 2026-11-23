import { ConflictException, Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import { BachsSandboxClient } from "./bachs-client";
import { verifyBachsWebhook } from "./bachs-webhook";
import { verifyCollectedSession } from "./payment-verification";
import { PaymentJournal } from "./payment-journal";
import { balanceIsDue, moneyUnits, type PaymentCurrency } from "./payment-policy";
import { appLogger } from "../../core/logging";
import { sendNotificationToAdmin } from "../../lib/notifications";

const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const checkoutResponse = z.object({ checkout_id: z.string().regex(/^[A-Za-z0-9_-]{1,150}$/), checkout_url: z.string().url() });
const eventSchema = z.object({ id: z.string().min(1).max(150), type: z.literal("checkout.completed"), organization_id: z.string().min(1), data: z.object({ checkout_id: z.string().regex(/^[A-Za-z0-9_-]{1,150}$/), reference: z.string().uuid() }) });

@Injectable()
export class PaymentCheckoutService {
  constructor(@Inject(PaymentJournal) private readonly journal: PaymentJournal) {}
  private readonly provider = new BachsSandboxClient();

  private configured() {
    if (process.env.BACHS_PAYMENTS_MODE !== "sandbox" || !process.env.BACHS_API_KEY?.startsWith("sk_sandbox_") ||
        !process.env.BACHS_WEBHOOK_SECRET || !process.env.BACHS_ACCOUNT_ID) {
      throw new ServiceUnavailableException("Sandbox payments are not configured.");
    }
  }

  async checkout(input: { orderId: string; customerId: string; phase: "deposit" | "balance" | "full"; key: string; quote: { total: string; currency: string; deposit: string; balance: string; customFit: boolean; status: string } }) {
    this.configured();
    const currency = input.quote.currency as PaymentCurrency;
    if (input.quote.customFit ? input.phase === "full" : input.phase !== "full") throw new ConflictException("This payment instalment does not apply to this order.");
    if (input.phase === "balance" && (!await this.journal.depositCollected(input.orderId) || !balanceIsDue(input.quote.status))) {
      throw new ConflictException("The deposit must be received and production started before the balance is due.");
    }
    const amount = input.phase === "balance" ? input.quote.balance : input.quote.deposit;
    if (moneyUnits(amount) < (currency === "NGN" ? 10000n : 100n)) throw new ConflictException("This instalment is below the payment provider's minimum amount.");
    const returnUrl = z.string().url().safeParse(process.env.BACHS_SUCCESS_URL);
    if (!returnUrl.success || new URL(returnUrl.data).protocol !== "https:") throw new ServiceUnavailableException("The payment return URL is not configured.");
    // Bind the immutable request to the account AND credential scope. Key/account
    // rotation cannot accidentally retry a prior operation in a new scope.
    const fingerprint = hash(JSON.stringify({ orderId: input.orderId, customerId: input.customerId, phase: input.phase, total: input.quote.total, amount, currency, customFit: input.quote.customFit, returnUrl: returnUrl.data, account: process.env.BACHS_ACCOUNT_ID, credentialScope: hash(process.env.BACHS_API_KEY!) }));
    const attempt = await this.journal.reserve({ ...input, fingerprint, amount, currency, body: id => ({
      pricing: { currency, amount, price_type: "fixed" }, billing_currency: currency,
      payment_method_types: currency === "NGN" ? ["NGN_CARD", "NGN_BANK_TRANSFER"] : ["USD_CARD"],
      reference: id, metadata: { order_id: input.orderId }, success_url: returnUrl.data, expires_in_minutes: 60,
      // No transfer_data or X-Account-Id: collection stays in platform balance.
    }) });
    if (attempt.state === "collected") return { attemptId: attempt.id, status: "collected" };
    if (attempt.state === "open" && attempt.checkoutUrl) return { attemptId: attempt.id, status: "open", checkoutUrl: attempt.checkoutUrl, returnUrl: returnUrl.data };
    if (!await this.journal.claim(attempt.id)) throw new ConflictException("This payment is being processed or requires reconciliation. Do not create another payment.");
    // Claim is committed BEFORE network I/O. On timeout/crash it stays submitting,
    // never automatically re-posted, even after the provider's 24h cache expires.
    const parsedResponse = checkoutResponse.safeParse(await this.provider.request<unknown>("/v1/checkout-sessions", { body: attempt.requestBody, idempotencyKey: attempt.providerKey }));
    if (!parsedResponse.success) {
      appLogger.warn("Bachs checkout response did not match the expected checkout ID and URL format. Reconciliation required.");
      throw new ConflictException("The payment provider returned an unexpected checkout response. Your order is saved; contact support before paying again.");
    }
    const response = parsedResponse.data;
    const url = new URL(response.checkout_url);
    if (url.protocol !== "https:" || !["checkout.bachs.io", "sandbox-checkout.bachs.io"].includes(url.hostname) || url.username || url.password || url.port) throw new ServiceUnavailableException("Unexpected payment checkout URL. Reconciliation required.");
    await this.journal.opened(attempt.id, response.checkout_id, response.checkout_url);
    return { attemptId: attempt.id, status: "open", checkoutUrl: response.checkout_url, returnUrl: returnUrl.data };
  }

  async webhook(raw: Buffer, signature: string) {
    this.configured();
    if (!verifyBachsWebhook(raw, signature, process.env.BACHS_WEBHOOK_SECRET!)) throw new UnauthorizedException("Invalid payment signature.");
    let payload: unknown;
    try { payload = JSON.parse(raw.toString("utf8")); } catch { throw new ConflictException("Invalid payment event."); }
    const parsed = eventSchema.safeParse(payload);
    if (!parsed.success || parsed.data.organization_id !== process.env.BACHS_ACCOUNT_ID) throw new ConflictException("Unsupported payment event or account.");
    const event = parsed.data;
    const attempt = await this.journal.findReference(event.data.reference);
    if (!attempt || (attempt.checkoutId && attempt.checkoutId !== event.data.checkout_id)) throw new ConflictException("Unknown payment reference. Reconciliation required.");
    // The signed event is only a notification: obtain payment evidence directly
    // from Bachs rather than trusting the event's amount/status or a redirect.
    const fresh = await this.provider.request<unknown>(`/v1/checkout-sessions/${event.data.checkout_id}`);
    const verified = verifyCollectedSession(fresh, { checkoutId: event.data.checkout_id, orderId: attempt.orderId, reference: attempt.id, amount: attempt.amount, currency: attempt.currency });
    const result = await this.journal.collect({ id: event.id, hash: hash(raw), type: event.type }, attempt, verified);
    // Only the first committed collection transition may send a push. Different
    // webhook IDs for the same charge cannot trigger a second notification.
    if ("notifyHouseId" in result && result.notifyHouseId) {
      const label = attempt.phase === "deposit" ? "Deposit received" : attempt.phase === "balance" ? "Balance payment received" : "Payment received";
      await sendNotificationToAdmin(result.notifyHouseId, label,
        `${attempt.currency} ${Number(attempt.amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} received for your order.`,
        { screen: "seller-payment", orderId: attempt.orderId });
    }
    return { received: result.received, duplicate: result.duplicate };
  }
}
