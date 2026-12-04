import React, { useState, useEffect, useCallback } from "react";
import { View, ScrollView, Pressable, ActivityIndicator, useWindowDimensions, StyleSheet } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import { useAuthStore } from "@/stores/useAuthStore";
import { useAppDataStore } from "@/stores/useAppDataStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { generateOrderNumber } from "@/shared/utils/orderUtils";
import { isOrderDelivered, normalizeStatus, orderStatusLabel } from "@/shared/domain/statuses";

interface StaffOrder {
  id: string;
  customerName: string;
  orderNumber: string;
  garmentDetails: string;
  dueDate: string;
  status: string;
  progressPercent: number;
}

const getStagePercent = (status: string): number => {
  switch (status) {
    case "booked":
    case "order_placed":
    case "pending_admin_review":
      return 16;
    case "measurements_confirmed":
      return 35;
    case "fabric_sourced":
      return 50;
    case "in_production":
      return 70;
    case "quality_check":
      return 85;
    case "ready_for_pickup":
    case "completed":
    case "delivered":
      return 100;
    default:
      return 25;
  }
};

const FALLBACK_STAFF_ORDERS: StaffOrder[] = [
  {
    id: "1",
    customerName: "Chiamaka O.",
    orderNumber: "#TFH-2291",
    garmentDetails: "Aso-Ebi (2 pcs)",
    dueDate: "Due Sep 27",
    status: "in_production",
    progressPercent: 80,
  },
  {
    id: "2",
    customerName: "Oluchi K.",
    orderNumber: "#TFH-2305",
    garmentDetails: "Kaftan",
    dueDate: "Due Oct 4",
    status: "measurements_confirmed",
    progressPercent: 40,
  },
  {
    id: "3",
    customerName: "Damilola R.",
    orderNumber: "#TFH-2312",
    garmentDetails: "Senator wear",
    dueDate: "Due Oct 6",
    status: "booked",
    progressPercent: 20,
  },
  {
    id: "4",
    customerName: "Funke A.",
    orderNumber: "#TFH-2280",
    garmentDetails: "Velvet Corset Gown",
    dueDate: "Due Sep 15",
    status: "completed",
    progressPercent: 100,
  },
  {
    id: "5",
    customerName: "Bisi T.",
    orderNumber: "#TFH-2274",
    garmentDetails: "Agbada Set (3 pcs)",
    dueDate: "Due Sep 10",
    status: "completed",
    progressPercent: 100,
  },
];

