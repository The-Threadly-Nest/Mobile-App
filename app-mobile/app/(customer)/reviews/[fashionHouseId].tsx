import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { typeScale } from "@/shared/utils/typeScale";
import React from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import BackArrowIcon from "@/shared/components/BackArrowIcon";

export default function AllReviewsScreen() {
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={[styles.header, navigationHeaderLayout]}>
        <Pressable style={({ pressed }) => [navigationBackLayout(20), { opacity: pressed ? 0.7 : 1 }]} onPress={() => router.back()} hitSlop={10}>
          <BackArrowIcon size={24} color="#453332" />
        </Pressable>
        <Text style={[styles.headerTitle, navigationTitleLayout]}>Customer Reviews</Text>
      </View>

      <View style={styles.emptyState}>
        <Text style={styles.emptyTitle}>No customer reviews yet</Text>
        <Text style={styles.emptyBody}>Verified customer reviews will appear here when reviews are available.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  backBtn: {
    width: 38,
    height: 38,


    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,


  },
  headerTitle: { ...typeScale.pageTitle, color: "#453332" },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
  emptyTitle: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#453332",
    marginBottom: 8,
  },
  emptyBody: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    lineHeight: 20,
    color: "#000000",
    textAlign: "center",
  },
});
