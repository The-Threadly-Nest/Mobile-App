import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useCallback } from "react";
import { View, Pressable, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import {
  User,
  Tag,
  PenTool,
  Users,
  Ruler,
  FileText,
  Calendar,
  LogOut,
  MessageSquare,
  WalletCards,
} from "lucide-react-native";
import { useAuthStore } from "@/stores/useAuthStore";
import { adminApi, apiFetch, getCachedResponse, ApiError } from "@/shared/utils/apiClient";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { ProfileDesignIcon, ProfileMenuGroups } from "@/shared/components/ProfileDesign";
import { formatCurrency } from "@/shared/utils/formatters";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { ActivityBadge, useActivityBadges } from "@/shared/components/ActivityBadges";
import { PaymentDetailsModal } from "@/shared/components/PaymentDetailsModal";

const TOMATO = "#F96951";
const WALLET_ENDPOINT = '/api/payments/seller/summary';
type WalletSummary = { enabled: boolean; earnings?: Array<{ currency: string; sellerEarnings: string | null; pending: boolean; estimated?: boolean }> };
const walletAmount = (summary: WalletSummary | undefined): string | null => !summary?.enabled ? null
  : summary.earnings === undefined ? 'Earnings pending'
  : summary.earnings.map(item => item.pending || item.sellerEarnings === null ? `${item.currency} · earnings pending` : `${item.currency} ${Number(item.sellerEarnings).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join('\n') || '0.00';

export default function AdminSettingsScreen() {
  const { messages, requests } = useActivityBadges();
  const insets = useSafeAreaInsets();
  const { showAlert, showConfirm } = useAppAlert();

  const logout = useAuthStore((s) => s.logout);
  const name = useAuthStore((s) => s.name);
  const storedShopName = useAuthStore((s) => s.shopName);
  const token = useAuthStore((s) => s.token);

  const [businessName, setBusinessName] = useState(storedShopName || name || "");
  const [received, setReceived] = useState<string | null>(() => walletAmount(getCachedResponse<WalletSummary>(WALLET_ENDPOINT)));
  const [walletToken, setWalletToken] = useState(token);
  const [earningsLoading, setEarningsLoading] = useState(() => !getCachedResponse<WalletSummary>(WALLET_ENDPOINT));
  const [walletStale, setWalletStale] = useState(false);
  const [estimatedEarnings, setEstimatedEarnings] = useState(false);
  const [withdrawVerified,setWithdrawVerified]=useState(false);
  const [paymentDetailsOpen, setPaymentDetailsOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const cachedWallet = getCachedResponse<WalletSummary>(WALLET_ENDPOINT);
      setWalletToken(token);
      if (cachedWallet) setReceived(walletAmount(cachedWallet));
      else if (walletToken !== token) setReceived(null);
      setWithdrawVerified(false);
      apiFetch<{verified:boolean}>('/api/seller/withdrawals',{silent:true,cache:'no-store'}).then(result=>{if(active)setWithdrawVerified(result.verified);}).catch(()=>{if(active)setWithdrawVerified(false);});
      async function loadData() {
        if (!token) { if (active) { setReceived(null); setEarningsLoading(false); } return; }
        setEarningsLoading(true);
        try {
          const [profileRes, paymentsRes] = await Promise.allSettled([
            adminApi.getProfile(),
            apiFetch<WalletSummary>(WALLET_ENDPOINT, { silent: true, cache: "reload" }),
          ]);
          if (active && paymentsRes.status === "fulfilled" && paymentsRes.value.enabled) {
            setEstimatedEarnings(Boolean(paymentsRes.value.earnings?.some(item => item.estimated)));
            setReceived(walletAmount(paymentsRes.value));
            setWalletStale(false);
          } else if (active) {
            if (paymentsRes.status === 'fulfilled' || (paymentsRes.reason instanceof ApiError && [401, 403].includes(paymentsRes.reason.details.status))) setReceived(null);
            setWalletStale(paymentsRes.status === 'rejected');
          }

          if (active && profileRes.status === "fulfilled" && profileRes.value?.fashionHouse) {
            const house = profileRes.value.fashionHouse;
            if (house.shopName || house.name) {
              setBusinessName(house.shopName || house.name);
            }
          }

        } catch {
          if (active) setWalletStale(true);
        } finally {
          if (active) setEarningsLoading(false);
        }
      }
      void loadData();
      return () => {
        active = false;
      };
    }, [token])
  );

  const handleLogout = () => {
    showConfirm("Log Out", "Are you sure you want to log out of your Owuja account?", {
      confirmLabel: "Log Out",
      cancelLabel: "Cancel",
      onConfirm: () => {
        logout();
        router.replace("/(auth)/login");
      },
    });
  };

  const handleBack = () => {
    router.replace("/(admin)/dashboard" as any);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        style={{ flex: 1, backgroundColor: "#FFFFFF" }}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom + 110, 130) }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ─── Top Header Card (Figma Node 201:4329) ─── */}
        <View style={styles.headerCard}>
          <View style={[styles.topNavRow, navigationHeaderLayout]}>
            <Pressable
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={({ pressed }) => [navigationBackLayout(20), { opacity: pressed ? 0.7 : 1 }]}
             hitSlop={10}>
              <BackArrowIcon color="#FFFDF9" />
            </Pressable>
            <Text style={[styles.headerTitle, navigationTitleLayout]}>My Profile</Text>
          </View>

          <Text style={styles.balanceLabel}>Wallet</Text>
          <Text accessibilityLiveRegion="polite" style={styles.balanceValue}>{walletToken === token ? received ?? (earningsLoading ? "—" : "Unavailable") : '—'}</Text>
          {walletStale && walletToken === token && received !== null ? <Text style={styles.balanceLabel}>Last loaded balance · Unable to refresh</Text> : null}

          <Pressable
            disabled={!withdrawVerified}
            onPress={()=>router.push('/(admin)/withdrawals')}
            style={[styles.withdrawBtn, { opacity: withdrawVerified?1:0.45, borderColor: "#FFFFFF" }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !withdrawVerified }}
          >
            <Text style={[styles.withdrawBtnText, { color: "#FFFFFF" }]}>Request withdrawal</Text>
          </Pressable>
        </View>

        {/* ─── Menu Groups Styled in Tomato like Profile Page ─── */}
        <View style={styles.menuContainer}>
          <ProfileMenuGroups>
            {/* 1. Personal Info */}
            <Pressable
              onPress={() => router.push("/(admin)/profile-edit")}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <User size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Personal Info</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => setPaymentDetailsOpen(true)}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}><WalletCards size={22} color={TOMATO} strokeWidth={1.8} /></View>
              <Text style={styles.menuRowTitle}>Payment details</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            {/* 2. Catalog */}
            <Pressable accessibilityRole="button" onPress={() => router.push("/(admin)/identity-verification" as any)} style={styles.menuRow}>
              <View style={styles.iconCircle}><User size={22} color={TOMATO} /></View><Text style={styles.menuRowTitle}>Identity verification</Text><ProfileDesignIcon name="chevron" />
            </Pressable>
            <Pressable onPress={() => router.push("/(admin)/decline-history" as any)} style={styles.menuRow}><View style={styles.iconCircle}><FileText size={22} color={TOMATO} /></View><Text style={styles.menuRowTitle}>Decline history</Text><ProfileDesignIcon name="chevron" /></Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push("/(admin)/escalations")} style={styles.menuRow}>
              <View style={styles.iconCircle}><Calendar size={22} color={TOMATO} /></View><Text style={styles.menuRowTitle}>Order requests</Text><ActivityBadge count={requests} /><ProfileDesignIcon name="chevron" />
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push("/admin-messages")} style={styles.menuRow}>
              <View style={styles.iconCircle}><MessageSquare size={22} color={TOMATO} /></View>
              <Text style={styles.menuRowTitle}>Messages</Text><ActivityBadge count={messages} /><ProfileDesignIcon name="chevron" />
            </Pressable>
            <Pressable
              onPress={() => router.push("/(admin)/catalog")}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <Tag size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Catalog</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            {/* 3. Moodboard */}
            <Pressable
              onPress={() => router.push("/(admin)/moodboard")}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <PenTool size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Moodboard</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            {/* 4. Staff */}
            <Pressable
              onPress={() => router.push("/(admin)/staff")}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <Users size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Staff</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            {/* 5. Customers & Measurements */}
            <Pressable
              onPress={() => router.push("/(admin)/customers")}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <Ruler size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Customers & Measurements</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            {/* 6. Invoices */}
            <Pressable
              onPress={() => router.push("/(admin)/invoices")}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <FileText size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Invoices</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            {/* 7. Fitting Slots */}
            <Pressable
              onPress={() => router.push("/(admin)/fitting-slots" as any)}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <Calendar size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Fitting Slots</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>

            {/* 8. Log Out */}
            <Pressable
              onPress={handleLogout}
              style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={styles.iconCircle}>
                <LogOut size={22} color={TOMATO} strokeWidth={1.8} />
              </View>
              <Text style={styles.menuRowTitle}>Log Out</Text>
              <ProfileDesignIcon name="chevron" />
            </Pressable>
          </ProfileMenuGroups>
        </View>
      </ScrollView>
      <PaymentDetailsModal visible={paymentDetailsOpen} onClose={() => setPaymentDetailsOpen(false)}/>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#453332",
  },
  scrollContent: {
    paddingBottom: 40,
  },
  headerCard: {
    backgroundColor: "#453332",
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: SCREEN_TOP_SPACING,
    paddingBottom: 26,
    alignItems: "center",
  },
  topNavRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 24,
  },
  circularBackBtn: {
    width: 44,
    height: 44,


    alignItems: "center",
    justifyContent: "center",
  marginRight: 0, },
  headerTitle: {
    ...typeScale.pageTitle,
    flex: 1,
    textAlign: "center",
    paddingRight: 60,
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
  balanceLabel: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "rgba(255, 255, 255, 0.85)",
    marginBottom: 6,
  },
  balanceValue: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 26,
    lineHeight: 34,
    textAlign: "center",
    alignSelf: "stretch",
    color: "#FFFFFF",
    letterSpacing: -0.5,
    marginBottom: 16,
  },
  withdrawBtn: {
    borderWidth: 1,
    borderColor: "#FFFFFF",
    borderRadius: 36,
    paddingHorizontal: 20,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  withdrawBtnText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 13,
    color: "#453332",
  },
  menuContainer: {
    paddingTop: 20,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 74,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
    elevation: 0,
    shadowColor: "#404040",
    shadowOpacity: 0,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  menuRowTitle: {
    flex: 1,
    fontFamily: "InstrumentSans-Medium",
    fontSize: 14,
    color: "#000000",
  },
});
