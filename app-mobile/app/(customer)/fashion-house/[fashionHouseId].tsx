import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useEffect } from "react";
import { View, ScrollView, Pressable, StyleSheet, ActivityIndicator, useWindowDimensions, Alert, Share } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, router } from "expo-router";
import { Star, Calendar, Store, MoreVertical } from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { apiFetch } from "@/shared/utils/apiClient";
import CachedImage from "@/shared/components/CachedImage";
import { useAuthStore } from "@/stores/useAuthStore";
import { createPageCacheOwner, readPageCache, writePageCache } from "@/shared/services/pageCache";
import { formatCurrency } from "@/shared/utils/formatters";

function renderStars(rating: number) {
  return Array.from({ length: 5 }).map((_, i) => (
    <Star
      key={i}
      size={14}
      color="#453332"
      fill={i < Math.floor(rating) ? "#453332" : "transparent"}
      style={{ marginRight: 2 }}
    />
  ));
}

export default function FashionHouseScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const {
    fashionHouseId,
    initialName,
    initialLocation,
    initialImage,
    initialBio,
  } = useLocalSearchParams<{
    fashionHouseId: string;
    initialName?: string;
    initialLocation?: string;
    initialImage?: string;
    initialBio?: string;
  }>();

  const targetId = fashionHouseId || "";
  const role = useAuthStore((state) => state.role);
  const email = useAuthStore((state) => state.email);
  const cacheOwner = createPageCacheOwner(role, email);
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const portfolioOffset = React.useRef(0);

  const [fhData, setFhData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadDetails() {
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(targetId)) {
        setLoadError("This fashion house link is invalid.");
        setLoading(false);
        return;
      }
      try {
        const cached = await readPageCache<any>(cacheOwner, `fashion-house:${targetId}`);
        if (!mounted) return;
        if (cached) {
          setFhData(cached);
          setLoading(false);
        }
        const fetched = await apiFetch<any>(`/api/fashion-houses/${targetId}`, { silent: true });
        if (mounted && fetched && fetched.id) {
          setFhData(fetched);
          void writePageCache(cacheOwner, `fashion-house:${targetId}`, fetched);
        }
      } catch (e) {
        console.log("Could not load fashion house details:", e);
        if (mounted && !fhData) setLoadError("Could not load this fashion house. Please try again.");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadDetails();
    return () => {
      mounted = false;
    };
  }, [cacheOwner, targetId]);

  const displayName = fhData?.shopName || initialName || "Fashion House";
  const displayLocation = fhData?.location || initialLocation || "Location not provided";
  const displayBio =
    fhData?.bio ||
    initialBio || "No description has been provided yet.";

  const coverImage =
    fhData?.brandLogoUrl ||
    (fhData?.catalogItems && fhData.catalogItems.length > 0 ? fhData.catalogItems[0].imageUrl : null) ||
    initialImage;

  const catalogItems = fhData?.catalogItems || [];
  const catalogPrices = catalogItems
    .map((item: any) => Number(item.priceFrom))
    .filter((price: number) => Number.isFinite(price) && price > 0);
  const minimumPrice = catalogPrices.length > 0 ? Math.min(...catalogPrices) : null;

  const reviews =
    Array.isArray(fhData?.reviews) && fhData.reviews.length > 0
      ? fhData.reviews.map((r: any) => ({
        name: r.user?.name || r.name || "Customer",
        text: r.comment || r.text || "",
        rating: r.rating || 0,
        date: r.createdAt ? new Date(r.createdAt).toLocaleDateString() : (r.date || ""),
      }))
      : [];

  const rawOrdersCount = fhData?.ordersCount ?? fhData?._count?.orders ?? 0;

  const rating = Number(
    fhData?.rating ??
    (reviews.length > 0
      ? reviews.reduce((acc: number, r: any) => acc + (r.rating || 0), 0) / reviews.length
      : 0)
  );

  const formatOrdersText = (count: number) => {
    if (count >= 1000) {
      const formatted = (count / 1000).toFixed(1).replace(/\.0$/, "");
      return `${formatted}k+`;
    }
    if (count > 0) {
      return `${count}+`;
    }
    return "0";
  };

  const handleMoreOptions = () => {
    Alert.alert(
      displayName,
      "Fashion House Options",
      [
        {
          text: "Share Profile",
          onPress: async () => {
            try {
              await Share.share({
                title: displayName,
                message: `Check out ${displayName} on The Fashion House!`,
              });
            } catch {
              // User dismissed
            }
          },
        },
        {
          text: "Report Fashion House",
          style: "destructive",
          onPress: () => {
            Alert.alert("Report Received", "Thank you. Our moderation team will review this fashion house.");
          },
        },
        { text: "Cancel", style: "cancel" },
      ]
    );
  };

  if (loading && !fhData && !initialName) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: "center", alignItems: "center" }]} edges={["top"]}>
        <ActivityIndicator size="large" color="#453332" />
      </SafeAreaView>
    );
  }

  if (loadError && !fhData && !initialName) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: "center", alignItems: "center", padding: 24 }]} edges={["top"]}>
        <Text style={styles.emptyCatalogTitle}>{loadError}</Text>
        <Pressable style={[styles.bookingBtn, { marginTop: 20 }]} onPress={() => router.back()}>
          <Text style={[[styles.bookingBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const heroHeight = Math.min(Math.max(height * 0.46, 360), 440);

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        bounces={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 24 }}
      >
        {/* ─── Hero Image Section (Matches Cloth Details) ─── */}
        <View style={[styles.heroContainer, { height: heroHeight }]}>
          {coverImage ? (
            <CachedImage
              source={{ uri: coverImage }}
              style={styles.heroImage}
              contentFit="cover"
              contentPosition="top center"
            />
          ) : (
            <View style={[styles.heroImage, { backgroundColor: "#FFFFFF" }]} />
          )}

          {/* Floating Top Nav (Back Arrow < and More Options) */}
          <View style={[styles.floatingNav, { top: Math.max(insets.top, 14) + 6 }]}>
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={state => [(({ pressed }) => [styles.navCircleBtn, { opacity: pressed ? 0.75 : 1 }])(state), { width: 24, minWidth: 24, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -1.5, marginRight: 0, padding: 0 }]}
             hitSlop={10}>
              <BackArrowIcon size={24} color="#FFFDF9" />
            </Pressable>

            <Pressable
              onPress={handleMoreOptions}
              accessibilityRole="button"
              accessibilityLabel="Options"
              style={({ pressed }) => [styles.navCircleBtn, { opacity: pressed ? 0.75 : 1 }]}
            >
              <MoreVertical size={20} color="#FFFDF9" />
            </Pressable>
          </View>
        </View>

        {/* ─── Overlapping Content Sheet (Matches Cloth Details) ─── */}
        <View style={styles.sheetCard}>
          {/* Drag Handle */}
          <View style={styles.dragHandle} />

          {/* Fashion House Header */}
          <View style={styles.houseHeaderRow}>
            <Text style={styles.displayName}>{displayName}</Text>
            <View style={styles.heroRatingRow}>
              <View style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
                {renderStars(rating)}
              </View>
              <Text style={styles.heroRatingScore}>{rating > 0 ? rating.toFixed(1) : "Not rated yet"}</Text>
              <Text style={styles.heroRatingDot}>·</Text>
              <Text style={styles.heroOrdersCount}>
                {formatOrdersText(rawOrdersCount)} completed orders
              </Text>
            </View>
          </View>

          {/* Stats Row - Segments with distinct spacing & margins */}
          <View style={[styles.statsCard, isLandscape && { maxWidth: 760, alignSelf: "center", width: "100%" }]}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>Contact house</Text>
              <Text style={styles.statLabel}>TURNAROUND</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{minimumPrice ? `From ${formatCurrency(minimumPrice)}` : "On request"}</Text>
              <Text style={styles.statLabel}>PRICE RANGE</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue} numberOfLines={1}>{displayLocation}</Text>
              <Text style={styles.statLabel}>LOCATION</Text>
            </View>
          </View>

          {/* About Section */}
          <View style={[styles.section, isLandscape && { maxWidth: 760, alignSelf: "center", width: "100%" }]}>
            <Text style={styles.sectionTitle}>ABOUT</Text>
            <Text style={styles.aboutText}>{displayBio}</Text>
          </View>

          {/* Portfolio Section */}
          <View onLayout={event => { portfolioOffset.current = event.nativeEvent.layout.y; }} style={[styles.section, isLandscape && { maxWidth: 760, alignSelf: "center", width: "100%" }]}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>PORTFOLIO</Text>
            </View>

            {catalogItems.length > 0 ? (
              <View style={styles.portfolioGrid}>
                {catalogItems.map((item: any) => {
                  const formattedPrice =
                    typeof item.priceFrom === "number"
                      ? `From ${formatCurrency(item.priceFrom)}`
                      : item.priceFrom
                        ? `From ${item.priceFrom}`
                        : "Price on Request";

                  return (
                    <Pressable
                      key={item.id}
                      style={styles.portfolioItemCard}
                      onPress={() => {
                        router.push({
                          pathname: `/(customer)/catalog/${item.id}`,
                          params: {
                            initialName: item.name,
                            initialPrice: formattedPrice,
                            initialImage: item.imageUrl,
                            initialVendorName: displayName,
                            initialLocation: displayLocation,
                            initialFashionHouseId: targetId,
                          },
                        });
                      }}
                    >
                      <CachedImage source={{ uri: item.imageUrl }} style={styles.portfolioImage} />
                    </Pressable>
                  );
                })}
              </View>
            ) : fhData ? (
              <View style={styles.emptyCatalogCard}>
                <Store size={24} color="#453332" style={{ marginBottom: 6 }} />
                <Text style={styles.emptyCatalogTitle}>No catalog items listed yet</Text>
                <Text style={styles.emptyCatalogSubtext}>
                  You can still book a fitting appointment directly with {displayName}!
                </Text>
              </View>
            ) : (
              <View style={{ paddingVertical: 20, alignItems: "center" }}>
                <ActivityIndicator size="small" color="#453332" />
              </View>
            )}
          </View>

          {/* Reviews Section — hidden when there are no reviews */}
          {reviews.length > 0 && (
            <View style={[styles.section, isLandscape && { maxWidth: 760, alignSelf: "center", width: "100%" }]}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                <Text style={styles.sectionTitle}>Reviews</Text>
                <Pressable onPress={() => router.push(`/(customer)/reviews/${targetId}`)}>
                  <Text style={{ fontFamily: "InstrumentSans-Medium", fontSize: 12, color: "#453332", textDecorationLine: "underline" }}>
                    See all reviews
                  </Text>
                </Pressable>
              </View>

              {reviews.slice(0, 3).map((review: any, i: number) => (
                <View
                  key={i}
                  style={{
                    backgroundColor: "#FFFFFF",
                    borderRadius: 14,
                    padding: 14,
                    marginBottom: 10,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 8 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#404040", alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ fontFamily: "InstrumentSans-SemiBold", fontSize: 14, color: "#FFFFFF" }}>
                          {review.name.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                      <View>
                        <Text style={{ fontFamily: "InstrumentSans-SemiBold", fontSize: 14, color: "#000000" }}>
                          {review.name}
                        </Text>
                        <View style={{ flexDirection: "row", gap: 2, marginTop: 2 }}>
                          {renderStars(review.rating)}
                        </View>
                      </View>
                    </View>
                    {review.date ? (
                      <Text style={{ fontFamily: "InstrumentSans-Regular", fontSize: 11, color: "#000000" }}>
                        {review.date}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={{ fontFamily: "InstrumentSans-Regular", fontSize: 13, lineHeight: 19, color: "#000000" }}>
                    {review.text}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Action Button - Single Primary CTA */}
          <View style={{ marginTop: 28, width: "100%", alignItems: "center" }}>
            <Pressable
              style={({ pressed }) => [styles.bookingBtn, { opacity: pressed ? 0.9 : 1 }]}
              onPress={() => router.push({
                pathname: "/(customer)/chat/[fashionHouseId]",
                params: { fashionHouseId: targetId, fashionHouseName: displayName, startNew: String(Date.now()) },
              })}
            >
              <Text style={[[styles.bookingBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Book an appointment</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  heroContainer: {
    width: "100%",
    position: "relative",
    backgroundColor: "#404040",
  },
  heroImage: {
    width: "100%",
    height: "100%",
  },
  floatingNav: {
    position: "absolute",
    left: 20,
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 10,
  },
  navCircleBtn: {
    width: 40,
    height: 40,
    
    
    alignItems: "center",
    justifyContent: "center",
  },
  sheetCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -26,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  dragHandle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#DFDFDF",
    alignSelf: "center",
    marginBottom: 16,
  },
  houseHeaderRow: {
    marginBottom: 16,
  },
  displayName: {
    fontFamily: "Fraunces-SemiBold",
    fontSize: 26,
    color: "#453332",
    marginBottom: 6,
  },
  heroRatingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  heroRatingScore: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#453332",
  },
  heroRatingDot: {
    color: "#453332",
    fontSize: 13,
  },
  heroOrdersCount: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#453332",
  },
  statsCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingVertical: 18,
    marginTop: 14,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "rgba(69, 51, 50, 0.08)",
  },
  statItem: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  statValue: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#453332",
    marginBottom: 4,
    textAlign: "center",
  },
  statLabel: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 10,
    color: "#453332",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  statDivider: {
    width: 1,
    backgroundColor: "rgba(69, 51, 50, 0.12)",
    marginVertical: 4,
  },
  section: {
    paddingTop: 20,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  sectionTitle: {
    ...typeScale.sectionTitle,
    color: "#404040",
    letterSpacing: 1.2,
  },
  viewAllText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#000000",
  },
  aboutText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#000000",
    lineHeight: 22,
  },
  portfolioGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
  },
  portfolioItemCard: {
    width: "31%",
  },
  portfolioImage: {
    width: "100%",
    height: 103,
    borderRadius: 16,
    resizeMode: "cover",
  },
  catalogCard: {
    width: "48%",
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#453332",
  },
  catalogImage: {
    width: "100%",
    height: 120,
    borderRadius: 10,
    marginBottom: 8,
  },
  catalogTitle: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  catalogPrice: {
    fontFamily: "Fraunces-SemiBold",
    fontSize: 13,
    color: "#000000",
    marginTop: 2,
  },
  emptyCatalogCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#453332",
  },
  emptyCatalogTitle: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 15,
    color: "#000000",
    marginBottom: 4,
  },
  emptyCatalogSubtext: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#000000",
    textAlign: "center",
  },
  reviewsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  reviewItem: {
    paddingVertical: 14,
  },
  reviewDashedDivider: {
    display: "none",
    borderBottomWidth: 1,
    borderBottomColor: "#453332",
    borderStyle: "dashed",
    marginVertical: 2,
  },
  reviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  reviewName: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  reviewStars: {
    flexDirection: "row",
  },
  reviewText: {
    fontFamily: "Fraunces-Regular",
    fontSize: 13,
    color: "#000000",
    lineHeight: 20,
  },
  seeAllBtn: {
    marginTop: 8,
    paddingVertical: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 36,
    alignItems: "center",
  },
  seeAllText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 14,
    color: "#000000",
  },
  bookingBtn: {
    backgroundColor: "#F96951",
    width: "100%",
    maxWidth: 376,
    height: 63,
    borderRadius: 36,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
  },
  bookingBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#000000",
  },
});
