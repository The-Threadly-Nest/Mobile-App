import { z } from "zod";
import { estimatedNgnFee, moneyUnits, type PaymentCurrency } from "./payment-policy";

const sessionSchema = z.object({
  checkout_id: z.string().min(1), status: z.literal("completed"),
  payment_status: z.literal("succeeded"), amount: z.string(), currency: z.enum(["NGN", "USD"]),
  billing_currency: z.string().optional(), reference: z.string().min(1),
  payment_method: z.string().nullish(),
  metadata: z.object({ order_id: z.string().min(1) }),
  charge: z.object({ payment_id: z.string().min(1), status: z.literal("succeeded"), amount: z.string(), currency: z.enum(["NGN", "USD"]), fee_usd: z.string().nullish() }),
});

/** Only call on a fresh server-to-provider GET, never a redirect or client body.
 * This verifies collection, NOT settlement or permission to release funds.
 * The caller must atomically claim the unique payment ID in the durable ledger. */
export function verifyCollectedSession(payload: unknown, expected: {
  checkoutId: string; orderId: string; reference: string; amount: string; currency: PaymentCurrency;
}) {
  const session = sessionSchema.parse(payload);
  const amount = moneyUnits(expected.amount);
  if (amount <= 0n || session.checkout_id !== expected.checkoutId || session.reference !== expected.reference ||
      session.metadata.order_id !== expected.orderId || session.currency !== expected.currency ||
      session.charge.currency !== expected.currency ||
      (session.billing_currency !== undefined && session.billing_currency !== expected.currency) ||
      moneyUnits(session.amount) !== amount || moneyUnits(session.charge.amount) !== amount) {
    throw new Error("Payment verification failed. Manual reconciliation required.");
  }
  // fee_usd cannot be deducted from NGN without verified conversion evidence.
  let processingFee: string | null = null;
  if (expected.currency === "USD" && session.charge.fee_usd != null) {
    try { if (moneyUnits(session.charge.fee_usd) <= amount) processingFee = session.charge.fee_usd; } catch { /* Unknown fee remains pending. */ }
  }
  const paymentMethod = session.payment_method || "UNKNOWN";
  const estimatedFee = expected.currency === "NGN" ? estimatedNgnFee(expected.amount, paymentMethod) : null;
  return { paymentId: session.charge.payment_id, checkoutId: session.checkout_id, amount: expected.amount, currency: expected.currency, processingFee, estimatedFee, paymentMethod };
}

/** Fee evidence only: never marks an order paid or authorizes a payout. */
export function verifyPaymentFeeEvidence(payload: unknown, expected: {
  checkoutId: string; paymentId: string; reference: string; amount: string; currency: PaymentCurrency;
}) {
  const payment = z.object({
    payment_id: z.string(), checkout_id: z.string(), reference: z.string(),
    status: z.literal("succeeded"), amount: z.string(), currency: z.enum(["NGN", "USD"]),
    payment_method: z.string().nullish(),
    fees: z.object({ amount: z.string(), currency: z.string() }).nullish(),
  }).parse(payload);
  const amount = moneyUnits(expected.amount);
  if (payment.payment_id !== expected.paymentId || payment.checkout_id !== expected.checkoutId ||
      payment.reference !== expected.reference || payment.currency !== expected.currency || moneyUnits(payment.amount) !== amount) {
    throw new Error("Payment fee evidence does not match the collected payment.");
  }
  let processingFee: string | null = null;
  if (payment.fees?.currency === expected.currency) {
    const fee = moneyUnits(payment.fees.amount);
    if (fee > amount) throw new Error("Payment fee exceeds the collected amount.");
    processingFee = payment.fees.amount;
  }
  const paymentMethod = payment.payment_method || "UNKNOWN";
  return { paymentId: expected.paymentId, processingFee, paymentMethod,
    estimatedFee: expected.currency === "NGN" ? estimatedNgnFee(expected.amount, paymentMethod) : null };
}
