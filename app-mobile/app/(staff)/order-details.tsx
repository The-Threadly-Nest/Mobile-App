import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import React, { useState, useEffect, useCallback } from "react";
import { View, ScrollView, Pressable, ActivityIndicator, Linking, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Phone, Calendar, Ruler, Scissors, ArrowRight } from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { generateOrderNumber } from "@/shared/utils/orderUtils";
import { isReadyToWear } from "@/shared/utils/orderFulfillment";

const STAGE_LABELS: Record<string, { label: string; percent: number }> = {
  booked: { label: "Booked", percent: 16 },
  order_placed: { label: "Booked", percent: 16 },
  pending_admin_review: { label: "Booked", percent: 16 },
  measurements_confirmed: { label: "Measurements Confirmed", percent: 35 },
  fabric_sourced: { label: "Fabric Sourced", percent: 50 },
  in_production: { label: "In Production", percent: 70 },
  quality_check: { label: "Quality Check", percent: 85 },
  ready_for_pickup: { label: "Ready for Pickup", percent: 100 },
  completed: { label: "Completed", percent: 100 },
  delivered: { label: "Delivered", percent: 100 },
};

export default function StaffOrderDetailScreen() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const token = useAuthStore((s) => s.token);

  const params = useLocalSearchParams<{
    orderId: string;
    customerName?: string;
    orderNumber?: string;
    garmentDetails?: string;
    dueDate?: string;
    initialStage?: string;
  }>();

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchOrderDetail = async () => {
    if (!token || !params.orderId) {
      setLoading(false);
      return;
    }
    try {
      setOrder(await apiFetch<any>(`/api/orders/${params.orderId}`, { silent: true, cache: "reload" }));
    } catch (err) {
      console.warn("Could not fetch order detail:", err);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchOrderDetail();
    }, [params.orderId, token])
  );

  const customerName = order?.customer?.name || params.customerName || "Customer";
  const customerPhone = order?.customer?.phone || "";
  const orderNumber = params.orderNumber || generateOrderNumber(order?.bookingId || order?.id || params.orderId);
  const garmentDetails = order?.itemName || params.garmentDetails || "Custom Garment";
  const currentStatus = order?.status || params.initialStage || "in_production";
  const stageInfo = STAGE_LABELS[currentStatus] || { label: "In Production", percent: 75 };

  const rawMeasurements = order?.customer?.measurements;
  const measurementsList: Array<{ id?: string; field: string; value: number | string; unit?: string }> =
    Array.isArray(rawMeasurements)
      ? rawMeasurements
      : rawMeasurements && typeof rawMeasurements === "object"
        ? Object.entries(rawMeasurements).map(([field, value]) => ({
          field,
          value: value as string | number,
          unit: "in",
        }))
        : [];

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* Top Header */}
      <View style={[styles.headerBar, navigationHeaderLayout]}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [navigationBackLayout(20), { opacity: pressed ? 0.7 : 1 }]}
         hitSlop={10}>
          <BackArrowIcon size={24} color="#453332" />
        </Pressable>
        <Text style={[styles.headerTitleText, navigationTitleLayout]}>Order Details</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Customer & Order Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{customerName.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.heroInfoCol}>
            <Text style={styles.customerNameText}>{customerName}</Text>
            <Text style={styles.orderNumberText}>{orderNumber}</Text>
          </View>
        </View>

        {/* Progress & Status Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardHeadline}>Current Status</Text>
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>{stageInfo.label}</Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${stageInfo.percent}%` }]} />
          </View>
          <Text style={styles.percentSubtext}>{stageInfo.percent}% Completed</Text>
        </View>

        {/* Garment Specifications Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardHeadline}>Garment Specifications</Text>
            <Scissors size={18} color="#453332" />
          </View>
          <Text style={styles.garmentTitle}>{garmentDetails}</Text>
          {customerPhone ? (
            <Pressable
              onPress={() => Linking.openURL(`tel:${customerPhone}`)}
              style={styles.phoneRow}
            >
              <Phone size={15} color="#453332" />
              <Text style={styles.phoneText}>{customerPhone}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Customer Measurements Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardHeadline}>Customer Measurements</Text>
            <Ruler size={18} color="#453332" />
          </View>

          {loading ? (
            <ActivityIndicator color="#453332" style={{ marginVertical: 20 }} />
          ) : measurementsList.length > 0 ? (
            <View style={styles.measurementsGrid}>
              {measurementsList.map((m: any, idx: number) => (
                <View key={m.id || idx} style={styles.measurementItem}>
                  <Text style={styles.measurementLabel}>
                    {m.field?.replace(/([A-Z])/g, " $1").replace(/_/g, " ").toUpperCase()}
                  </Text>
                  <Text style={styles.measurementVal}>
                    {m.value} {m.unit || "in"}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.noMeasurementsText}>
              No specific body measurements logged on file yet. Measurements can be confirmed during fitting.
            </Text>
          )}
        </View>

        {/* Update Progress Button */}
        {order && !isReadyToWear(order) ? <Pressable
          onPress={() =>
            router.push({
              pathname: "/(staff)/update-progress",
              params: {
                orderId: params.orderId,
                customerName,
                orderNumber,
                garmentDetails,
                dueDate: params.dueDate || "Due Soon",
                initialStage: currentStatus,
              },
            })
          }
          style={({ pressed }) => [styles.actionBtn, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={[styles.actionBtnText, { color: "#000000" }]}>Update Order Progress</Text>
          <ArrowRight size={18} color="#FFFDF9" style={{ marginLeft: 8 }} />
        </Pressable> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  headerBar: {
    height: 52,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 0,
    borderBottomColor: "rgba(69, 51, 50,0.05)",
  },
  headerBtn: {
    width: 36,
    height: 36,
    
    
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitleText: { fontFamily: "InstrumentSans-SemiBold", fontSize: 17, color: "#453332" },
  scrollContent: { paddingHorizontal: 20, paddingVertical: 20, paddingBottom: 40 },
  heroCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  avatarText: { fontFamily: "InstrumentSans-Bold", fontSize: 18, color: "#FFFFFF" },
  heroInfoCol: { flex: 1 },
  customerNameText: { fontFamily: "InstrumentSans-Bold", fontSize: 18, color: "#000000" },
  orderNumberText: { fontFamily: "InstrumentSans-Medium", fontSize: 13, color: "#000000", marginTop: 2 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18, marginBottom: 16 },
  cardHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  cardHeadline: { fontFamily: "InstrumentSans-Bold", fontSize: 15, color: "#000000" },
  statusBadge: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#453332", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  statusBadgeText: { fontFamily: "InstrumentSans-SemiBold", fontSize: 12, color: "#000000" },
  progressTrack: { height: 8, backgroundColor: "rgba(43, 43, 43,0.06)", borderRadius: 4, overflow: "hidden", marginBottom: 6 },
  progressFill: { height: "100%", backgroundColor: "#F1E194", borderRadius: 4 },
  percentSubtext: { fontFamily: "InstrumentSans-Medium", fontSize: 12, color: "#404040" },
  garmentTitle: { fontFamily: "InstrumentSans-SemiBold", fontSize: 16, color: "#453332", marginBottom: 8 },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  phoneText: { fontFamily: "InstrumentSans-Medium", fontSize: 13, color: "#000000" },
  measurementsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  measurementItem: { width: "47%", backgroundColor: "#FFFFFF", borderRadius: 12, padding: 10 },
  measurementLabel: { fontFamily: "InstrumentSans-SemiBold", fontSize: 11, color: "#000000", marginBottom: 2 },
  measurementVal: { fontFamily: "InstrumentSans-Bold", fontSize: 15, color: "#000000" },
  noMeasurementsText: { fontFamily: "InstrumentSans-Regular", fontSize: 13, color: "#000000", fontStyle: "italic", lineHeight: 20 },
  actionBtn: {
    backgroundColor: "#F96951",
    height: 52,
    borderRadius: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  actionBtnText: { fontFamily: "InstrumentSans-SemiBold", fontSize: 15, color: "#000000" },
});