export default function StaffDashboard() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const { showAlert } = useAppAlert();

  const storeName = useAuthStore((s) => s.name);
  const storeShopName = useAuthStore((s) => s.shopName);
  const setShopName = useAuthStore((s) => s.setShopName);
  const token = useAuthStore((s) => s.token);

  const cachedOrders = useAppDataStore((s) => s.orders);
  const setCachedOrders = useAppDataStore((s) => s.setOrders);
  const cachedProfile = useAppDataStore((s) => s.profile);
  const setCachedProfile = useAppDataStore((s) => s.setProfile);

  const [localShopName, setLocalShopName] = useState<string>(
    cachedProfile?.shopName || storeShopName || "Luxury Fashion House"
  );
  const [activeTab, setActiveTab] = useState<"in_progress" | "completed">("in_progress");

  // Format raw cached orders to StaffOrder structure if available
  const formattedCached: StaffOrder[] = (cachedOrders || []).map((ord: any) => ({
    id: ord.id,
    customerName: ord.customer?.name || "Customer",
    orderNumber: generateOrderNumber(ord.bookingId || ord.id),
    garmentDetails: ord.itemName || "Bespoke Garment",
    dueDate: "Assigned Order",
    status: ord.status || "order_placed",
    progressPercent: getStagePercent(ord.status),
  }));

  const [orders, setOrders] = useState<StaffOrder[]>(
    formattedCached.length > 0 ? formattedCached : []
  );
  const [loading, setLoading] = useState<boolean>(formattedCached.length === 0);

  useEffect(() => {
    if (orders.length === 0 && formattedCached.length > 0) {
      setOrders(formattedCached);
      setLoading(false);
    }
    if (cachedProfile?.shopName) setLocalShopName(cachedProfile.shopName);
  }, [cachedOrders, cachedProfile, orders.length]);

  const displayName = storeName || "Staff Member";
  const displayShopName = localShopName || storeShopName || "Luxury Fashion House";

  // Compute greeting based on time of day
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  };

  const fetchStaffMe = async () => {
    if (!token) return;
    try {
      const data = await apiFetch<any>("/api/staff/me", { silent: true });
      if (data.shopName) {
        setLocalShopName(data.shopName);
        setShopName(data.shopName);
        setCachedProfile(data);
      }
    } catch {
      // Keep existing shopName state
    }
  };

  const fetchOrders = async () => {
    if (!token) return;
    // Silent revalidation if cached orders already rendered
    if (orders.length === 0) setLoading(true);
    try {
      const data = await apiFetch<any[]>("/api/orders?page=1&limit=30", { silent: true });
      if (Array.isArray(data)) {
        setCachedOrders(data);
        const seen = new Set<string>();
        const formatted: StaffOrder[] = [];
        data.forEach((o: any, idx: number) => {
          const custName = o.customer?.name || o.customerName || `Customer ${idx + 1}`;
          const key = o.id || `${custName}-${o.itemName || "garment"}`;
          if (!seen.has(key)) {
            seen.add(key);
            const orderStatus = o.status || "in_production";
            const isDone = isOrderDelivered(orderStatus);
            formatted.push({
              id: o.id,
              customerName: custName,
              orderNumber: generateOrderNumber(o.bookingId || o.id),
              garmentDetails: o.itemName || "Custom Garment",
              dueDate: "Due Soon",
              status: isDone ? "completed" : orderStatus,
              progressPercent: getStagePercent(orderStatus),
            });
          }
        });
        setOrders(formatted);
      } else if (orders.length === 0) {
        setOrders([]);
      }
    } catch {
      if (orders.length === 0) setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchOrders();
      fetchStaffMe();
    }, [token])
  );

  // Smart Fallback: filter out mock/demo orders if real assigned orders exist
  const realOrders = orders.filter((o) => !o.id.startsWith("mock-") && !o.id.startsWith("demo-"));
  const effectiveOrders = realOrders.length > 0 ? realOrders : orders;

  const inProgressOrders = effectiveOrders.filter((o) => !isOrderDelivered(o.status));
  const completedOrders = effectiveOrders.filter((o) => isOrderDelivered(o.status));
  const displayedOrders = activeTab === "in_progress" ? inProgressOrders : completedOrders;

  const handleActionPress = (order: StaffOrder) => {
    router.push({
      pathname: "/(staff)/order-details",
      params: {
        orderId: order.id,
        customerName: order.customerName,
        orderNumber: order.orderNumber,
        garmentDetails: order.garmentDetails,
        dueDate: order.dueDate,
        initialStage: order.status,
      },
    });
  };

  const getStatusLabel = (status: string) => {
    switch (normalizeStatus(status)) {
      case "booked":
      case "order_placed":
      case "pending_admin_review":
        return "Booked";
      case "measurements_confirmed":
        return "Measurements Confirmed";
      case "fabric_sourced":
        return "Fabric Sourced";
      case "in_production":
        return "In Production";
      case "quality_check":
        return "Quality Check";
      case "ready_for_pickup":
        return "Ready for Pickup";
      case "completed":
      case "delivered":
        return "Completed";
      default:
        return orderStatusLabel(status);
    }
  };

  const getActionButtonLabel = (_status: string) => {
    return "View Details";
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          isLandscape && styles.scrollContentLandscape,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Tag & Greeting */}
        <View style={styles.headerContainer}>
          <Text style={styles.atelierTag}>{displayShopName} · Staff</Text>
          <Text style={styles.greetingTitle}>
            {getGreeting()}, {displayName.split(" ")[0]}
          </Text>
        </View>

        {/* Filter Tabs */}
        <View style={styles.tabsRow}>
          <Pressable
            onPress={() => setActiveTab("in_progress")}
            style={[
              styles.tabPill,
              activeTab === "in_progress" ? styles.activeTabPill : styles.inactiveTabPill,
            ]}
          >
            <Text
              style={[[
                styles.tabText,
                activeTab === "in_progress" ? styles.activeTabText : styles.inactiveTabText,
              ], { color: "#000000" }]}
            >
              In progress ({inProgressOrders.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab("completed")}
            style={[
              styles.tabPill,
              activeTab === "completed" ? styles.activeTabPill : styles.inactiveTabPill,
            ]}
          >
            <Text
              style={[[
                styles.tabText,
                activeTab === "completed" ? styles.activeTabText : styles.inactiveTabText,
              ], { color: "#000000" }]}
            >
              Completed ({completedOrders.length})
            </Text>
          </Pressable>
        </View>

        {/* Order Cards List */}
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator color="#453332" size="large" />
          </View>
        ) : displayedOrders.length === 0 ? (
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 20, padding: 24, gap: 8 }}>
            <Text style={{ ...typeScale.sectionTitle, color: "#000000" }}>{orders.length === 0 ? "No assigned orders yet" : activeTab === "completed" ? "No completed orders yet" : "No orders in progress"}</Text>
            <Text style={{ ...typeScale.body, color: "#000000" }}>{orders.length === 0 ? "Orders will appear here when your admin assigns them to you." : "Your orders will appear here as their status changes."}</Text>
          </View>
        ) : (
          displayedOrders.map((order) => {
            const initial = order.customerName.charAt(0).toUpperCase();

            return (
              <View key={order.id} style={styles.cardContainer}>
                {/* Top Customer Info Row */}
                <View style={styles.cardHeaderRow}>
                  {/* Initial Circle */}
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarText}>{initial}</Text>
                  </View>

                  <View style={styles.customerInfoCol}>
                    <Text style={styles.customerNameText}>
                      {order.customerName} <Text style={styles.orderNumberText}>· {order.orderNumber}</Text>
                    </Text>
                    <Text style={styles.garmentSubtext}>
                      {order.garmentDetails} · {order.dueDate}
                    </Text>
                  </View>
                </View>

                {/* Progress Track */}
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${order.progressPercent}%` },
                    ]}
                  />
                </View>

                {/* Status Label */}
                <Text style={styles.statusLabelText}>{getStatusLabel(order.status)}</Text>

                {/* Action Button */}
                <Pressable
                  onPress={() => handleActionPress(order)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Text style={[[styles.actionBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>{getActionButtonLabel(order.status)}</Text>
                  <ArrowRight size={18} color="#FFFDF9" style={{ marginLeft: 8 }} />
                </Pressable>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 36,
    paddingBottom: 32,
  },
  scrollContentLandscape: {
    maxWidth: 720,
    alignSelf: "center",
    width: "100%",
  },
  headerContainer: {
    marginBottom: 20,
    marginTop: 8,
  },
  atelierTag: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#453332",
    marginBottom: 4,
  },
  greetingTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 28,
    lineHeight: 34,
    color: "#404040",
  },
  tabsRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 20,
  },
  tabPill: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  activeTabPill: {
    backgroundColor: "#F96951",
  },
  inactiveTabPill: {
    backgroundColor: "#FFFFFF",
  },
  tabText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
  },
  activeTabText: {
    color: "#000000",
  },
  inactiveTabText: {
    color: "#000000",
  },
  loadingContainer: {
    paddingVertical: 40,
    alignItems: "center",
  },
  cardContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.5)",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 18,
    color: "#FFFFFF",
  },
  customerInfoCol: {
    flex: 1,
  },
  customerNameText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#000000",
    marginBottom: 2,
  },
  orderNumberText: {
    fontFamily: "InstrumentSans-Medium",
    color: "#000000",
  },
  garmentSubtext: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#000000",
  },
  progressTrack: {
    height: 6,
    backgroundColor: "rgba(255, 255, 255, 0.6)",
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 10,
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#F1E194",
    borderRadius: 3,
  },
  statusLabelText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 13,
    color: "#000000",
    marginBottom: 14,
  },
  actionBtn: {
    width: "100%",
    height: 52,
    borderRadius: 36,
    backgroundColor: "#F96951",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  actionBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
});
import { typeScale } from "@/shared/utils/typeScale";
