import { router } from "expo-router";
import { ApiError } from "./apiClient";
import { alertEmitter } from "./alertEmitter";

/** The server decides whether another purchase is safe; the phone never sends
 * a trusted paid flag or silently changes payment/order references. */
export function showRecentOrderWarning(error: unknown, repeat: (orderId: string) => void): boolean {
  if (!(error instanceof ApiError) || error.details.code !== "RECENT_ORDER") return false;
  const details = error.details.details;
  if (typeof details?.orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(details.orderId)) return false;
  const orderId = details.orderId as string;
  const viewOrder = () => router.push({ pathname: "/(customer)/orders/[orderId]", params: { orderId } });
  if (details.canRepeat === true) {
    alertEmitter.emit({ title: "You just ordered this", message: "You recently paid for this selection. Do you want to place a separate order for it again?", confirmLabel: "Order again", cancelLabel: "View order", onConfirm: () => repeat(orderId), onCancel: viewOrder });
  } else {
    alertEmitter.emit({ title: "You just ordered this", message: "This selection already has a recent order. Open it to check or continue payment instead of placing another.", confirmLabel: "Open order", cancelLabel: "Cancel", onConfirm: viewOrder });
  }
  return true;
}
