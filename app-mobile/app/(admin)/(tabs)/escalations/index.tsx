import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect } from "react";
import { View, FlatList, Pressable, Modal, ScrollView, ActivityIndicator, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { X, UserCheck } from "lucide-react-native";
import { useAuthStore } from "@/stores/useAuthStore";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { apiFetch, escalationsApi, measurementsApi, staffApi, ordersApi } from "@/shared/utils/apiClient";
import { normalizeStatus } from "@/shared/domain/statuses";
import { formatDate } from "@/shared/utils/formatters";
import { isReadyToWear } from "@/shared/utils/orderFulfillment";
import { adminOrderRequests } from "@/shared/utils/adminOrderQueues";

interface BookingItem {
  id: string;
  customerName: string;
  serviceTitle: string;
  appointmentTime: string;
  summary: string;
  status: "pending" | "assigned" | "declined";
  declineComment?: string;
  assignedStaffName?: string;
  createdAt: string;
  readyToWear?: boolean;
  orderId?: string;
}

interface MessageTurn {
  role: "user" | "model";
  text: string;
}

interface StaffMember {
  id: string;
  email: string;
  active?: boolean;
}

// Default luxury demo bookings matching mockup
const INITIAL_BOOKINGS: BookingItem[] = [
  {
    id: "b1",
    customerName: "Chiamaka O.",
    serviceTitle: "Bridal Aso-Ebi",
    appointmentTime: "Sat, Sept 6, 10:00 AM",
    summary: "Client requesting bespoke corseted bridal Aso-Ebi for traditional wedding.",
    status: "pending",
    createdAt: new Date().toISOString(),
  },
  {
    id: "b2",
    customerName: "Blessing A.",
    serviceTitle: "Bridal Gown",
    appointmentTime: "Mon, Sept 8, 11:00 AM",
    summary: "Client exploring custom ivory lace mermaid bridal gown with cathedral train.",
    status: "pending",
    createdAt: new Date(Date.now() - 3600000).toISOString(),
  },
  {
    id: "b3",
    customerName: "Ifeoma N.",
    serviceTitle: "Aso-Ebi (2 pcs)",
    appointmentTime: "Wed, Sept 10, 1:00 PM",
    summary: "Two-piece embellished lace and silk velvet ensemble for royal coronation.",
    status: "pending",
    createdAt: new Date(Date.now() - 7200000).toISOString(),
  },
  {
    id: "b4",
    customerName: "Jessica B.",
    serviceTitle: "Bridal Gown",
    appointmentTime: "Thur, Sept 11, 6:00 PM",
    summary: "First fitting session for structured couture gown with crystal beading.",
    status: "pending",
    createdAt: new Date(Date.now() - 10800000).toISOString(),
  },
  {
    id: "b5",
    customerName: "Adaobi E.",
    serviceTitle: "Luxury Kaftan",
    appointmentTime: "Tue, Sept 2, 2:00 PM",
    summary: "Gold hand-embroidered crepe kaftan with custom neckline.",
    status: "assigned",
    assignedStaffName: "Senior Tailor Joy",
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: "b6",
    customerName: "Zainab K.",
    serviceTitle: "Corseted Evening Gown",
    appointmentTime: "Fri, Sept 5, 4:00 PM",
    summary: "Black silk velvet gown with sweetheart neckline.",
    status: "assigned",
    assignedStaffName: "Master Cutter Emeka",
    createdAt: new Date(Date.now() - 90000000).toISOString(),
  },
  {
    id: "b7",
    customerName: "Funke A.",
    serviceTitle: "Ready-to-Wear Alteration",
    appointmentTime: "Mon, Aug 25, 11:00 AM",
    summary: "Schedule conflict outside available atelier opening hours.",
    status: "declined",
    createdAt: new Date(Date.now() - 172800000).toISOString(),
  },
];

export default function BookingsScreen() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const { showAlert, showConfirm } = useAppAlert();

  const [activeTab, setActiveTab] = useState<"all" | "pending" | "assigned" | "declined">("all");
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);

  // Assign Staff Modal
  const [assigningBooking, setAssigningBooking] = useState<BookingItem | null>(null);
  const [assignModalVisible, setAssignModalVisible] = useState(false);

  // Transcript Detail Modal
  const [selectedBooking, setSelectedBooking] = useState<BookingItem | null>(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [transcript, setTranscript] = useState<MessageTurn[]>([]);
  const [loadingTranscript, setLoadingTranscript] = useState(false);

  const token = useAuthStore((s) => s.token);

  const fetchBackendData = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [escRes, staffRes, ordersRes] = await Promise.allSettled([
        escalationsApi.getEscalations(),
        staffApi.getStaff(),
        ordersApi.getOrders(),
      ]);

      if (staffRes.status === "fulfilled") {
        const staffData = staffRes.value;
        if (Array.isArray(staffData)) setStaffList(staffData);
      }

      if (escRes.status === "fulfilled" || ordersRes.status === "fulfilled") {
        const data = adminOrderRequests(ordersRes.status === "fulfilled" ? ordersRes.value : [], escRes.status === "fulfilled" ? escRes.value : [], true);
        if (Array.isArray(data)) {
          const seen = new Set<string>();
          const mapped: BookingItem[] = [];

          for (const item of data) {
            const emailName = item.customer?.email ? item.customer.email.split("@")[0] : "Client";
            const formattedName = item.customerName || emailName.charAt(0).toUpperCase() + emailName.slice(1);
            const key = item.id || `${formattedName}-${item.reason}`;
            if (seen.has(key)) continue;
            seen.add(key);

            mapped.push({
              id: item.id,
              readyToWear: isReadyToWear(item),
              orderId: item.orderId || item.order?.id,
              customerName: formattedName,
              serviceTitle: item.reason ? item.reason.replace(/_/g, " ") : "Order request",
              appointmentTime: item.preferredDate
                ? `${formatDate(item.preferredDate, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}${item.preferredTime ? `, ${item.preferredTime}` : ""}`
                : formatDate(item.createdAt, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                }),
              declineComment: item.declineComment,
              summary: item.summary || "Client scheduled fitting appointment via AI Concierge.",
              status:
                normalizeStatus(item.bookingStatus) === "declined" || normalizeStatus(item.status) === "declined"
                  ? "declined"
                  : item.resolved
                    ? "assigned"
                    : "pending",
              createdAt: item.createdAt,
            });
          }
          setBookings(mapped);
        }
      }
    } catch (e) {
      console.warn("Could not fetch bookings from server", e);
    } finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      fetchBackendData();
    }, [token])
  );

  const pendingCount = bookings.filter((b) => b.status === "pending").length;
  const assignedCount = bookings.filter((b) => b.status === "assigned").length;
  const declinedCount = bookings.filter((b) => b.status === "declined").length;
  const currentList = activeTab === "all" ? bookings : bookings.filter(booking => booking.status === activeTab);

  const [checkingBookingId, setCheckingBookingId] = useState<string | null>(null);

  const handleOpenAssign = async (booking: BookingItem) => {
    if (checkingBookingId) return;
    setCheckingBookingId(booking.id);
    try {
      if (booking.orderId && booking.readyToWear) {
        await apiFetch(`/api/orders/${booking.orderId}/status`, { method: "PATCH", body: JSON.stringify({ status: "in_production" }) });
        await fetchBackendData();
        showAlert("Order accepted", "Prepare this order, then mark it ready for pickup.");
        return;
      }
      if (token && !booking.readyToWear) {
        const data = await measurementsApi.checkCustomer(booking.customerName);
        if (data.hasMeasurements === false) {
          showConfirm(
            "Measurement Required",
            `No measurements found for ${booking.customerName}. Please record measurement details before assigning staff.`,
            {
              confirmLabel: "Add Measurement",
              onConfirm: () => {
                router.push({
                  pathname: "/(admin)/measurements/new",
                  params: {
                    bookingId: booking.orderId ? undefined : booking.id,
                    orderId: booking.orderId,
                    fulfillmentType: "custom_fit",
                    customerName: booking.customerName,
                    serviceTitle: booking.serviceTitle,
                    appointmentTime: booking.appointmentTime,
                    returnToAssign: "true",
                  },
                } as any);
              },
            }
          );
          return;
        }
      }
    } catch (error) {
      if (booking.orderId && booking.readyToWear) {
        showAlert("Couldn't accept order", error instanceof Error ? error.message : "Please try again.");
        return;
      }
      // Fallback directly to assign screen if check fails
    } finally {
      setCheckingBookingId(null);
    }

    router.push({
      pathname: "/(admin)/escalations/assign",
      params: {
        bookingId: booking.id,
        orderId: booking.orderId,
        fulfillmentType: booking.readyToWear ? "ready_to_wear" : "custom_fit",
        customerName: booking.customerName,
        serviceTitle: booking.serviceTitle,
        appointmentTime: booking.appointmentTime,
      },
    });
  };

  const handleConfirmAssign = async (staffName?: string) => {
    if (!assigningBooking) return;
    const name = staffName || (staffList[0]?.email ? staffList[0].email.split("@")[0] : "Lead Tailor");

    setBookings((prev) =>
      prev.map((b) =>
        b.id === assigningBooking.id
          ? { ...b, status: "assigned", assignedStaffName: name }
          : b
      )
    );
    setAssignModalVisible(false);
    setAssigningBooking(null);
    showAlert("Booking Assigned", `${assigningBooking.customerName}'s fitting has been assigned to ${name}.`);
  };

  const handleDecline = (booking: BookingItem) => {
    showConfirm(
      "Decline Booking",
      `Are you sure you want to decline the appointment for ${booking.customerName}?`,
      {
        confirmLabel: "Decline",
        cancelLabel: "Cancel",
        inputLabel: "Reason for declining (visible to customer)", onInputConfirm: async (comment) => {
          // Optimistic local update first
          setBookings((prev) =>
            prev.map((b) => (b.id === booking.id ? { ...b, status: "declined" } : b))
          );
          try {
            if (booking.orderId) await apiFetch(`/api/orders/${booking.orderId}/status`, { method: "PATCH", body: JSON.stringify({ status: "declined", comment }) });
            else await escalationsApi.declineBooking(booking.id, comment);
            setBookings(prev => prev.map(item => item.id === booking.id ? { ...item, declineComment: comment } : item));
            showAlert("Booking Declined", `Appointment for ${booking.customerName} moved to Declined.`);
          } catch {
            // Revert optimistic update on failure
            setBookings((prev) =>
              prev.map((b) => (b.id === booking.id ? { ...b, status: "pending" } : b))
            );
            showAlert("Error", "Could not decline the booking. Please try again.");
          }
        },
      }
    );
  };

  const handleOpenTranscript = async (booking: BookingItem) => {
    if (booking.orderId) { router.push({ pathname: "/(admin)/order-detail", params: { orderId: booking.orderId } }); return; }
    setSelectedBooking(booking);
    setTranscript([]);
    setDetailModalVisible(true);
    setLoadingTranscript(true);

    try {
      const data = await apiFetch<any>(`/api/escalations/${booking.id}`, { silent: true });
      setTranscript(data.transcript ?? []);
    } catch {
      // Fallback preview
      setTranscript([
        { role: "model", text: "Welcome to our Atelier. How may I assist you today?" },
        { role: "user", text: `I would like to book a fitting for ${booking.serviceTitle}.` },
        { role: "model", text: `Splendid. We have an opening on ${booking.appointmentTime}. Shall I reserve this for you?` },
        { role: "user", text: "Yes please, that time works perfectly!" },
      ]);
    } finally {
      setLoadingTranscript(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={[styles.container, isLandscape && styles.containerLandscape]}>
        {/* Screen Title */}
        <Text style={styles.screenTitle}>Order requests</Text>

        <View style={{ marginBottom: 20 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 20 }}>
            {([['all', 'All', bookings.length], ['pending', 'Pending', pendingCount], ['assigned', 'Assigned', assignedCount], ['declined', 'Declined', declinedCount]] as const).map(([key, label, count]) => (
              <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: activeTab === key }} onPress={() => setActiveTab(key)} style={[styles.pill, { flexShrink: 0 }, activeTab === key ? styles.pillActive : styles.pillInactive]}>
                <Text style={[[styles.pillText, activeTab === key ? styles.pillTextActive : styles.pillTextInactive], { color: "#000000" }]}>{label} ({count})</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Bookings List */}
        {loading && bookings.length === 0 ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator color="#453332" size="large" />
          </View>
        ) : (
          <FlatList
            data={currentList}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={<View style={{ backgroundColor: "#F9E8D3", borderRadius: 20, padding: 24, gap: 8, marginTop: 16 }}>
              <Text style={{ fontFamily: "InstrumentSans-Medium", fontSize: 17, color: "#4A403B" }}>{activeTab === "all" ? "No order requests yet" : `No ${activeTab} requests`}</Text>
              <Text style={{ fontFamily: "InstrumentSans-Regular", fontSize: 14, lineHeight: 21, color: "#4A403B" }}>New requests will appear here when customers book or place an order.</Text>
            </View>}
            renderItem={({ item }) => {
              const initial = (item.customerName || "C").charAt(0).toUpperCase();

              return (
                <Pressable
                  onPress={() => handleOpenTranscript(item)}
                  style={({ pressed }) => [
                    styles.card,
                    { opacity: pressed ? 0.96 : 1 },
                  ]}
                >
                  {/* Top Customer Info Row */}
                  <View style={styles.cardHeader}>
                    {/* Avatar Initial */}
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>{initial}</Text>
                    </View>

                    {/* Customer Info */}
                    <View style={styles.customerInfo}>
                      <Text style={styles.customerName}>{item.customerName}</Text>
                      <Text style={styles.serviceSubtitle} numberOfLines={1}>
                        {item.serviceTitle}  •  {item.appointmentTime}
                      </Text>
                    </View>

                    {/* Status Badge */}
                    <View
                      style={[
                        styles.badge,
                        item.status === "assigned" && styles.badgeAssigned,
                        item.status === "declined" && styles.badgeDeclined,
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          item.status === "assigned" && styles.badgeTextAssigned,
                          item.status === "declined" && styles.badgeTextDeclined,
                        ]}
                      >
                        {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                      </Text>
                    </View>
                  </View>

                  {/* Action Buttons for Pending */}
                  {item.declineComment && <Text style={{ color: "#4A403B", marginTop: 12 }}>Internal reason: {item.declineComment}</Text>}
                  {item.status === "pending" && (
                    <View style={styles.actionsRow}>
                      <Pressable
                        onPress={() => handleOpenAssign(item)}
                        disabled={checkingBookingId === item.id}
                        style={({ pressed }) => [
                          styles.assignBtn,
                          { opacity: pressed || checkingBookingId === item.id ? 0.7 : 1 },
                        ]}
                      >
                        {checkingBookingId === item.id ? (
                          <ActivityIndicator size="small" color="#FFFDF9" />
                        ) : (
                          <Text style={[[styles.assignBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>{item.readyToWear && item.orderId ? "Accept order" : "Assign"}</Text>
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => handleDecline(item)}
                        style={({ pressed }) => [
                          styles.declineBtn,
                          { opacity: pressed ? 0.85 : 1 },
                        ]}
                      >
                        <Text style={styles.declineBtnText}>Decline</Text>
                      </Pressable>
                    </View>
                  )}

                  {/* Assigned Footer */}
                  {item.status === "assigned" && (
                    <View style={styles.assignedFooter}>
                      <UserCheck size={14} color="#453332" />
                      <Text style={styles.assignedFooterText}>
                        Assigned to {item.assignedStaffName || "Lead Tailor"}
                      </Text>
                    </View>
                  )}
                </Pressable>
              );
            }}
          />
        )}
      </View>

      {/* Staff Assignment Modal */}
      <Modal visible={assignModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Assign Tailor</Text>
              <Pressable onPress={() => setAssignModalVisible(false)}>
                <X size={20} color="#453332" />
              </Pressable>
            </View>

            <Text style={styles.modalSubtitle}>
              Select a team member for {assigningBooking?.customerName}'s fitting:
            </Text>

            {staffList.length === 0 ? (
              <View style={{ marginVertical: 12 }}>
                <Pressable
                  onPress={() => handleConfirmAssign("Lead Atelier Stylist")}
                  style={styles.staffItem}
                >
                  <Text style={styles.staffItemName}>Lead Atelier Stylist (You)</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleConfirmAssign("Master Cutter")}
                  style={styles.staffItem}
                >
                  <Text style={styles.staffItemName}>Master Cutter</Text>
                </Pressable>
              </View>
            ) : (
              staffList.map((st) => (
                <Pressable
                  key={st.id}
                  onPress={() => handleConfirmAssign(st.email.split("@")[0])}
                  style={styles.staffItem}
                >
                  <Text style={styles.staffItemName}>{st.email}</Text>
                </Pressable>
              ))
            )}
          </View>
        </View>
      </Modal>

      {/* Transcript Detail Modal */}
      <Modal visible={detailModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "85%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Fitting Request</Text>
              <Pressable onPress={() => setDetailModalVisible(false)}>
                <X size={20} color="#453332" />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>AI Concierge Summary</Text>
                <Text style={styles.summaryText}>{selectedBooking?.summary}</Text>
              </View>

              <Text style={styles.transcriptSectionTitle}>Conversation Exchanges</Text>

              {loadingTranscript ? (
                <ActivityIndicator color="#453332" style={{ marginVertical: 20 }} />
              ) : (
                transcript.map((t, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.chatBubble,
                      t.role === "user" ? styles.userBubble : styles.modelBubble,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chatText,
                        t.role === "user" ? styles.userChatText : styles.modelChatText,
                      ]}
                    >
                      {t.text}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
    paddingHorizontal: 20,
    paddingTop: 36,
  },
  containerLandscape: {
    maxWidth: 680,
    alignSelf: "center",
    width: "100%",
  },
  screenTitle: {
    ...typeScale.pageTitle,
    color: "#453332",
    marginBottom: 20,
    paddingHorizontal: 4,
  },
  pillsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },
  pill: {
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.3)",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: "center",
    alignItems: "center",
  },
  pillActive: {
    backgroundColor: "#F96951",
    borderColor: "#F96951",
  },
  pillInactive: {
    backgroundColor: "#FFFFFF",
  },
  pillText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
  },
  pillTextActive: {
    color: "#FFFDF9",
  },
  pillTextInactive: {
    color: "#4A403B",
  },
  loaderContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContent: {
    paddingBottom: 32,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
    shadowColor: "#2B2B2B",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  avatarText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 18,
    color: "#FFFDF9",
  },
  customerInfo: {
    flex: 1,
  },
  customerName: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#404040",
    marginBottom: 2,
  },
  serviceSubtitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#4A403B",
  },
  badge: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.3)",
  },
  badgeAssigned: {
    backgroundColor: "#FFFFFF",
  },
  badgeDeclined: {
    backgroundColor: "#FFFFFF",
  },
  badgeText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 12,
    color: "#453332",
  },
  badgeTextAssigned: {
    color: "#453332",
  },
  badgeTextDeclined: {
    color: "#F96951",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  assignBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  assignBtnText: {
    ...typeScale.button,
    color: "#000000",
  },
  declineBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  declineBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#4A403B",
  },
  assignedFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 0,
    borderTopColor: "rgba(69, 51, 50, 0.08)",
  },
  assignedFooterText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 13,
    color: "#453332",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(43, 43, 43,0.5)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 20,
    color: "#453332",
  },
  modalSubtitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#404040",
    marginBottom: 14,
  },
  staffItem: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.15)",
  },
  staffItemName: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#4A403B",
  },
  summaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.1)",
  },
  summaryLabel: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 12,
    color: "#453332",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  summaryText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#4A403B",
    lineHeight: 20,
  },
  transcriptSectionTitle: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#4A403B",
    marginBottom: 10,
  },
  chatBubble: {
    padding: 12,
    borderRadius: 16,
    marginBottom: 10,
    maxWidth: "85%",
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: "#453332",
  },
  modelBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.1)",
  },
  chatText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
  },
  userChatText: {
    color: "#FFFDF9",
  },
  modelChatText: {
    color: "#4A403B",
  },
});
