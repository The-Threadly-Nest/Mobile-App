import { z } from "zod";
import { estimatedNgnFee, moneyUnits, type PaymentCurrency } from "./payment-policy";

const sessionSchema = z.object({
  checkout_id: z.string().min(1), status: z.literal("completed"),
  payment_status: z.literal("succeeded"), amount: z.string(), currency: z.enum(["NGN", "USD"]),
  billing_currency: z.string().optional(), reference: z.string().min(1),
  payment_method: z.string().optional(),
  metadata: z.object({ order_id: z.string().min(1) }),
  charge: z.object({ payment_id: z.string().min(1), status: z.literal("succeeded"), amount: z.string(), currency: z.enum(["NGN", "USD"]), fee_usd: z.string().optional() }),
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
  if (expected.currency === "USD" && session.charge.fee_usd !== undefined) {
    try { if (moneyUnits(session.charge.fee_usd) <= amount) processingFee = session.charge.fee_usd; } catch { /* Unknown fee remains pending. */ }
  }
  const paymentMethod = session.payment_method || "UNKNOWN";
  const estimatedFee = expected.currency === "NGN" ? estimatedNgnFee(expected.amount, paymentMethod) : null;
  return { paymentId: session.charge.payment_id, checkoutId: session.checkout_id, amount: expected.amount, currency: expected.currency, processingFee, estimatedFee, paymentMethod };
}
