import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bell } from "lucide-react-native";
import { router } from "expo-router";
import { Text } from "@/shared/components/Typography";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";
import { apiFetch } from "@/shared/utils/apiClient";
import { useAuthStore } from '@/stores/useAuthStore';

type MessageThread = {
  customerId: string;
  customerName: string;
  latestMessage?: string;
  latestAt?: string | null;
  unreadCount: number;
  fashionHouseId?: string;
  fashionHouseName?: string;
};

export default function AdminNotificationsScreen() {
  const role = useAuthStore(state => state.role);
  const token = useAuthStore(state => state.token);
  const customer = role === 'customer';
  const [tab, setTab] = useState<"notifications" | "messages">("notifications");
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setThreads([]);
    apiFetch<MessageThread[]>(customer ? '/api/direct-messages/my-threads' : '/api/direct-messages/threads', { silent: true })
      .then((data) => {
        if (active && Array.isArray(data)) setThreads(data);
      })
      .catch(() => {
        if (active) setThreads([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, customer, token]);

  const openChat = (item: MessageThread) => {
    if (customer && item.fashionHouseId) router.push({pathname:'/(customer)/direct-chat/[fashionHouseId]',params:{fashionHouseId:item.fashionHouseId,fashionHouseName:item.fashionHouseName || 'Fashion house'}});
    else if (!customer && item.customerId) router.push({pathname:'/admin-messages',params:{customerId:item.customerId,customerName:item.customerName,openChat:String(Date.now())}});
  };
  const visibleThreads = tab === 'notifications' ? threads.filter(item => item.unreadCount > 0) : threads;

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <View style={[styles.header, navigationHeaderLayout]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          style={({ pressed }) => [navigationBackLayout(22), { opacity: pressed ? 0.7 : 1 }]}
          onPress={() => router.canGoBack() ? router.back() : router.replace(customer ? '/(customer)/(tabs)/browse' : '/(admin)/dashboard')}
        >
          <BackArrowIcon />
        </Pressable>
        <Text style={[styles.title, navigationTitleLayout]}>Notifications</Text>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === "notifications" }} style={styles.tab} onPress={() => setTab("notifications")}>
          <Text style={[styles.tabText, tab === "notifications" && styles.activeText]}>Notifications</Text>
          {tab === "notifications" ? <View style={styles.activeLine} /> : null}
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === "messages" }}
          style={styles.tab}
          onPress={() => setTab("messages")}
        >
          <Text style={[styles.tabText, tab === "messages" && styles.activeText]}>Messages</Text>
          {tab === "messages" ? <View style={styles.activeLine} /> : null}
        </Pressable>
      </View>

      {tab === "notifications" && !loading && visibleThreads.length === 0 ? (
        <View style={styles.empty}>
          <Bell size={32} color="#2B2B2B" strokeWidth={2} />
          <Text style={styles.emptyTitle}>You're all caught up</Text>
          <Text style={styles.emptyText}>Unread conversation alerts appear here.</Text>
        </View>
      ) : loading ? (
        <View style={styles.empty}><ActivityIndicator color="#453332" /></View>
      ) : (
        <FlatList
          data={visibleThreads}
          keyExtractor={(item) => customer ? item.fashionHouseId! : item.customerId}
          contentContainerStyle={[styles.messageList, threads.length === 0 && styles.emptyList]}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={`Open chat with ${customer ? item.fashionHouseName : item.customerName}`} onPress={() => openChat(item)} style={styles.messageRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{(customer ? item.fashionHouseName : item.customerName)?.charAt(0).toUpperCase() || 'C'}</Text>
              </View>
              <View style={styles.messageContent}>
                <Text style={styles.messageName}>{customer ? item.fashionHouseName || 'Fashion house' : item.customerName || 'Customer'}</Text>
                <Text style={styles.messagePreview} numberOfLines={1}>{item.latestMessage || "No messages yet"}</Text>
              </View>
              {item.unreadCount > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{item.unreadCount}</Text></View> : null}
            </Pressable>
          )}
          ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>No messages yet</Text><Text style={styles.emptyText}>Messages from customers appear here.</Text></View>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 22, paddingTop: SCREEN_TOP_SPACING, paddingBottom: 12 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: "InstrumentSans-Regular", fontSize: 18, color: "#453332" },
  tabs: { flexDirection: "row", height: 48, marginHorizontal: 48, marginTop: -12, marginBottom: 8 },
  tab: { flex: 1, alignItems: "center", justifyContent: "flex-end", paddingBottom: 8, position: "relative" },
  tabText: { fontFamily: "InstrumentSans-Regular", fontSize: 14, color: "#000000" },
  activeText: { color: "#F96951" },
  activeLine: { position: "absolute", bottom: 0, left: 0, right: 0, height: 2, backgroundColor: "#453332" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, paddingBottom: 80, gap: 12 },
  emptyTitle: { fontFamily: "InstrumentSans-Medium", fontSize: 24, color: "#453332" },
  emptyText: { fontFamily: "InstrumentSans-Regular", fontSize: 16, color: "#453332", textAlign: "center" },
  messageList: { paddingHorizontal: 24, paddingBottom: 24 },
  emptyList: { flexGrow: 1 },
  messageRow: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 15 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DFDFDF", alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: "InstrumentSans-Medium", fontSize: 12, color: "#453332" },
  messageContent: { flex: 1, gap: 5 },
  messageName: { fontFamily: "InstrumentSans-Regular", fontSize: 16, color: "#000000" },
  messagePreview: { fontFamily: "InstrumentSans-Regular", fontSize: 12, color: "#000000" },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: "#F96951", alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: "InstrumentSans-Regular", fontSize: 10, color: "#FFFFFF" },
});
