// Money calculations use integer hundredths internally. Bachs receives decimal
// strings, never minor-unit integers. No live credentials or I/O in this module.
export type PaymentCurrency = "NGN" | "USD";
export const OWUJA_COMMISSION_BPS = 0;
export const commissionUnits = (subtotal: bigint) => (subtotal * BigInt(OWUJA_COMMISSION_BPS) + 5000n) / 10000n;
// Published Bachs NGN checkout rates. Estimates only, never payout evidence.
// Round per collected charge (including VAT), then apply the transfer cap.
export function estimatedNgnFee(amount: string, method: string): string | null {
  const units = moneyUnits(amount);
  if (["BANK_TRANSFER", "NGN_BANK_TRANSFER"].includes(method)) {
    const fee = (units * 150n + 5000n) / 10000n;
    return decimalMoney(fee > 200000n ? 200000n : fee);
  }
  if (["CARD", "NGN_CARD"].includes(method)) return decimalMoney((units * 200n + 5000n) / 10000n);
  return null;
}
export function balanceIsDue(status: string): boolean {
  // Sourcing fabric is not the same as production having started.
  return ["in_production", "quality_check", "ready", "ready_for_pickup", "completed", "delivered"].includes(status);
}
export function moneyUnits(value: string): bigint {
  if (typeof value !== "string" || !/^\d{1,15}(?:\.\d{1,2})?$/.test(value)) throw new Error("Invalid payment amount.");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function decimalMoney(units: bigint): string {
  if (units < 0n) throw new Error("Payment amount cannot be negative.");
  return `${units / 100n}.${String(units % 100n).padStart(2, "0")}`;
}
export function paymentSchedule(total: string, customFit: boolean) {
  const full = moneyUnits(total);
  if (full <= 0n) throw new Error("Agree a positive price before requesting payment.");
  // An odd cent belongs to the deposit; the two instalments always total exactly.
  const deposit = customFit ? (full + 1n) / 2n : full;
  return { deposit: decimalMoney(deposit), balance: decimalMoney(full - deposit), balanceDueAt: customFit ? "in_production" : null };
}
export function releaseBreakdown(input: {
  merchandiseSubtotal: string; actualProcessingFees: string;
  customerConfirmed: boolean; fullyPaid: boolean; settled: boolean;
  sellerVerified: boolean; disputed: boolean; refunded: boolean;
  orderStatus: string;
}) {
  if (input.customerConfirmed !== true || input.fullyPaid !== true || input.settled !== true || input.sellerVerified !== true || input.disputed !== false || input.refunded !== false || !["completed", "delivered"].includes(input.orderStatus)) {
    throw new Error("Payment cannot be released yet.");
  }
  const subtotal = moneyUnits(input.merchandiseSubtotal);
  const fees = moneyUnits(input.actualProcessingFees);
  if (subtotal <= 0n) throw new Error("A positive merchandise subtotal is required.");
  // Commission is on merchandise, not VAT. Tax remains separately accounted for.
  const commission = commissionUnits(subtotal);
  const seller = subtotal - commission - fees;
  if (seller <= 0n) throw new Error("Fees exceed the seller's payable earnings. Manual review required.");
  return { commission: decimalMoney(commission), processingFees: decimalMoney(fees), sellerEarnings: decimalMoney(seller) };
}
