import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect, useCallback } from "react";
import { View, Pressable, FlatList, ActivityIndicator, StyleSheet, useWindowDimensions } from "react-native";
import { Text, TextInput } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Search, Plus, Users, Trash2 } from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import Svg, { Rect, Defs, LinearGradient, Stop } from "react-native-svg";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { createPageCacheOwner, readPageCache, writePageCache } from "@/shared/services/pageCache";
import { useAppAlert } from "@/shared/hooks/useAppAlert";

interface StaffMember {
  id: string;
  name: string;
  email: string;
  active: boolean;
  inactive?: boolean;
  activeOrders: number;
  unreadCount?: number;
}

function GradientAvatar({ initial }: { initial: string }) {
  return (
    <View style={styles.avatarWrapper}>
      <Svg width={40} height={40} viewBox="0 0 40 40" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="avatarGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#453332" />
            <Stop offset="100%" stopColor="#453332" />
          </LinearGradient>
        </Defs>
        <Rect width="40" height="40" rx="20" fill="url(#avatarGrad)" />
      </Svg>
      <Text style={styles.avatarText}>{initial}</Text>
    </View>
  );
}

function FloatingAddCircle({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.floatingCircle,
        {
          opacity: pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
      ]}
    >
      <Plus size={28} color="#FFFDF9" strokeWidth={2.5} />
    </Pressable>
  );
}

