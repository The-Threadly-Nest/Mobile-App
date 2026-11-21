import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { Text } from "./Typography";
import { Button } from "./Button";
import { colors, textStyles } from "@/shared/utils/designTokens";
import InAppPaymentWindow from "./InAppPaymentWindow";
import { isBachsCheckoutUrl } from "@/shared/utils/paymentNavigation";
import { API_BASE_URL } from "@/api/config";

interface PaymentStatus {
  enabled: boolean; sandbox?: boolean; currency?: string; amountDue?: string;
  phase?: "deposit" | "balance" | "full"; requestKey?: string;
  paid?: boolean; canCheckout?: boolean; needsReview?: boolean; message?: string;
}

export default function OrderPaymentPanel({ orderId, showUnavailable = false, embedded = false, fillSpace = false, autoStart = false, openInPaymentPage = false, onBusyChange, onWindowChange }: { orderId: string; showUnavailable?: boolean; embedded?: boolean; fillSpace?: boolean; autoStart?: boolean; openInPaymentPage?: boolean; onBusyChange?: (busy: boolean) => void; onWindowChange?: (open: boolean) => void }) {
  const userId = useAuthStore(s => s.userId);
  const token = useAuthStore(s => s.token);
  const [status, setStatus] = useState<PaymentStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paymentWindow, setPaymentWindow] = useState<{ checkoutUrl: string; returnUrl: string; phase: string } | null>(null);
  useEffect(() => { onBusyChange?.(busy || Boolean(paymentWindow)); }, [busy, paymentWindow, onBusyChange]);
  useEffect(() => { onWindowChange?.(Boolean(paymentWindow)); }, [paymentWindow, onWindowChange]);
  useEffect(() => {
    // Close only after the server confirms the current instalment, not from a
    // browser event. A confirmed deposit advances the server phase to balance.
    if (paymentWindow && status?.enabled && (status.paid || (status.phase && status.phase !== paymentWindow.phase))) setPaymentWindow(null);
  }, [paymentWindow, status]);
  const submitting = useRef(false);
  const autoStarted = useRef(false);
  const active = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const sameSession = useCallback(() => active.current && useAuthStore.getState().token === token, [token]);

  const refresh = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    try {
      const next = await apiFetch<PaymentStatus>(`/api/payments/orders/${encodeURIComponent(orderId)}/status`, { silent: true, cache: "no-store", signal: request.signal });
      if (!request.signal.aborted && sameSession()) {
        setStatus(next);
        // Polling must not erase the checkout error before it can be read.
        if (next.paid) setError("");
      }
    } catch {
      // Never infer success or make a cached payment actionable when offline.
      if (!request.signal.aborted && sameSession()) {
        setStatus(previous => previous ? { ...previous, canCheckout: false } : null);
        setError("Couldn't verify payment status. Connect and check again.");
      }
    }
  }, [orderId, sameSession]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    setBusy(submitting.current);
    setStatus(null);
    void refresh();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, 15000);
    return () => { active.current = false; controller.current?.abort(); clearInterval(timer); subscription.remove(); };
  }, [refresh]));

  const pay = async () => {
    if (openInPaymentPage) { router.push({ pathname: "/(customer)/payment/[orderId]", params: { orderId } }); return; }
    if (submitting.current || !status?.canCheckout || !status.phase || !status.requestKey || !userId) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      // Write BEFORE POST and retain across process restarts and browser exits.
      // It is only an opaque UUID, scoped to this account/order/instalment.
      const storageKey = `owuja.payment.${userId}.${orderId}.${status.phase}`;
      let key = await SecureStore.getItemAsync(storageKey);
      if (!key) { key = status.requestKey; await SecureStore.setItemAsync(storageKey, key); }
      if (!sameSession()) return;
      const checkout = await apiFetch<{ status: string; checkoutUrl?: string; returnUrl?: string }>(`/api/payments/orders/${encodeURIComponent(orderId)}/checkout`, {
        method: "POST", headers: { "Idempotency-Key": key },
        body: JSON.stringify({ phase: status.phase }), silent: true, timeoutMs: 30000,
      });
      if (!sameSession()) return;
      if (checkout.checkoutUrl) {
        if (!isBachsCheckoutUrl(checkout.checkoutUrl)) throw new Error("Unexpected payment link. Please contact support.");
        setPaymentWindow({ checkoutUrl: checkout.checkoutUrl, returnUrl: checkout.returnUrl || `${API_BASE_URL}/api/payments/bachs/return`, phase: status.phase });
      }
      // A browser return/cancel never marks an order paid. Only signed,
      // provider-verified server records can change the status displayed here.
      if (sameSession()) await refresh();
    } catch (cause) {
      if (sameSession()) {
        await refresh();
        if (sameSession()) setError(cause instanceof Error ? cause.message : "Payment couldn't be confirmed. Check its status before retrying.");
      }
    } finally {
      submitting.current = false;
      if (sameSession()) setBusy(false);
    }
  };

  useEffect(() => {
    if (autoStart && status?.canCheckout && !autoStarted.current) {
      autoStarted.current = true;
      void pay();
    }
  }, [autoStart, status, pay]);

  const cardStyle = [styles.card, embedded && { padding: 0, marginBottom: 0, elevation: 0, shadowOpacity: 0 }];
  if (paymentWindow) return <View style={[cardStyle, fillSpace && { flex: 1, minHeight: 0 }]}><InAppPaymentWindow {...paymentWindow} fillSpace={fillSpace} onClose={() => { setPaymentWindow(null); void refresh(); }} /></View>;
  if (!userId) return showUnavailable ? <View style={cardStyle}><Text style={styles.title}>Refresh your session</Text><Text style={styles.body}>Please sign out and sign in again before paying. Your order is saved.</Text></View> : null;
  if (!status?.enabled) return showUnavailable ? <View style={cardStyle}>
    <Text style={styles.title}>{status ? "Payment unavailable" : "Checking checkout"}</Text>
    <Text style={styles.body}>{error || (status ? "Online payment is not available yet. Your order is saved but unpaid. Please try again later or contact the fashion house." : "Please wait while we check your order's payment details.")}</Text>
    <Button label="Check again" variant="secondary" onPress={() => void refresh()} />
  </View> : null;
  const amount = `${status.currency} ${Number(status.amountDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return <View style={cardStyle}>
    <Text style={styles.title}>{status.paid ? "Payment received" : busy ? "Preparing payment…" : status.needsReview ? "Verifying payment" : "Payment"}</Text>
    <Text style={styles.body}>{status.message}</Text>
    {!status.paid && <Text style={styles.amount}>{amount}</Text>}
    {error ? <Text accessibilityLiveRegion="polite" style={styles.body}>{error}</Text> : null}
    {status.canCheckout && <Button label={`${status.phase === "deposit" ? "Pay 50% deposit" : status.phase === "balance" ? "Pay balance" : "Pay in full"} (test)`} loading={busy} onPress={() => void pay()} />}
    <Button label="Check payment status" variant="secondary" disabled={busy} onPress={() => void refresh()} />
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.background, padding: 18, borderRadius: 8, gap: 12, marginBottom: 20, elevation: 2, shadowColor: colors.secondary, shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  title: { ...textStyles.titleSemibold, color: colors.secondary },
  body: { ...textStyles.bodyM, color: colors.additionalText },
  amount: { ...textStyles.headingL, color: colors.body },
});
