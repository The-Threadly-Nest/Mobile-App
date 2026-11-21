import React, { useCallback, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { Text } from "./Typography";
import { colors, textStyles } from "@/shared/utils/designTokens";

interface SellerPayments {
  enabled: boolean; sandbox?: boolean; currency?: string; collected?: string; balance?: string | null;
  label?: string; paid?: boolean; depositPaid?: boolean; needsReview?: boolean;
  currencies?: Array<{ currency: string; collected: string; orders: number }>;
  payments?: Array<{ phase: string; amount: string; currency: string; state: string; updatedAt: string }>;
}
const amount = (currency: string, value: string) => `${currency} ${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const phaseLabels: Record<string, string> = { full: "Full payment", deposit: "Deposit", balance: "Balance" };
const stateLabels: Record<string, string> = { prepared: "Not submitted", submitting: "Needs verification", open: "Awaiting payment", collected: "Received", review: "Needs review" };

export default function SellerPaymentCard({ orderId }: { orderId?: string }) {
  const token = useAuthStore(s => s.token);
  const [data, setData] = useState<SellerPayments | null>(null);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const endpoint = orderId ? `/api/payments/seller/orders/${encodeURIComponent(orderId)}` : "/api/payments/seller/summary";
  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    try {
      const next = await apiFetch<SellerPayments>(endpoint, { silent: true, cache: "no-store", signal: controller.signal });
      if (!controller.signal.aborted && useAuthStore.getState().token === token) { setData(next); setError(false); }
    } catch {
      if (!controller.signal.aborted && useAuthStore.getState().token === token) setError(true);
    }
  }, [endpoint, token]);

  useFocusEffect(useCallback(() => {
    setData(null); setError(false); void load();
    const listener = AppState.addEventListener("change", state => { if (state === "active") void load(); });
    const timer = setInterval(() => { if (AppState.currentState === "active") void load(); }, 20000);
    return () => { request.current?.abort(); listener.remove(); clearInterval(timer); };
  }, [load]));

  if ((!data && !error) || data?.enabled === false) return null;
  return <View style={styles.card}>
    <View style={styles.header}>
      <Text style={styles.title}>{orderId ? "Online payment" : "Online payments · all time"}</Text>
      {data?.sandbox && <View style={styles.badge}><Text style={styles.badgeText}>Test</Text></View>}
    </View>
    {error && <Text accessibilityLiveRegion="polite" style={styles.body}>Couldn't refresh payments. Any figures below may be out of date.</Text>}
    {data && orderId ? <>
      <Text style={styles.status}>{data.label}</Text>
      <View style={styles.row}><Text style={styles.body}>Received (gross)</Text><Text style={styles.value}>{amount(data.currency || "", data.collected || "0")}</Text></View>
      <View style={styles.row}><Text style={styles.body}>Customer balance</Text><Text style={styles.value}>{data.balance === null || data.balance === undefined ? "Awaiting final price" : amount(data.currency || "", data.balance)}</Text></View>
      {data.payments?.map(payment => <View key={payment.phase} style={styles.paymentRow}>
        <View style={{ flex: 1, gap: 3 }}><Text style={styles.value}>{phaseLabels[payment.phase] || "Payment"}</Text><Text style={styles.caption}>{stateLabels[payment.state] || "Needs review"}</Text></View>
        <Text style={styles.value}>{amount(payment.currency, payment.amount)}</Text>
      </View>)}
      {!data.payments?.length && <Text style={styles.body}>No verified online payment for this order yet.</Text>}
    </> : data ? data.currencies?.length ? data.currencies.map(item => <View key={item.currency} style={{ gap: 6 }}>
      <Text style={styles.amount}>{amount(item.currency, item.collected)}</Text>
      <Text style={styles.body}>{item.orders} order{item.orders === 1 ? "" : "s"} with verified payment</Text>
    </View>) : <Text style={styles.body}>No verified test payments yet. They will appear here after Bachs confirms payment.</Text> : null}
    {data && <Text style={styles.caption}>Test collections recorded with Owuja, before processing fees. Seller release is not enabled; these are not withdrawable earnings.</Text>}
    <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.refresh}><Text style={styles.refreshText}>Refresh payments</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.background, borderRadius: 8, padding: 18, marginBottom: 22, gap: 12, elevation: 2, shadowColor: colors.secondary, shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  header: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  title: { ...textStyles.titleSemibold, color: colors.secondary, flex: 1 },
  badge: { backgroundColor: colors.primary, borderRadius: 36, paddingVertical: 5, paddingHorizontal: 12 },
  badgeText: { ...textStyles.captionMedium, color: colors.body },
  body: { ...textStyles.bodyM, color: colors.additionalText, flexShrink: 1 },
  caption: { ...textStyles.caption, color: colors.additionalText },
  value: { ...textStyles.bodyMSemibold, color: colors.secondary, flexShrink: 1 },
  amount: { ...textStyles.headingL, color: colors.secondary },
  status: { ...textStyles.bodyLSemibold, color: colors.secondary },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, flexWrap: "wrap" },
  paymentRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, backgroundColor: colors.grey, borderRadius: 8, padding: 12 },
  refresh: { alignSelf: "flex-start", backgroundColor: colors.secondary, borderRadius: 36, paddingHorizontal: 18, minHeight: 44, justifyContent: "center" },
  refreshText: { ...textStyles.bodyMSemibold, color: colors.background },
});
