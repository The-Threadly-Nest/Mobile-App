import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect, useCallback } from "react";
import { View, ScrollView, Pressable, ActivityIndicator, RefreshControl, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, router, useFocusEffect } from "expo-router";
import {
  User,
  Scissors,
  Calendar,
  FileText,
  Printer,
  CheckCircle2,
  Clock,
  Phone,
  Ruler,
  Layers,
  Package,
  MapPin,
} from "lucide-react-native";
import CachedImage from "@/shared/components/CachedImage";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { apiFetch, invalidateReadCache } from "@/shared/utils/apiClient";
import { generateOrderNumber } from "@/shared/utils/orderUtils";
import { normalizeStatus } from "@/shared/domain/statuses";
import { formatCurrency, formatShortDate } from "@/shared/utils/formatters";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";
import { isReadyToWear, readyTrackingStages } from "@/shared/utils/orderFulfillment";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import OrderDiscount from '@/shared/components/OrderDiscount';

const STATUS_CONFIG: Record<
  string,
  { label: string; bg: string; text: string; step: number }
> = {
  order_placed: { label: "Order placed", bg: "#FFFDF9", text: "#453332", step: 1 },
  pending_admin_review: { label: "Awaiting review", bg: "#FFFDF9", text: "#453332", step: 1 },
  booked: { label: "Booked", bg: "#FFFDF9", text: "#453332", step: 1 },
  measurements_confirmed: { label: "Measurements Confirmed", bg: "#FFFDF9", text: "#453332", step: 2 },
  fabric_sourced: { label: "Fabric Sourced", bg: "#FFFDF9", text: "#453332", step: 2 },
  in_production: { label: "In Production", bg: "#FFFDF9", text: "#453332", step: 3 },
  quality_check: { label: "Quality Check", bg: "#FFFDF9", text: "#453332", step: 3 },
  ready: { label: "Ready for Pickup", bg: "#FFFDF9", text: "#453332", step: 4 },
  ready_for_pickup: { label: "Ready for Pickup", bg: "#FFFDF9", text: "#453332", step: 4 },
  completed: { label: "Completed", bg: "#FFFDF9", text: "#453332", step: 5 },
  delivered: { label: "Delivered", bg: "#FFFDF9", text: "#453332", step: 5 },
  cancelled: { label: "Cancelled", bg: "#FFFDF9", text: "#2B2B2B", step: 0 },
};

const STAGES = [
  { step: 1, label: "Booked" },
  { step: 2, label: "Fitted" },
  { step: 3, label: "Production" },
  { step: 4, label: "Ready" },
  { step: 5, label: "Delivered" },
];

const READY_STAGES = [
  { step: 1, label: "Placed" },
  { step: 2, label: "Preparing" },
  { step: 3, label: "Ready" },
  { step: 4, label: "Completed" },
];

