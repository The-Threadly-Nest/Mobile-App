import { typeScale } from "@/shared/utils/typeScale";
import React, { useEffect, useState, useCallback } from "react";
import { View, ScrollView, Pressable, Image, StyleSheet, useWindowDimensions, ActivityIndicator } from "react-native";
import { Text } from "@/shared/components/Typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import {
  Star,
  Eye,
  Heart,
  ShoppingCart,
  ChevronRight,
} from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import CachedImage from "@/shared/components/CachedImage";
import { apiFetch, getCachedResponse } from "@/shared/utils/apiClient";
import { formatCurrency } from "@/shared/utils/formatters";
import { loadCatalogFavorites, saveCatalogFavorite } from "@/shared/utils/catalogFavorites";
import { useCartStore } from "@/stores/useCartStore";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { type CatalogProduct, readyItemError } from "@/shared/utils/catalogCommerce";
import { createIdempotencyKey } from "@/shared/utils/idempotency";
import { showRecentOrderWarning } from "@/shared/utils/recentOrderWarning";

export default function CatalogItemDetailScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const { showAlert, showConfirm } = useAppAlert();
  const [hasSavedMeasurements, setHasSavedMeasurements] = useState(false);
  const [placingSavedOrder, setPlacingSavedOrder] = useState(false);
  const [purchaseRowWidth, setPurchaseRowWidth] = useState(0);
  const [buyNowPreparing, setBuyNowPreparing] = useState(false);
  const [buyNowError, setBuyNowError] = useState("");
  const buyNowLock = React.useRef(false);
  const buyNowRequest = React.useRef<{ signature: string; key: string } | null>(null);
  const buyNowMounted = React.useRef(true);
  useEffect(() => { buyNowMounted.current = true; return () => { buyNowMounted.current = false; }; }, []);
  const savedOrderKey = React.useRef("");
  const addItemToCart = useCartStore((s) => s.addItem);

  const {
    id,
    initialName,
    initialPrice,
    initialImage,
    initialVendorName,
    initialLocation,
    initialFashionHouseId,
    categoryTag,
  } = useLocalSearchParams<{
    id: string;
    initialName?: string;
    initialPrice?: string;
    initialImage?: string;
    initialVendorName?: string;
    initialLocation?: string;
    initialFashionHouseId?: string;
    badge?: string;
    categoryTag?: string;
  }>();

  const [garmentData, setGarmentData] = useState<CatalogProduct | null>(() => id ? getCachedResponse<CatalogProduct>("/api/catalog/item/" + encodeURIComponent(id)) || null : null);
  const [loading, setLoading] = useState(() => !id || !getCachedResponse("/api/catalog/item/" + encodeURIComponent(id)));
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [savingFav, setSavingFav] = useState(false);
  const favoriteLock = React.useRef(false);
  const [selectedVariant, setSelectedVariant] = useState("");
  const [selectedColor, setSelectedColor] = useState("");

  useEffect(() => {
    let active = true;
    const cached = id ? getCachedResponse<CatalogProduct>("/api/catalog/item/" + encodeURIComponent(id)) : undefined;
    setLoading(!cached); setError(""); setGarmentData(cached || null);
    setSelectedVariant(cached?.sizes[0] || "");
    setSelectedColor(cached?.colors[0] || "");
    if (!id) { setError("This item couldn't be opened."); setLoading(false); return; }
    apiFetch<CatalogProduct>("/api/catalog/item/" + encodeURIComponent(id), { silent: true })
      .then(data => { if (active) { setGarmentData(data); setSelectedVariant(data.sizes[0] || ""); setSelectedColor(data.colors[0] || ""); } })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : "We couldn't load this item."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, reload]);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (id) loadCatalogFavorites().then(profile => { if (active) setIsFavorite(profile.savedCatalogIds.includes(id)); }).catch(() => { });
    return () => { active = false; };
  }, [id]));

  const toggleFav = async () => {
    if (!id || favoriteLock.current) return;
    const wasSaved = isFavorite;
    favoriteLock.current = true; setSavingFav(true);
    setIsFavorite(!wasSaved);
    try { const profile = await saveCatalogFavorite(id, !wasSaved); setIsFavorite(profile.savedCatalogIds.includes(id)); }
    catch (error) { setIsFavorite(wasSaved); showAlert("Couldn't update saved item", error instanceof Error ? error.message : "Please try again."); }
    finally { favoriteLock.current = false; setSavingFav(false); }
  };
  const garmentName = garmentData?.name || initialName || "";
  const parsedNumericPrice = garmentData?.priceFrom ?? null;
  const garmentPriceFormatted = parsedNumericPrice ? formatCurrency(parsedNumericPrice) : "Price on request";
  const imageUrl = garmentData?.imageUrl || initialImage || "";
  const categoryName = garmentData?.category || "";
  const fashionHouseId = garmentData?.fashionHouseId || "";
  const vendorName = garmentData?.fashionHouse?.shopName || "";
  const isCustomFit = garmentData?.fulfillmentType !== "ready_to_wear";

  useFocusEffect(useCallback(() => {
    let active = true;
    setHasSavedMeasurements(false);
    savedOrderKey.current = "";
    if (fashionHouseId && isCustomFit) {
      apiFetch<Array<{ customer: { fashionHouse: { id: string } } }>>("/api/measurements/my-measurements", { silent: true })
        .then(rows => { if (active) setHasSavedMeasurements(rows.some(row => row.customer?.fashionHouse?.id === fashionHouseId)); })
        .catch(() => { /* Keep appointment booking available if measurement lookup fails. */ });
    }
    return () => { active = false; };
  }, [fashionHouseId, isCustomFit]));

  const handleUseSavedMeasurements = () => {
    if (!garmentData || placingSavedOrder) return;
    showConfirm("Use saved measurements?", `Use your measurements saved with ${vendorName} for ${garmentName}? If your fit has changed, book a new measurement instead. The admin will confirm details and the final price in chat.`, {
      confirmLabel: "Place order",
      onConfirm: async () => {
        setPlacingSavedOrder(true);
        if (!savedOrderKey.current) savedOrderKey.current = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        try {
          await apiFetch("/api/orders/existing-measurements", { method: "POST", headers: { "Idempotency-Key": savedOrderKey.current }, body: JSON.stringify({ catalogItemId: garmentData.id }), silent: true });
          router.push({ pathname: "/(customer)/direct-chat/[fashionHouseId]", params: { fashionHouseId, fashionHouseName: vendorName } });
          showAlert("Order placed", "Your order request is saved. Chat with the admin to confirm the details.");
        } catch (error) { showAlert("Couldn't place order", error instanceof Error ? error.message : "Please try again."); }
        finally { setPlacingSavedOrder(false); }
      },
    });
  };

  const handleBookMeasurement = () => {
    const targetHouseId = garmentData?.fashionHouseId || garmentData?.fashionHouse?.id;
    if (!garmentData || !targetHouseId) return;
    router.push({
      pathname: "/(customer)/chat/[fashionHouseId]",
      params: {
        fashionHouseId: targetHouseId,
        fashionHouseName: vendorName,
        garmentName: garmentData.name,
        catalogItemId: garmentData.id,
        garmentPrice: garmentPriceFormatted,
        startNew: String(Date.now()),
      },
    });
  };
  const handleAddToCart = () => {
    if (!garmentData) return;
    const problem = readyItemError(garmentData, selectedVariant, selectedColor);
    if (problem) { showAlert("Check your selection", problem); return; }
    const existing = useCartStore.getState().items.find(item => item.id === garmentData.id && item.selectedSize === selectedVariant && item.selectedColor === selectedColor);
    if (existing && existing.quantity >= 20) { showAlert("Quantity limit", "You can order up to 20 of this size and colour at once."); return; }
    addItemToCart({ id: garmentData.id, name: garmentData.name, price: garmentData.priceFrom!, image: garmentData.imageUrl, vendorName, fashionHouseId, selectedSize: selectedVariant, selectedColor });
    showAlert("Added to cart", garmentData.name + " has been added to your cart.");
  };

  const handleBuyNow = async (repeatOfOrderId?: string) => {
    if (!buyNowMounted.current || !garmentData || buyNowLock.current) return;
    const problem = readyItemError(garmentData, selectedVariant, selectedColor);
    if (problem) { showAlert("Check your selection", problem); return; }
    const body = { fashionHouseId, repeatOfOrderId, items: [{ catalogItemId: garmentData.id, quantity: 1, selectedSize: selectedVariant, selectedColor }] };
    const signature = JSON.stringify(body);
    if (buyNowRequest.current?.signature !== signature) buyNowRequest.current = { signature, key: createIdempotencyKey("buy-now") };
    const request = buyNowRequest.current;
    setBuyNowError("");
    buyNowLock.current = true; setBuyNowPreparing(true);
    try {
      const order = await apiFetch<{ id: string }>("/api/orders/catalog-checkout", { method: "POST", headers: { "Idempotency-Key": request.key }, body: signature, silent: true });
      if (buyNowRequest.current === request) buyNowRequest.current = null;
      if (buyNowMounted.current) router.push({ pathname: "/(customer)/payment/[orderId]", params: { orderId: order.id } });
      // Buy now purchases this selection only; do not add, clear or checkout
      // anything already in the customer's cart.
    } catch (error) {
      if (buyNowMounted.current && showRecentOrderWarning(error, priorOrderId => { void handleBuyNow(priorOrderId); })) return;
      if (buyNowMounted.current) setBuyNowError(error instanceof Error ? error.message : "Couldn't prepare checkout. Check your orders before trying again.");
      // Retain the same order key for retries after an uncertain response.
    } finally {
      buyNowLock.current = false;
      if (buyNowMounted.current) setBuyNowPreparing(false);
    }
  };

  // Never render a fabricated product page (price-on-request/custom-fit) while
  // fetching the real item, or briefly show the previous item after an ID change.
  if (!garmentData || garmentData.id !== id) {
    return <View style={[styles.container, { paddingTop: insets.top }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={() => router.back()} style={{ width: 44, height: 44, marginLeft: 16, alignItems: "center", justifyContent: "center" }}><BackArrowIcon size={24} color="#453332" /></Pressable>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 }}>
        {error ? <>
          <Text style={{ fontFamily: "InstrumentSans-Regular", fontSize: 16, color: "#404040", textAlign: "center" }}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => setReload(value => value + 1)} style={{ paddingHorizontal: 24, paddingVertical: 14, borderRadius: 36, backgroundColor: "#F96951" }}><Text style={[{ fontFamily: "InstrumentSans-SemiBold", color: "#000000" }, { color: "#FFFFFF" }]}>Try again</Text></Pressable>
        </> : <ActivityIndicator accessibilityLabel="Loading dress details" color="#453332" />}
      </View>
    </View>;
  }

  const heroHeight = Math.min(Math.max(height * 0.48, 380), 460);

  const variants = (garmentData?.sizes || []).map(label => ({ label, disabled: false }));
  const colors = (garmentData?.colors || []).map(name => ({ name }));

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 24 + insets.bottom },
          isLandscape && { maxWidth: 840, alignSelf: "center", width: "100%" },
        ]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* ─── Hero Image Section (Figma 95:7441) ─── */}
        <View style={[styles.heroContainer, { height: heroHeight }]}>
          <CachedImage
            source={typeof imageUrl === "string" ? { uri: imageUrl } : imageUrl}
            style={styles.heroImage}
            contentFit="cover"
            contentPosition="top center"
          />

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

          </View>


        </View>

        {/* ─── Cloth Details Bottom Sheet (Figma 95:7449) ─── */}
        <View style={styles.sheetCard}>
          {loading && <ActivityIndicator color="#453332" />}
          {error ? <Pressable onPress={() => setReload(value => value + 1)}><Text style={{ color: "#F96951", paddingVertical: 16 }}>{error} Tap to retry.</Text></Pressable> : null}
          {/* Drag Handle */}
          <View style={styles.dragHandle} />

          {/* Title Row + Favorite Heart */}
          <View style={styles.headerRow}>
            <View style={styles.titleCol}>
              <Text style={styles.garmentTitle}>{garmentName}</Text>
              <Text style={styles.categorySubtitle}>{categoryName}</Text>
            </View>

            <Pressable
              onPress={toggleFav}
              disabled={savingFav}
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? "Remove from saved" : "Save item"}
              accessibilityState={{ selected: isFavorite, busy: savingFav, disabled: savingFav }}
              style={({ pressed }) => [styles.favoriteCard, { opacity: pressed ? 0.8 : 1 }]}
            >
              <Heart
                size={22}
                color={isFavorite ? "#F96951" : "#2B2B2B"}
                fill={isFavorite ? "#F96951" : "none"}
              />
            </Pressable>
          </View>

          <View style={styles.priceRatingRow}><Text style={styles.mainPrice}>{garmentPriceFormatted}</Text></View>
          {!isCustomFit && (
            <Text style={{ fontFamily: "InstrumentSans-Medium", color: "#000000", marginTop: 4, marginBottom: 8 }}>
              Ready for pickup
            </Text>
          )}
          {vendorName ? (
            <Pressable
              onPress={() => router.push({ pathname: "/(customer)/fashion-house/[fashionHouseId]", params: { fashionHouseId } })}
              style={({ pressed }) => [styles.vendorCard, { opacity: pressed ? 0.8 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={`Visit ${vendorName}`}
            >
              <View style={styles.vendorAvatar}>
                {garmentData?.fashionHouse?.brandLogoUrl ? (
                  <Image source={{ uri: garmentData.fashionHouse.brandLogoUrl }} style={styles.vendorAvatarImg} resizeMode="cover" />
                ) : (
                  <Text style={styles.vendorAvatarLetter}>{vendorName.charAt(0).toUpperCase()}</Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.vendorNameText}>{vendorName}</Text>
                <Text style={styles.vendorSubtitle}>Fashion House</Text>
              </View>
              <ChevronRight size={18} color="#453332" />
            </Pressable>
          ) : null}

          {/* Description */}
          <Text style={styles.descriptionText}>
            {garmentData?.description || ""}
          </Text>



          {/* Size Variant Selector (Small circular buttons) */}
          {!isCustomFit && <View style={[styles.sectionBlock, colors.length === 0 && { marginBottom: 0 }]}>
            <Text style={styles.sectionTitle}>Size</Text>
            <View style={styles.variantRow}>
              {variants.map((v) => {
                const isSelected = selectedVariant === v.label;
                return (
                  <Pressable
                    key={v.label}
                    disabled={v.disabled}
                    onPress={() => setSelectedVariant(v.label)}
                    style={[
                      styles.roundPill,
                      isSelected && styles.roundPillActive,
                      v.disabled && styles.roundPillDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.roundPillText,
                        isSelected && styles.roundPillTextActive,
                        v.disabled && styles.roundPillTextDisabled,
                      ]}
                    >
                      {v.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>}

          {/* Color Selector */}
          {!isCustomFit && colors.length > 0 && <View style={[styles.sectionBlock, { marginBottom: 0 }]}>
            <Text style={styles.sectionTitle}>Color</Text>
            <View style={styles.colorRow}>
              {colors.map((c) => {
                const isSelected = selectedColor === c.name;
                return (
                  <Pressable
                    key={c.name}
                    onPress={() => setSelectedColor(c.name)}
                    style={[
                      styles.colorPill,
                      isSelected && styles.colorPillActive,
                    ]}
                    accessibilityLabel={c.name}
                  >
                    <Text
                      style={[
                        styles.roundPillText,
                        isSelected && styles.roundPillTextActive,
                      ]}
                    >
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>}

          {/* Purchase actions follow size and colour choices. */}
          <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            {isCustomFit ? <View style={styles.customFitActions}>
              {hasSavedMeasurements ? <Pressable disabled={placingSavedOrder} style={styles.addToCartBtn} onPress={handleUseSavedMeasurements}><Text style={[[styles.addToCartText, { color: "#000000" }], { color: "#FFFFFF" }]}>{placingSavedOrder ? "Placing order…" : "Order with saved measurements"}</Text></Pressable> : null}
              <Pressable disabled={!garmentData || loading || Boolean(error) || placingSavedOrder} style={styles.addToCartBtn} onPress={handleBookMeasurement}><Text style={[[styles.addToCartText, { color: "#000000" }], { color: "#FFFFFF" }]}>{hasSavedMeasurements ? "Book new measurement" : "Book measurement"}</Text></Pressable>
            </View>
              : <View onLayout={event => setPurchaseRowWidth(event.nativeEvent.layout.width)} style={{ flexDirection: "row", gap: 10, width: "100%" }}>
                <Pressable accessibilityRole="button" disabled={!garmentData || loading || Boolean(error)} style={({ pressed }) => [styles.purchaseButton, { width: purchaseRowWidth > 10 ? (purchaseRowWidth - 10) / 2 : "48%", backgroundColor: "#FFFFFF", opacity: pressed ? 0.7 : 1 }]} onPress={() => handleAddToCart()}><Text style={styles.purchaseButtonText}>Add to cart</Text></Pressable>
                <Pressable accessibilityRole="button" disabled={!garmentData || loading || Boolean(error) || buyNowPreparing} style={({ pressed }) => [styles.purchaseButton, { width: purchaseRowWidth > 10 ? (purchaseRowWidth - 10) / 2 : "48%", backgroundColor: "#F96951", opacity: pressed ? 0.7 : 1 }]} onPress={() => void handleBuyNow()}><Text style={[styles.purchaseButtonText, { color: "#FFFFFF" }]}>{buyNowPreparing ? "Preparing…" : "Buy now"}</Text></Pressable>
              </View>}
          </View>
        </View>
      </ScrollView>
      {buyNowError ? <Text accessibilityLiveRegion="polite" style={{ color: "#404040", paddingHorizontal: 20, paddingVertical: 12 }}>{buyNowError}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  scrollContent: {
    paddingBottom: 24,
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
  paginationRow: {
    position: "absolute",
    bottom: 38,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  paginationDash: {
    width: 14,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255, 255, 255, 0.5)",
  },
  paginationDashActive: {
    width: 26,
    backgroundColor: "#F96951",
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
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  titleCol: {
    flex: 1,
    paddingRight: 14,
  },
  garmentTitle: {
    fontFamily: "InstrumentSans-Bold",
    fontSize: 22,
    color: "#453332",
    letterSpacing: -0.3,
  },
  categorySubtitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#404040",
    marginTop: 2,
  },
  favoriteCard: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
    borderWidth: 1,
    borderColor: "#453332",
  },
  priceRatingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  priceLeftGroup: {
    flexDirection: "row",
    alignItems: "center",
  },
  mainPrice: {
    fontFamily: "Fraunces-SemiBold",
    fontSize: 20,
    color: "#404040",
  },
  originalPrice: {
    fontFamily: "Fraunces-SemiBold",
    fontSize: 13,
    color: "#453332",
    textDecorationLine: "line-through",
    marginLeft: 8,
  },
  discountBadge: {
    backgroundColor: "#453332",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    marginLeft: 8,
  },
  discountBadgeText: {
    fontFamily: "InstrumentSans-Bold",
    fontSize: 11,
    color: "#FFFFFF",
  },
  ratingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  ratingScore: {
    fontFamily: "InstrumentSans-Bold",
    fontSize: 15,
    color: "#000000",
  },
  descriptionText: {
    ...typeScale.body,
    color: "#000000",
    marginBottom: 16,
  },
  socialStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
    marginBottom: 16,
  },
  statItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#000000",
  },
  divider: {
    display: "none",
    height: 1,
    backgroundColor: "#FFFFFF",
    marginBottom: 18,
  },
  sectionBlock: {
    marginBottom: 20,
  },
  sectionTitle: {
    ...typeScale.sectionTitle,
    color: "#000000",
    marginBottom: 10,
  },
  variantRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  roundPill: {
    width: 38,
    height: 38,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: "#453332",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  roundPillActive: {
    backgroundColor: "#FFFFFF",
    borderColor: "#F96951",
  },
  roundPillDisabled: {
    backgroundColor: "#FFFFFF",
    borderColor: "transparent",
  },
  roundPillText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 13,
    color: "#000000",
  },
  roundPillTextActive: {
    fontFamily: "InstrumentSans-Bold",
    color: "#000000",
  },
  roundPillTextDisabled: {
    color: "#000000",
  },
  colorRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    alignItems: "center",
  },
  colorPill: {
    height: 38,
    minWidth: 44,
    borderRadius: 36,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#453332",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  colorPillActive: {
    backgroundColor: "#FFFFFF",
    borderColor: "#F96951",
  },
  vendorCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    marginVertical: 12,
  },
  vendorAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  vendorAvatarImg: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  vendorAvatarLetter: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#FFFFFF",
  },
  vendorNameText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  vendorSubtitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 11,
    color: "#404040",
    marginTop: 1,
  },
  bottomBar: {
    backgroundColor: "#FFFFFF",
    marginTop: 12,
    paddingTop: 0,
    alignItems: "stretch",
  },
  customFitActions: {
    width: "100%",
    alignSelf: "stretch",
    gap: 10,
  },
  addToCartBtn: {
    backgroundColor: "#F96951",
    minHeight: 54,
    borderRadius: 36,
    width: "100%",
    alignSelf: "stretch",
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  purchaseButton: {
    flexGrow: 0,
    flexShrink: 0,
    height: 54,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderWidth: 1.5,
    borderColor: "#F96951",
    elevation: 0,
    shadowOpacity: 0,
  },
  purchaseButtonText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#000000",
    textAlign: "center",
  },
  addToCartText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    lineHeight: 22,
    color: "#000000",
    textAlign: "center",
    flexShrink: 1,
  },
});
