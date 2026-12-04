import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Check, Download, Share2 } from "lucide-react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Text } from "@/shared/components/Typography";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { apiFetch } from "@/shared/utils/apiClient";
import { generateOrderNumber } from "@/shared/utils/orderUtils";
import { formatCurrency, formatShortDate } from "@/shared/utils/formatters";
import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";

type Receipt = { orderId: string; customerName: string; shopName: string; itemName: string; subtotal: number; taxAmount: number; total: number; currency: string; paidAt: string; status: "paid"; sandbox: boolean };
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));

export default function ReceiptScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [revision, setRevision] = useState(0);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setReceipt(null);
    void apiFetch<Receipt>(`/api/payments/seller/orders/${encodeURIComponent(orderId)}/receipt`, { silent: true, cache: "no-store", signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReceipt(data); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Receipt couldn't load."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [orderId, revision]));
  const money = (value: number) => formatCurrency(value, receipt?.currency || "NGN");
  const exportReceipt = async (share: boolean) => {
    if (!receipt || exporting) return;
    setExporting(true); setError("");
    try {
      const number = generateOrderNumber(receipt.orderId);
      const html = `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/><style>body{font-family:Arial,sans-serif;color:#453332;padding:36px;max-width:580px;margin:auto}header{text-align:center;border-bottom:1px solid #dfdfdf;padding-bottom:24px}h1{font-size:26px;margin:12px 0}h2{font-size:32px}small,p{color:#404040}section{padding:20px 0;border-bottom:1px solid #dfdfdf}.row{display:flex;justify-content:space-between;gap:20px;margin:12px 0}.total{font-size:22px;font-weight:bold}footer{text-align:center;margin-top:28px;font-size:12px}</style></head><body><header><p>${escape(receipt.shopName)}</p><h1>Payment receipt</h1><p>Payment received${receipt.sandbox ? " · Test payment" : ""}</p><h2>${escape(money(receipt.total))}</h2></header><section><div class="row"><span>Order</span><strong>${escape(number)}</strong></div><div class="row"><span>Customer</span><strong>${escape(receipt.customerName)}</strong></div><div class="row"><span>Paid on</span><span>${escape(formatShortDate(receipt.paidAt))}</span></div></section><section><p>${escape(receipt.itemName)}</p><div class="row"><span>Subtotal</span><span>${escape(money(receipt.subtotal))}</span></div><div class="row"><span>VAT (7.5%)</span><span>${escape(money(receipt.taxAmount))}</span></div><div class="row total"><span>Total paid</span><span>${escape(money(receipt.total))}</span></div></section><footer>Owuja · Thank you for your purchase.</footer></body></html>`;
      if (!share) { await Print.printAsync({ html }); return; }
      const pdf = await Print.printToFileAsync({ html });
      if (!await Sharing.isAvailableAsync()) throw new Error("Sharing isn't available on this device.");
      await Sharing.shareAsync(pdf.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: `Receipt ${number}` });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Receipt couldn't be exported."); }
    finally { setExporting(false); }
  };
  return <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
    <View style={[styles.header, navigationHeaderLayout]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" style={navigationBackLayout(20)} onPress={() => router.back()}><BackArrowIcon color="#453332" /></Pressable>
      <Text style={[styles.title, navigationTitleLayout]}>Receipt</Text>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      {loading ? <ActivityIndicator accessibilityLabel="Loading receipt" color="#453332" /> : null}
      {error ? <View style={{ gap: 12 }}><Text accessibilityLiveRegion="polite" style={styles.muted}>{error}</Text>{!receipt && <Pressable onPress={() => setRevision(value => value + 1)}><Text style={styles.title}>Try again</Text></Pressable>}</View> : null}
      {receipt && <>
        <View style={styles.paper}>
          <Text style={[styles.title, styles.center]}>{receipt.shopName}</Text>
          <View style={styles.check}><Check color="#FFFFFF" size={30} /></View>
          <Text style={[styles.title, styles.center]}>Payment received</Text>
          <Text style={styles.amount}>{money(receipt.total)}</Text>
          {receipt.sandbox && <Text style={[styles.muted, styles.center]}>Test payment</Text>}
          <View style={styles.section}>
            <View style={styles.row}><Text style={styles.muted}>Order</Text><Text selectable style={styles.value}>{generateOrderNumber(receipt.orderId)}</Text></View>
            <View style={styles.row}><Text style={styles.muted}>Customer</Text><Text style={styles.value}>{receipt.customerName}</Text></View>
            <View style={styles.row}><Text style={styles.muted}>Paid on</Text><Text style={styles.value}>{formatShortDate(receipt.paidAt)}</Text></View>
          </View>
          <Text style={[styles.value, { textAlign: "left" }]}>{receipt.itemName}</Text>
          <View style={styles.row}><Text style={styles.muted}>Subtotal</Text><Text style={styles.value}>{money(receipt.subtotal)}</Text></View>
          <View style={styles.row}><Text style={styles.muted}>VAT (7.5%)</Text><Text style={styles.value}>{money(receipt.taxAmount)}</Text></View>
          <View style={[styles.row, styles.section]}><Text style={styles.title}>Total paid</Text><Text style={styles.title}>{money(receipt.total)}</Text></View>
          <Text style={[styles.muted, styles.center]}>Owuja · Thank you for your purchase.</Text>
        </View>
        <View style={styles.row}>
          <Pressable disabled={exporting} style={[styles.button, styles.outline]} onPress={() => void exportReceipt(true)}><Share2 size={18} color="#453332" /><Text style={styles.value}>Share</Text></Pressable>
          <Pressable disabled={exporting} style={[styles.button, { backgroundColor: "#F96951" }]} onPress={() => void exportReceipt(false)}><Download size={18} color="#000000" /><Text style={[[styles.value, { color: "#000000" }], { color: "#FFFFFF" }]}>{exporting ? "Preparing…" : "Save / Print"}</Text></Pressable>
        </View>
      </>}
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" }, header: { paddingHorizontal: 20, paddingTop: SCREEN_TOP_SPACING, paddingBottom: 20 },
  content: { padding: 22, gap: 20, paddingBottom: 44 }, paper: { borderWidth: 1, borderColor: "#DFDFDF", borderRadius: 24, padding: 22, gap: 16 },
  title: { fontFamily: "InstrumentSans-SemiBold", fontSize: 18, color: "#453332", flexShrink: 1 },
  center: { textAlign: "center" }, muted: { fontFamily: "InstrumentSans-Regular", fontSize: 13, color: "#404040", flexShrink: 1 },
  value: { fontFamily: "InstrumentSans-SemiBold", fontSize: 14, color: "#453332", flexShrink: 1, textAlign: "right" },
  amount: { fontFamily: "InstrumentSans-SemiBold", fontSize: 30, color: "#453332", textAlign: "center" },
  check: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#453332", alignSelf: "center", alignItems: "center", justifyContent: "center" },
  section: { borderTopWidth: 1, borderTopColor: "#DFDFDF", paddingTop: 18, gap: 14 }, row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 16 },
  button: { flex: 1, minHeight: 52, borderRadius: 36, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12 }, outline: { borderWidth: 1, borderColor: "#453332" },
});