export default function OrderDetailScreen() {
  const { showAlert } = useAppAlert();
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const statusLock = React.useRef(false);
  const {
    orderId,
    customerName: initialCustomer,
    orderNumber: initialOrderNumber,
    garment: initialGarment,
    price: initialPrice,
    status: initialStatus,
    assignedStaff: initialStaff,
  } = useLocalSearchParams<{
    orderId: string;
    customerName?: string;
    orderNumber?: string;
    garment?: string;
    price?: string;
    status?: string;
    assignedStaff?: string;
  }>();

  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [order, setOrder] = useState<any>(null);

  const fetchOrderDetail = useCallback(async () => {
    if (!orderId) { setLoading(false); setLoadError("This order couldn't be opened."); return; }
    setLoadError("");
    try {
      if (orderId.startsWith("esc-")) {
        const rawEscId = orderId.replace(/^esc-/, "");
        const esc = await apiFetch<any>(`/api/escalations/${rawEscId}`, { silent: true });
        setOrder({
          id: orderId,
          customer: {
            name: esc.customerName || esc.customer?.name,
            phone: esc.customer?.phone || null,
            email: esc.customer?.email || null,
            measurements: esc.customer?.measurements || [],
          },
          itemName: esc.summary || "Bespoke Request",
          status: esc.status || "pending_admin_review",
          price: null,
          isBooking: true,
          createdAt: esc.createdAt,
          staff: null,
        });
        return;
      }

      setOrder(await apiFetch<any>(`/api/orders/${orderId}`, { silent: true, cache: "reload" }));
    } catch (e) {
      setLoadError("We couldn't load these details. Pull down to try again.");
    } finally {
      setLoading(false);
    }
  }, [orderId, initialPrice]);

  useFocusEffect(useCallback(() => {
    void fetchOrderDetail();
    const timer = setInterval(() => { void fetchOrderDetail(); }, 15_000);
    return () => clearInterval(timer);
  }, [fetchOrderDetail]));

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchOrderDetail();
    setRefreshing(false);
  };

  const customerName = order?.customer?.name || initialCustomer || "Customer";
  const customerPhone = order?.customer?.phone;
  const customerEmail = order?.customer?.email || order?.customer?.user?.email;
  const itemName = order?.itemName || initialGarment || "Bespoke Garment";
  const orderNum =
    generateOrderNumber(order?.bookingId || order?.id || initialOrderNumber || orderId || "2000");
  const currentStatus = normalizeStatus(order?.status || initialStatus || "pending_admin_review");
  const readyToWear = isReadyToWear(order);
  const stages = readyToWear ? READY_STAGES : STAGES;
  const readyStages = readyTrackingStages(currentStatus);
  const price = order?.price ?? null;
  const staffName =
    order?.staff?.name ||
    (initialStaff ? initialStaff.replace(/^Assigned to /, "") : "Unassigned");
  const createdAt = order?.createdAt ? formatShortDate(order.createdAt) : "Recent Order";

  const statusMeta = STATUS_CONFIG[currentStatus] ?? {
    label: currentStatus.replace(/_/g, " "),
    bg: "#FFFDF9",
    text: "#453332",
    step: 0,
  };
  const readyStep = ["completed", "delivered"].includes(currentStatus) ? 4
    : ["ready", "ready_for_pickup"].includes(currentStatus) ? 3
    : ["in_production", "fabric_sourced", "quality_check"].includes(currentStatus) ? 2
    : 0;
  const progressStep = readyToWear ? readyStep : statusMeta.step;

  const handleBack = () => {
    router.navigate("/(admin)/orders" as any);
  };

  // Extract measurements if available
  const measurementsList =
    order?.customer?.measurements && order.customer.measurements.length > 0
      ? order.customer.measurements[0]
      : null;

  const invoiceInactive = !order || loading || order.isBooking || price === null || ["declined", "cancelled"].includes(currentStatus);
  const handleOpenInvoice = () => {
    if (invoiceInactive || !order || price === null) return;
    if (readyToWear) {
      router.push({ pathname: "/(admin)/receipts/[orderId]", params: { orderId: order.id } } as any);
      return;
    }
    router.push({
      pathname: "/(admin)/invoices/[orderId]",
      params: {
        orderId: order.id,
        customerName,
        orderNumber: orderNum,
        garment: itemName,
        price: price.toString(),
        status: currentStatus,
      },
    });
  };
  const nextReadyStatus = !order || ["cancelled", "declined", "completed", "delivered", "pending_admin_review", "order_placed", "pending", "booked"].includes(currentStatus) ? null
      : ["ready", "ready_for_pickup"].includes(currentStatus) ? { status: "completed", label: "Mark completed" }
        : { status: "ready_for_pickup", label: "Mark ready for pickup" };
  const advanceReadyOrder = async () => {
    if (!order || !readyToWear || !nextReadyStatus || statusLock.current) return;
    statusLock.current = true;
    setUpdatingStatus(true);
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(order.id)}/status`, { method: "PATCH", body: JSON.stringify({ status: nextReadyStatus.status }) });
      invalidateReadCache();
      await fetchOrderDetail();
    } catch (error) {
      showAlert("Couldn't update order", error instanceof Error ? error.message : "Please try again.");
    } finally { statusLock.current = false; setUpdatingStatus(false); }
  };

  if (!order) return <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
    <View style={[styles.header, { paddingTop: SCREEN_TOP_SPACING }]}><Pressable accessibilityLabel="Back to orders" onPress={handleBack} style={[styles.backBtn, { width: 24, minWidth: 24, height: 44, alignItems: "center", justifyContent: "center", marginLeft: 2.5, marginRight: 0, padding: 0 }]} hitSlop={10}><BackArrowIcon color="#453332" /></Pressable><View style={{ flex: 1, minWidth: 0 }}><Text style={styles.headerTitle}>Order Details</Text></View></View>
    {loading ? <ActivityIndicator color="#453332" /> : <View style={{ padding: 24, gap: 16 }}><Text accessibilityRole="alert">{loadError}</Text><Pressable onPress={() => { setLoading(true); void fetchOrderDetail(); }}><Text>Try again</Text></Pressable></View>}
  </SafeAreaView>;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={{ flex: 1 }}>
        <View style={[styles.header, { paddingTop: SCREEN_TOP_SPACING }]}>
          <Pressable accessibilityLabel="Back to orders" onPress={handleBack} style={[styles.backBtn, { width: 24, minWidth: 24, height: 44, alignItems: "center", justifyContent: "center", marginLeft: 2.5, marginRight: 0, padding: 0 }]} hitSlop={10}><BackArrowIcon color="#453332" /></Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.headerTitle}>Order Details</Text>
          </View>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scrollContent, { width: "100%", maxWidth: 720, alignSelf: "center", paddingBottom: 40 }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#453332" />}>
          <View style={styles.card}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
              <Text style={[styles.sectionTitle, { marginBottom: 0, flexShrink: 1 }]}>{readyToWear ? "Order progress" : "Production progress"}</Text>
              <View style={{ marginLeft: "auto", paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#DFDFDF", borderRadius: 36 }}><Text selectable style={{ fontFamily: "InstrumentSans-Medium", fontSize: 12, color: "#453332" }}>Order {orderNum}</Text></View>
            </View>
            {stages.map((stage, index) => {
              const reached = progressStep >= stage.step;
              return <View key={stage.step} style={{ flexDirection: "row", minHeight: 68 }}>
                <View style={{ width: 28, alignItems: "center", marginRight: 14 }}>
                  <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: reached ? "#453332" : "#DFDFDF" }}>
                    {reached ? <CheckCircle2 size={16} color="#FFFFFF" /> : <Text style={{ fontSize: 12 }}>{index + 1}</Text>}
                  </View>
                  {index < stages.length - 1 ? <View style={{ width: 2, flex: 1, marginVertical: 4, backgroundColor: progressStep > stage.step ? "#453332" : "#DFDFDF" }} /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0, paddingBottom: 18 }}>
                  <Text style={{ color: "#000000", fontFamily: progressStep === stage.step ? "InstrumentSans-SemiBold" : "InstrumentSans-Medium", fontSize: 15, textAlign: "left" }}>{readyToWear ? readyStages[index].label : stage.label}</Text>
                  {readyToWear ? <Text style={{ color: "#404040", fontSize: 13, lineHeight: 19, marginTop: 4 }}>{readyStages[index].desc}</Text> : null}
                </View>
              </View>;
            })}
          </View>

          {readyToWear && nextReadyStatus ? <Text style={{ color: "#000000", fontSize: 13, marginBottom: 14 }}>Next: {nextReadyStatus.label}</Text> : null}
          {!readyToWear ? <Text style={{ color: "#000000", fontSize: 13, lineHeight: 20, marginBottom: 14 }}>The assigned staff member updates custom-fit progress.</Text> : null}
          {order && !readyToWear && !order.isBooking && typeof price === 'number' && !['completed','delivered','cancelled','declined'].includes(currentStatus) ? <View style={{marginBottom:16}}><OrderDiscount orderId={String(order.id || orderId)} subtotal={price} onSaved={()=>void fetchOrderDetail()}/></View>:null}
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Pressable accessibilityRole="button" onPress={advanceReadyOrder} disabled={!readyToWear || !nextReadyStatus || updatingStatus} style={{ flex: 1, minHeight: 52, paddingHorizontal: 12, borderRadius: 999, backgroundColor: "#453332", alignItems: "center", justifyContent: "center", opacity: !readyToWear || !nextReadyStatus || updatingStatus ? 0.5 : 1 }}>
              <Text style={[{ color: "#FFFFFF", fontFamily: "InstrumentSans-SemiBold", fontSize: 14 }, { color: "#FFFFFF" }]}>{updatingStatus ? "Updating..." : "Update"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(invoiceInactive) }} onPress={handleOpenInvoice} disabled={Boolean(invoiceInactive)} style={{ flex: 1, minHeight: 52, paddingHorizontal: 12, borderRadius: 999, backgroundColor: invoiceInactive ? "#DFDFDF" : "#F96951", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: invoiceInactive ? "#404040" : "#000000", fontFamily: "InstrumentSans-SemiBold", fontSize: 14, textAlign: "center" }}>{readyToWear ? "View receipt" : "Generate invoice"}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  containerLandscape: {
    maxWidth: 720,
    alignSelf: "center",
    width: "100%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: SCREEN_TOP_SPACING,
    paddingBottom: 14,
  gap: 8, },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  backBtn: {
    width: 44,
    height: 44,




    justifyContent: "center",
    alignItems: "center",
  marginRight: 0, },
  headerTitle: {
    ...typeScale.pageTitle,
    color: "#000000",
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    ...typeScale.caption,
    color: "#404040",
    marginTop: 2,
  },
  invoiceHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 36,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
    gap: 16,
  },
  heroCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.08)",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#453332",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 20,
    color: "#FFFFFF",
  },
  heroTitleCol: {
    flex: 1,
  },
  customerName: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 18,
    color: "#453332",
  },
  garmentTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#453332",
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  statusText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 11,
  },
  heroDivider: {
    display: "none",
    height: 1,
    backgroundColor: "rgba(69, 51, 50, 0.08)",
    marginVertical: 16,
  },
  heroMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  metaLabel: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 10,
    letterSpacing: 0.8,
    color: "#453332",
    marginBottom: 4,
  },
  priceValue: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 22,
    color: "#000000",
  },
  dateValue: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 14,
    color: "#000000",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.08)",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  sectionTitle: {
    ...typeScale.sectionTitle,
    flexShrink: 1,
    textAlign: "left",
    color: "#000000",
    marginBottom: 14,
  },
  unitBadge: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 10,
    color: "#000000",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  timelineRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
  },
  timelineStepContainer: {
    flex: 1,
    alignItems: "center",
  },
  stepCircleRow: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    justifyContent: "center",
  },
  stepConnector: {
    flex: 1,
    height: 2,
    backgroundColor: "#FFFFFF",
  },
  stepConnectorActive: {
    backgroundColor: "#453332",
  },
  stepCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#F0EDE8",
    justifyContent: "center",
    alignItems: "center",
  },
  stepCirclePassed: {
    backgroundColor: "#453332",
  },
  stepCircleCurrent: {
    backgroundColor: "#453332",
    borderWidth: 2,
    borderColor: "#453332",
  },
  stepNumText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 10,
    color: "#000000",
  },
  stepLabel: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 11,
    color: "#000000",
    marginTop: 6,
    textAlign: "center",
  },
  stepLabelActive: {
    color: "#000000",
    fontFamily: "InstrumentSans-SemiBold",
  },
  stepLabelCurrent: {
    color: "#000000",
    fontFamily: "InstrumentSans-SemiBold",
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 0,
    borderBottomColor: "rgba(69, 51, 50, 0.05)",
    gap: 12,
  },
  infoIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#F0EDE8",
    justifyContent: "center",
    alignItems: "center",
  },
  infoTextBox: {
    flex: 1,
    minWidth: 0,
  },
  infoFieldLabel: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 11,
    color: "#000000",
  },
  infoFieldValue: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
    marginTop: 2,
  },
  orderItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(69, 51, 50, 0.06)",
  },
  itemThumb: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: "#F0EDE8",
  },
  itemTitle: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#000000",
  },
  itemSpecsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
    flexWrap: "wrap",
  },
  specBadge: {
    backgroundColor: "rgba(69, 51, 50, 0.07)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  specBadgeText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 11,
    color: "#000000",
  },
  qtyText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#000000",
  },
  itemPriceText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
    marginTop: 4,
  },
  measurementsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  measurementItem: {
    width: "48%",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.06)",
  },
  measurementKey: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 12,
    color: "#000000",
  },
  measurementVal: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 16,
    color: "#000000",
    marginTop: 4,
  },
  actionContainer: {
    marginTop: 8,
    gap: 12,
  },
  primaryBtn: {
    backgroundColor: "#F96951",
    borderRadius: 36,
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    shadowColor: "#453332",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryBtnText: {
    ...typeScale.button,
    color: "#000000",
  },
});
