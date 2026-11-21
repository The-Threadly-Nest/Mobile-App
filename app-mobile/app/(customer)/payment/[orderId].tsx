import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import OrderPaymentPanel from "@/shared/components/OrderPaymentPanel";
import { Text } from "@/shared/components/Typography";
import { Button } from "@/shared/components/Button";
import { colors, textStyles } from "@/shared/utils/designTokens";
import { navigationBackLayout, navigationHeaderLayout } from "@/shared/utils/navigationHeader";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";

export default function OrderPaymentScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const validId = typeof orderId === "string" && /^[0-9a-f-]{36}$/i.test(orderId);
  return <SafeAreaView style={styles.page} edges={["top"]}>
    <View style={[styles.header, navigationHeaderLayout]}>
      <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={10} style={navigationBackLayout(20)} onPress={() => router.canGoBack() ? router.back() : router.replace("/(customer)/(tabs)/orders")}><BackArrowIcon size={24} color={colors.secondary} /></Pressable>
      <Text style={styles.title}>Complete payment</Text>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.body}>Your order is saved. Payment is confirmed only after Owuja verifies it securely.</Text>
      {validId ? <OrderPaymentPanel orderId={orderId} showUnavailable /> : <Text style={styles.body}>Please reopen this order from My Orders.</Text>}
      <Button variant="secondary" label="View order" onPress={() => validId ? router.replace({ pathname: "/(customer)/orders/[orderId]", params: { orderId } }) : router.replace("/(customer)/(tabs)/orders")} />
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 20, paddingTop: SCREEN_TOP_SPACING, paddingBottom: 16 },
  title: { ...textStyles.titleSemibold, color: colors.secondary },
  content: { padding: 20, paddingBottom: 48, gap: 16 },
  body: { ...textStyles.bodyM, color: colors.additionalText },
});