export default function StaffScreen() {
  const { showAlert, showConfirm } = useAppAlert();
  const [removing, setRemoving] = useState<string | null>(null);
  const [resending, setResending] = useState<string | null>(null);
  const resendInvitation = async (member: StaffMember) => {
    if (resending) return;
    setResending(member.id);
    try {
      const response = await apiFetch<{ message: string }>(`/api/staff/${member.id}/resend-activation`, { method: "POST", silent: true });
      showAlert("Invitation sent", response.message);
    } catch (error) {
      showAlert("Couldn't send invitation", error instanceof Error ? error.message : "Please try again shortly.");
    } finally { setResending(null); }
  };
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const [searchQuery, setSearchQuery] = useState("");
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [fetchingStaff, setFetchingStaff] = useState(false);

  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.role);
  const email = useAuthStore((s) => s.email);
  const cacheOwner = createPageCacheOwner(role, email);

  const fetchStaff = useCallback(async () => {
    if (!token) return;
    setFetchingStaff(true);
    try {
      const cached = await readPageCache<StaffMember[]>(cacheOwner, "admin-staff");
      if (cached) {
        setStaffList(cached);
        setFetchingStaff(false);
      }
      const data = await apiFetch<any[]>("/api/staff", { silent: true });
      if (Array.isArray(data)) {
        const mapped: StaffMember[] = data.map((st: any) => {
          const rawName = st.name ? st.name.trim() : "";
          const emailParts = st.email ? st.email.split("@")[0].split(/[._-]/) : ["Staff"];
          const fallbackName = emailParts.map((p: string) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
          return {
            id: st.id,
            name: rawName || fallbackName,
            email: st.email,
            active: st.active ?? true,
            inactive: st.inactive === true,
            activeOrders: typeof st.activeOrders === "number" ? st.activeOrders : 0,
            unreadCount: typeof st.unreadCount === "number" ? st.unreadCount : 0,
          };
        });
        setStaffList(mapped);
        void writePageCache(cacheOwner, "admin-staff", mapped);
      }
    } catch (e) {
      console.warn("Failed to fetch staff list", e);
    } finally {
      setFetchingStaff(false);
    }
  }, [cacheOwner, token]);

  useFocusEffect(
    useCallback(() => {
      fetchStaff();
    }, [fetchStaff])
  );

  const filteredStaff = staffList.filter(
    (st) =>
      st.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      st.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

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

          <Text style={[styles.headerTitle, navigationTitleLayout]}>Staff</Text>
        </View>

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <Search size={20} color="#2B2B2B" style={{ marginRight: 12 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search staff members..."
            placeholderTextColor="#453332"
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
        </View>

        {/* Staff List */}
        {fetchingStaff && staffList.length === 0 ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator color="#453332" size="large" />
          </View>
        ) : (
          <FlatList
            data={filteredStaff}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const initial = (item.name || "S").charAt(0).toUpperCase();

              return (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/admin-staff-chat",
                      params: { staffId: item.id },
                    })
                  }
                  style={({ pressed }) => [
                    styles.card,
                    { opacity: pressed ? 0.94 : 1 },
                  ]}
                >
                  {/* Linear Gradient Avatar */}
                  <GradientAvatar initial={initial} />

                  {/* Text Column */}
                  <View style={styles.detailsContainer}>
                    <Text style={styles.staffName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.staffEmail} numberOfLines={1}>{item.email}</Text>
                    <Text style={styles.ordersText}>
                      {item.activeOrders} active {item.activeOrders === 1 ? "order" : "orders"}
                    </Text>
                  </View>

                  {/* Unread Badge or Active Status */}
                  <View style={{ width:'100%',marginTop:16,flexDirection: "row", flexWrap:'wrap',alignItems: "center", gap: 8 }}>
                    {item.unreadCount && item.unreadCount > 0 ? (
                      <View
                        style={{
                          backgroundColor: "#F96951",
                          minWidth: 22,
                          height: 22,
                          borderRadius: 11,
                          paddingHorizontal: 6,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ fontFamily: "InstrumentSans-SemiBold", fontSize: 11, color: "#FFFDF9" }}>
                          {item.unreadCount}
                        </Text>
                      </View>
                    ) : null}

                    <View style={[styles.badge, item.active ? styles.badgeActive : styles.badgePending]}>
                      <Text style={[styles.badgeText, item.active ? styles.badgeTextActive : styles.badgeTextPending]}>
                        {item.active ? "Active" : item.inactive ? "Inactive" : "Pending"}
                      </Text>
                    </View>
                    {(item.active || item.inactive) && <Pressable accessibilityRole="button" disabled={removing !== null} onPress={event=>{
                      event.stopPropagation();
                      showConfirm(item.active?'Make staff inactive?':'Reactivate staff?',item.active?'This removes app access without deleting history. Reassign unfinished orders first.':'Restore this staff member’s app access.',{confirmLabel:item.active?'Make inactive':'Reactivate',onConfirm:()=>{void(async()=>{
                        setRemoving(item.id);
                        try{await apiFetch(`/api/staff/${item.id}/active`,{method:'PATCH',body:JSON.stringify({active:!item.active}),silent:true});await fetchStaff();}
                        catch(error){showAlert('Could not update staff',error instanceof Error?error.message:'Please try again.');}
                        finally{setRemoving(null);}
                      })();}});
                    }} style={{minHeight:44,paddingHorizontal:16,justifyContent:'center',borderRadius:36,borderWidth:1,borderColor:'#453332',backgroundColor:'#FFFFFF'}}><Text style={{fontFamily:'InstrumentSans-SemiBold',fontSize:14,lineHeight:20,color:'#453332'}}>{item.active?'Make inactive':'Reactivate'}</Text></Pressable>}
                    {!item.active && !item.inactive && <Pressable accessibilityRole="button" accessibilityLabel={`Resend invitation to ${item.name}`} disabled={resending !== null} onPress={event => { event.stopPropagation(); void resendInvitation(item); }} style={{ borderRadius: 999, backgroundColor: "#453332", paddingHorizontal: 12, paddingVertical: 9 }}><Text style={[{ color: "#FFFFFF", fontSize: 12 }, { color: "#FFFFFF" }]}>{resending === item.id ? "Sending…" : "Resend"}</Text></Pressable>}
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} disabled={removing !== null} hitSlop={8} onPress={event => {
                      event.stopPropagation();
                      showConfirm("Remove staff member?", `${item.name} will lose access to your fashion house. Completed order history stays saved. Reassign unfinished orders first.`, {
                        confirmLabel: "Remove",
                        onConfirm: () => { void (async () => {
                          setRemoving(item.id);
                          try {
                            await apiFetch(`/api/staff/${item.id}`, { method: "DELETE", silent: true });
                            const remaining = staffList.filter(member => member.id !== item.id);
                            setStaffList(remaining);
                            void writePageCache(cacheOwner, "admin-staff", remaining);
                          } catch (error) { showAlert("Couldn't remove staff", error instanceof Error ? error.message : "Please try again."); }
                          finally { setRemoving(null); }
                        })(); },
                      });
                    }}><Trash2 size={18} color="#453332" /></Pressable>
                  </View>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconCircle}>
                  <Users size={28} color="#453332" />
                </View>
                <Text style={styles.emptyTitle}>
                  {searchQuery ? "No matching staff member" : "No staff members yet"}
                </Text>
                <Text style={styles.emptySubtext}>
                  {searchQuery
                    ? `No staff member matches "${searchQuery}". Check the spelling or clear your search query.`
                    : "Invite your tailors, cutters, and floor staff to collaborate on assigned orders."}
                </Text>
                {searchQuery ? (
                  <Pressable
                    onPress={() => setSearchQuery("")}
                    style={({ pressed }) => [
                      styles.emptyActionBtn,
                      { opacity: pressed ? 0.85 : 1 },
                    ]}
                  >
                    <Text style={[[styles.emptyActionBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Clear Search</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => router.push("/(admin)/staff/invite" as any)}
                    style={({ pressed }) => [
                      styles.emptyActionBtn,
                      { opacity: pressed ? 0.85 : 1 },
                    ]}
                  >
                    <Text style={[[styles.emptyActionBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>+ Invite Staff Member</Text>
                  </Pressable>
                )}
              </View>
            }
          />
        )}

        {/* 56x56 Floating Gold Action Circle at bottom right */}
        <FloatingAddCircle
          onPress={() => router.push("/(admin)/staff/invite" as any)}
        />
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
    paddingHorizontal: 24,
    paddingTop: 36,
    position: "relative",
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
    color: "#453332",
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
  loaderContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContent: {
    paddingBottom: 96,
  },
  card: {
    width: "100%",
    maxWidth: 376,
    minHeight: 114,
    alignSelf: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingVertical: 24,
    marginBottom: 16,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    shadowColor: "#2B2B2B",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  avatarWrapper: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
  },
  avatarText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 17,
    color: "#FFFDF9",
  },
  detailsContainer: {
    flex: 1,
    paddingRight: 8,
  },
  staffName: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 16,
    color: "#4A403B",
    marginBottom: 2,
  },
  staffEmail: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#4A403B",
    marginBottom: 2,
  },
  ordersText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#4A403B",
  },
  badge: {
    width: 53,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  badgeActive: {
    backgroundColor: "rgba(69, 51, 50, 0.25)",
  },
  badgePending: {
    backgroundColor: "rgba(249, 105, 81, 0.2)",
  },
  badgeText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 11.5,
  },
  badgeTextActive: {
    color: "#453332",
  },
  badgeTextPending: {
    color: "#F96951",
  },
  emptyContainer: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    marginVertical: 12,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.1)",
    shadowColor: "#2B2B2B",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 18,
    color: "#453332",
    marginBottom: 6,
    textAlign: "center",
  },
  emptySubtext: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    lineHeight: 19,
    color: "#404040",
    textAlign: "center",
    marginBottom: 20,
    maxWidth: 280,
  },
  emptyActionBtn: {
    backgroundColor: "#F96951",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
  },
  emptyActionBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  floatingCircle: {
    position: "absolute",
    bottom: 32,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#453332",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
});
