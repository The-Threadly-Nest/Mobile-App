import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useCallback } from "react";
import { View, Pressable, FlatList, Modal, StyleSheet, useWindowDimensions, ActivityIndicator } from "react-native";
import { Text, TextInput } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Search, X, Ruler, UserCheck, MessageSquare, Plus } from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch, apiFetchCollectionPage } from "@/shared/utils/apiClient";
import { createPageCacheOwner, readPageCache, writePageCache } from "@/shared/services/pageCache";

interface CustomerRecord {
  id: string;
  userId?: string | null;
  name: string;
  phone: string;
  ordersCount: number;
  status?: string;
}

export default function CustomersScreen() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const { showAlert, showConfirm } = useAppAlert();
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.role);
  const email = useAuthStore((s) => s.email);
  const cacheOwner = createPageCacheOwner(role, email);

  const [searchQuery, setSearchQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    async function fetchCustomers() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const cached = await readPageCache<CustomerRecord[]>(cacheOwner, "admin-customers");
        if (cancelled) return;
        if (cached) {
          setCustomers(cached);
          setLoading(false);
        }

        const result = await apiFetchCollectionPage<CustomerRecord>("/api/customers?page=1&limit=50", { silent: true });
        if (cancelled) return;
        if (Array.isArray(result.items)) {
          setCustomers(result.items);
          setNextPage(result.nextPage);
          void writePageCache(cacheOwner, "admin-customers", result.items);
        }
      } catch {
        // Keep the last successful device cache visible while offline.
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchCustomers();
    return () => { cancelled = true; };
  }, [cacheOwner, token]));

  const loadMoreCustomers = async () => {
    if (!nextPage || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await apiFetchCollectionPage<CustomerRecord>(
        `/api/customers?page=${nextPage}&limit=50`,
        { silent: true }
      );
      setCustomers((current) => {
        const byId = new Map(current.map((customer) => [customer.id, customer]));
        result.items.forEach((customer) => byId.set(customer.id, customer));
        const merged = Array.from(byId.values());
        void writePageCache(cacheOwner, "admin-customers", merged);
        return merged;
      });
      setNextPage(result.nextPage);
    } finally {
      setLoadingMore(false);
    }
  };

  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleCustomerPress = (customer: CustomerRecord) => {
    setSelectedCustomer(customer);
    setModalVisible(true);
  };

  const handleNavigateToMeasurements = () => {
    if (!selectedCustomer) return;
    const name = selectedCustomer.name;
    setModalVisible(false);
    router.push({
      pathname: "/(admin)/measurements/new",
      params: { customerName: name, customerId: selectedCustomer.id !== selectedCustomer.userId ? selectedCustomer.id : undefined },
    } as any);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={[styles.container, isLandscape && styles.containerLandscape]}>
        {/* Header Row */}
        <View style={[styles.header, navigationHeaderLayout]}>
          <Pressable
            onPress={() => router.push("/(admin)/settings" as any)}
            style={({ pressed }) => [navigationBackLayout(24), { opacity: pressed ? 0.7 : 1 }]}
           hitSlop={10}>
            <BackArrowIcon size={24} color="#453332" />
          </Pressable>
          <Text style={[styles.headerTitle, navigationTitleLayout]}>Customers</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Add customer and measurements" onPress={() => router.push({ pathname: "/(admin)/measurements/new", params: { standalone: "true" } } as any)} style={{ marginLeft: "auto", minHeight: 44, borderRadius: 999, paddingHorizontal: 12, backgroundColor: "#F96951", flexDirection: "row", alignItems: "center", gap: 6 }}><Plus size={18} color="#FFFFFF" /><Text style={[[{ fontFamily: "InstrumentSans-SemiBold", color: "#FFFFFF", fontSize: 13 }, { color: "#000000" }], { color: "#FFFFFF" }]}>Add customer</Text></Pressable>
        </View>

        {/* Search Bar matching mockup */}
        <View style={styles.searchBar}>
          <Search size={20} color="#2B2B2B" style={{ marginRight: 12 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search customers..."
            placeholderTextColor="#453332"
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
        </View>

        {/* Customers List */}
        {loading ? (
          <ActivityIndicator color="#453332" size="large" style={{ marginVertical: 40 }} />
        ) : (
          <FlatList
            data={filteredCustomers}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            onEndReached={() => void loadMoreCustomers()}
            onEndReachedThreshold={0.4}
            ListFooterComponent={loadingMore ? <ActivityIndicator color="#453332" style={{ margin: 16 }} /> : undefined}
            renderItem={({ item }) => {
              const initial = (item.name || "C").charAt(0).toUpperCase();

              return (
                <Pressable
                  onPress={() => handleCustomerPress(item)}
                  style={({ pressed }) => [
                    styles.card,
                    { opacity: pressed ? 0.92 : 1 },
                  ]}
                >
                  {/* Initial Avatar */}
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initial}</Text>
                  </View>

                  {/* Customer Details — Phone number hidden */}
                  <View style={styles.detailsContainer}>
                    <Text style={styles.customerName}>{item.name}</Text>
                  </View>

                  {/* Orders Badge */}
                  <View style={styles.ordersBadge}>
                    <Text style={styles.ordersBadgeText}>
                      {item.ordersCount} {item.ordersCount === 1 ? "orders" : "orders"}
                    </Text>
                  </View>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No customers matching "{searchQuery}"</Text>
              </View>
            }
          />
        )}
      </View>

      {/* Customer Profile & Measurements Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Customer Profile</Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <X size={20} color="#453332" />
              </Pressable>
            </View>

            {selectedCustomer && (
              <View style={{ marginBottom: 20 }}>
                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 16 }}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{selectedCustomer.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ fontFamily: "InstrumentSans-SemiBold", fontSize: 18, color: "#4A403B" }}>
                        {selectedCustomer.name}
                      </Text>
                      <View style={{
                        backgroundColor: selectedCustomer.status === "inactive" ? "#FFFFFF" : "#FFFFFF",
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                        borderRadius: 8
                      }}>
                        <Text style={{
                          fontFamily: "InstrumentSans-SemiBold",
                          fontSize: 11,
                          color: selectedCustomer.status === "inactive" ? "#4A403B" : "#453332"
                        }}>
                          {selectedCustomer.status === "inactive" ? "Inactive" : "Active"}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontFamily: "InstrumentSans-Regular", fontSize: 14, color: "#4A403B" }}>
                      {selectedCustomer.phone}
                    </Text>
                  </View>
                </View>

                <View style={styles.statBox}>
                  <UserCheck size={16} color="#453332" />
                  <Text style={styles.statBoxText}>
                    Total Orders: <Text style={{ fontFamily: "InstrumentSans-SemiBold" }}>{selectedCustomer.ordersCount}</Text>
                  </Text>
                </View>
              </View>
            )}

            {/* Action Buttons */}
            {selectedCustomer && !selectedCustomer.userId ? <Pressable style={{ padding: 14 }} onPress={() => {
              const customer = selectedCustomer;
              showConfirm("Link customer account", "Enter this customer's verified app email. Their saved measurements and orders will become visible to that account. Confirm the address with the customer first.", {
                inputLabel: "Customer email", confirmLabel: "Link account",
                onInputConfirm: async email => {
                  try {
                    const linked = await apiFetch<{ userId: string }>(`/api/customers/${customer.id}/link-account`, { method: "POST", body: JSON.stringify({ email: email.trim() }), silent: true });
                    const updated = { ...customer, userId: linked.userId };
                    setSelectedCustomer(updated);
                    setCustomers(rows => rows.map(row => row.id === customer.id ? updated : row));
                    showAlert("Account linked", "The customer can now see their saved measurements.");
                  } catch (error) { showAlert("Couldn't link account", error instanceof Error ? error.message : "Please try again."); }
                },
              });
            }}><Text>Link to registered customer account</Text></Pressable> : null}
            <Pressable
              onPress={() => {
                setModalVisible(false);
                router.push({
                  pathname: "/admin-messages",
                  params: { customerId: selectedCustomer?.userId || selectedCustomer?.id, customerName: selectedCustomer?.name, activeTab: "customers", openChat: String(Date.now()) },
                } as any);
              }}
              style={({ pressed }) => [
                styles.measActionBtn,
                { opacity: pressed ? 0.85 : 1, marginBottom: 10, backgroundColor: "#F96951" },
              ]}
            >
              <MessageSquare size={18} color="#FFFDF9" style={{ marginRight: 8 }} />
              <Text style={[[styles.measActionBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Chat with {selectedCustomer?.name || "Customer"}</Text>
            </Pressable>

            <Pressable
              onPress={handleNavigateToMeasurements}
              style={({ pressed }) => [
                styles.measActionBtn,
                { opacity: pressed ? 0.85 : 1, marginBottom: 10 },
              ]}
            >
              <Ruler size={18} color="#FFFDF9" style={{ marginRight: 8 }} />
              <Text style={[[styles.measActionBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Take / Edit Measurements</Text>
            </Pressable>

            {selectedCustomer && (
              <Pressable
                onPress={async () => {
                  const newStatus = selectedCustomer.status === "inactive" ? "active" : "inactive";
                  if (token && selectedCustomer.id) {
                    try {
                      await apiFetch(`/api/customers/${selectedCustomer.id}/status`, {
                        method: "PATCH",
                        body: JSON.stringify({ status: newStatus }),
                      });
                    } catch (e) {
                      console.warn("Error updating customer status:", e);
                    }
                  }
                  setSelectedCustomer({ ...selectedCustomer, status: newStatus });
                  setCustomers((prev) =>
                    prev.map((c) => (c.id === selectedCustomer.id ? { ...c, status: newStatus } : c))
                  );
                }}
                style={({ pressed }) => [
                  styles.measActionBtn,
                  { backgroundColor: selectedCustomer.status === "inactive" ? "#F96951" : "#F96951", opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text style={[[styles.measActionBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>
                  {selectedCustomer.status === "inactive" ? "Set Account to Active" : "Mark Account as Inactive"}
                </Text>
              </Pressable>
            )}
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
    paddingHorizontal: 24,
    paddingTop: 36,
  },
  containerLandscape: {
    maxWidth: 680,
    alignSelf: "center",
    width: "100%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  gap: 8, },
  backBtn: {
    width: 44,
    height: 44,



    alignItems: "center",
    justifyContent: "center",
    marginRight: 0,
  },
  headerTitle: {
    ...typeScale.pageTitle,
    color: "#000000",
    letterSpacing: -0.2,
  },
  searchBar: {
    height: 54,
    borderRadius: 36,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontFamily: "InstrumentSans-Regular",
    fontSize: 15,
    color: "#4A403B",
  },
  listContent: {
    paddingBottom: 32,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    shadowColor: "#2B2B2B",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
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
  detailsContainer: {
    flex: 1,
  },
  customerName: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#4A403B",
    marginBottom: 4,
  },
  customerPhone: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#4A403B",
  },
  ordersBadge: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  ordersBadgeText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 12,
    color: "#453332",
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: "center",
  },
  emptyText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#4A403B",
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
    marginBottom: 18,
  },
  modalTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 20,
    color: "#453332",
  },
  statBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.1)",
  },
  statBoxText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#4A403B",
  },
  measActionBtn: {
    height: 54,
    borderRadius: 27,
    backgroundColor: "#F96951",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  measActionBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#000000",
  },
});
