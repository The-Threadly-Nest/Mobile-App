import { typeScale } from "@/shared/utils/typeScale";
import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react-native";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import CachedImage from "@/shared/components/CachedImage";
import { CartItem, useCartStore } from "@/stores/useCartStore";
import { formatCurrency } from "@/shared/utils/formatters";
import { apiFetch } from "@/shared/utils/apiClient";
import { createIdempotencyKey } from "@/shared/utils/idempotency";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";
import { useAppAlert } from "@/shared/hooks/useAppAlert";
import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import OrderPaymentPanel from "@/shared/components/OrderPaymentPanel";

interface CartGroup {
  fashionHouseId: string;
  vendorName: string;
  items: CartItem[];
  subtotal: number;
}

export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const items = useCartStore((state) => state.items);
  const removeItem = useCartStore((state) => state.removeItem);
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const clearFashionHouse = useCartStore((state) => state.clearFashionHouse);
  const clearCart = useCartStore((state) => state.clearCart);
  const { showConfirm, showAlert } = useAppAlert();
  const [successOrder, setSuccessOrder] = useState<{ id: string; vendorName: string; total: number } | null>(null);
  const [placingOrderFor, setPlacingOrderFor] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [paymentBusy, setPaymentBusy] = useState(false);
  const checkoutKeysRef = useRef<Record<string, { key: string; signature: string }>>({});
  const checkoutBusy = useRef(false);

  const groups = useMemo<CartGroup[]>(() => {
    const grouped = new Map<string, CartGroup>();
    items.forEach((item) => {
      const key = item.fashionHouseId || `unknown:${item.vendorName}`;
      const current = grouped.get(key) || {
        fashionHouseId: item.fashionHouseId,
        vendorName: item.vendorName || "Fashion House",
        items: [],
        subtotal: 0,
      };
      current.items.push(item);
      current.subtotal += item.price * item.quantity;
      grouped.set(key, current);
    });
    return Array.from(grouped.values());
  }, [items]);

  const totalPrice = items.reduce((total, item) => total + item.price * item.quantity, 0);

  const placeOrder = async (group: CartGroup) => {
    if (!group.fashionHouseId) {
      showAlert("Fashion House unavailable", "Remove this item and add it again from the marketplace.");
      return;
    }
    if (checkoutBusy.current) return;
    checkoutBusy.current = true;
    setCheckoutError("");
    const signature = JSON.stringify(group.items.map(item => ({ id: item.id, quantity: item.quantity, size: item.selectedSize, color: item.selectedColor })));
    if (checkoutKeysRef.current[group.fashionHouseId]?.signature !== signature) checkoutKeysRef.current[group.fashionHouseId] = { key: createIdempotencyKey("catalog-checkout"), signature };
    const checkoutKey = checkoutKeysRef.current[group.fashionHouseId].key;
    setPlacingOrderFor(group.fashionHouseId);
    try {
      const order = await apiFetch<{ id: string }>("/api/orders/catalog-checkout", {
        method: "POST",
        silent: true,
        headers: { "Idempotency-Key": checkoutKey },
        body: JSON.stringify({
          fashionHouseId: group.fashionHouseId,
          items: group.items.map((item) => ({
            catalogItemId: item.id,
            quantity: item.quantity,
            selectedSize: item.selectedSize,
            selectedColor: item.selectedColor,
          })),
        }),
      });
      delete checkoutKeysRef.current[group.fashionHouseId];
      clearFashionHouse(group.fashionHouseId);
      setSuccessOrder({
        id: order.id,
        vendorName: group.vendorName,
        total: group.subtotal,
      });
    } catch (error) {
      // Keep errors in the same popup, and retain the original order key.
      setCheckoutError(error instanceof Error ? error.message : "We couldn't prepare checkout. Please check your orders before trying again.");
    } finally {
      checkoutBusy.current = false;
      setPlacingOrderFor(null);
    }
  };

  const confirmClear = () => {
    showConfirm("Clear cart?", "This removes every item currently in your cart.", {
      confirmLabel: "Clear",
      cancelLabel: "Cancel",
      onConfirm: clearCart,
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={[styles.header, navigationHeaderLayout]}>
        <TouchableOpacity style={navigationBackLayout(20)} onPress={() => router.back()} activeOpacity={0.75} hitSlop={10}>
          <BackArrowIcon size={24} color="#453332" />
        </TouchableOpacity>
        <View style={styles.headerTitleGroup}>
          <Text style={[styles.headerTitle, navigationTitleLayout]}>My Cart</Text>
        </View>
        {items.length > 0 ? (
          <TouchableOpacity disabled={placingOrderFor !== null} onPress={confirmClear} style={styles.clearButton} activeOpacity={0.7}>
            <Text style={styles.clearText}>Clear</Text>
          </TouchableOpacity>
        ) : <View style={styles.headerButton} />}
      </View>

      {groups.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}><ShoppingBag size={30} color="#453332" /></View>
          <Text style={styles.emptyTitle}>Your cart is empty</Text>
          <Text style={styles.emptyBody}>Choose ready-for-pickup clothes from the marketplace.</Text>
          <TouchableOpacity style={styles.browseButton} onPress={() => router.replace("/(customer)/(tabs)/browse")} activeOpacity={0.85}>
            <Text style={[styles.browseButtonText, { color: "#000000" }]}>Browse styles</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) + 24 }]}>
          {groups.map((group) => (
            <View key={group.fashionHouseId || group.vendorName} style={styles.groupSection}>
              <View style={styles.groupHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.groupLabel}>FASHION HOUSE</Text>
                  <Text style={styles.groupName}>{group.vendorName}</Text>
                </View>
                <Text style={styles.groupSubtotal}>{formatCurrency(group.subtotal)}</Text>
              </View>

              {group.items.map((item) => (
                <View key={`${item.id}:${item.selectedSize}:${item.selectedColor}`} style={styles.itemRow}>
                  <View style={styles.itemImage}>
                    {item.image ? <CachedImage source={{ uri: item.image }} style={styles.itemImageContent} contentFit="cover" /> : null}
                  </View>
                  <View style={styles.itemDetails}>
                    <Text style={styles.itemName} numberOfLines={2}>{item.name}</Text>
                    <Text style={styles.itemOptions}>{[item.selectedSize, item.selectedColor].filter(Boolean).join(" · ")}</Text>
                    <Text style={styles.itemPrice}>{formatCurrency(item.price * item.quantity)}</Text>
                    <View style={styles.itemActions}>
                      <View style={styles.quantityControl}>
                        <TouchableOpacity disabled={placingOrderFor !== null} style={styles.quantityButton} onPress={() => updateQuantity(item.id, item.selectedSize, item.selectedColor, item.quantity - 1)}>
                          <Minus size={15} color="#453332" />
                        </TouchableOpacity>
                        <Text style={styles.quantityText}>{item.quantity}</Text>
                        <TouchableOpacity disabled={placingOrderFor !== null || item.quantity >= 20} style={styles.quantityButton} onPress={() => updateQuantity(item.id, item.selectedSize, item.selectedColor, item.quantity + 1)}>
                          <Plus size={15} color="#453332" />
                        </TouchableOpacity>
                      </View>
                      <TouchableOpacity disabled={placingOrderFor !== null} accessibilityLabel={`Remove ${item.name}`} onPress={() => removeItem(item.id, item.selectedSize, item.selectedColor)} style={styles.removeButton}>
                        <Trash2 size={17} color="#F96951" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))}

              <TouchableOpacity
                style={[styles.continueButton, placingOrderFor === group.fashionHouseId && styles.continueButtonDisabled]}
                onPress={() => void placeOrder(group)}
                activeOpacity={0.85}
                disabled={placingOrderFor !== null}
              >
                <Text style={[styles.continueButtonText, { color: "#000000" }]}>
                  {placingOrderFor === group.fashionHouseId ? "Preparing checkout…" : "Continue to payment"}
                </Text>
              </TouchableOpacity>
            </View>
          ))}

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Cart total</Text>
            <Text style={styles.totalPrice}>{formatCurrency(totalPrice)}</Text>
          </View>
          {groups.length > 1 ? <Text style={styles.multiHouseNote}>Each fashion house is ordered separately. Place one group at a time.</Text> : null}
        </ScrollView>
      )}

      {/* One popup changes from preparation to payment to verified result. */}
      <Modal
        visible={placingOrderFor !== null || successOrder !== null || Boolean(checkoutError)}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!placingOrderFor && !paymentBusy) { setSuccessOrder(null); setCheckoutError(""); } }}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: "85%", maxWidth: 400, alignItems: "stretch", paddingHorizontal: 20, paddingVertical: 20 }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Checkout</Text>
              {placingOrderFor ? <View style={{ padding: 24, gap: 16, alignItems: "center" }}>
                <ActivityIndicator color="#453332" />
                <Text style={styles.modalSubtitle}>Preparing your order…</Text>
              </View> : successOrder ? <OrderPaymentPanel key={successOrder.id} orderId={successOrder.id} showUnavailable embedded onBusyChange={setPaymentBusy} /> : <Text style={styles.modalSubtitle}>{checkoutError}</Text>}
            </ScrollView>
            <TouchableOpacity
              style={styles.modalSecondaryBtn}
              disabled={placingOrderFor !== null || paymentBusy}
              activeOpacity={0.7}
              onPress={() => {
                const orderId = successOrder?.id;
                setSuccessOrder(null);
                setCheckoutError("");
                if (orderId) router.push({ pathname: "/(customer)/orders/[orderId]", params: { orderId } });
              }}
            >
              <Text style={styles.modalSecondaryBtnText}>{successOrder ? "View order" : "Back to cart"}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    paddingHorizontal: 20,
    paddingTop: SCREEN_TOP_SPACING,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
  gap: 8, },
  headerButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" , marginRight: 0, },
  headerTitleGroup: { flex: 1, alignItems: "flex-start" },
  headerTitle: { ...typeScale.pageTitle, color: "#453332" },
  clearButton: { width: 44, height: 44, alignItems: "flex-end", justifyContent: "center" },
  clearText: { fontFamily: "InstrumentSans-SemiBold", fontSize: 13, color: "#F96951" },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  groupSection: { marginBottom: 28 },
  groupHeader: { flexDirection: "row", alignItems: "center", paddingBottom: 10, borderBottomWidth: 0, borderBottomColor: "#453332" },
  groupLabel: { fontFamily: "InstrumentSans-SemiBold", fontSize: 9, letterSpacing: 1, color: "#000000" },
  groupName: { fontFamily: "InstrumentSans-Regular", fontSize: 20, color: "#000000", marginTop: 2 },
  groupSubtotal: { fontFamily: "InstrumentSans-SemiBold", fontSize: 15, color: "#000000" },
  itemRow: { flexDirection: "row", paddingVertical: 14, borderBottomWidth: 0, borderBottomColor: "#453332" },
  itemImage: { width: 86, height: 102, borderRadius: 14, backgroundColor: "#FFFFFF" },
  itemImageContent: { width: "100%", height: "100%", borderRadius: 14 },
  itemDetails: { flex: 1, marginLeft: 12 },
  itemName: { fontFamily: "InstrumentSans-SemiBold", fontSize: 14, lineHeight: 18, color: "#000000" },
  itemOptions: { fontFamily: "InstrumentSans-Regular", fontSize: 11, color: "#000000", marginTop: 4 },
  itemPrice: { fontFamily: "Fraunces-SemiBold", fontSize: 13, color: "#000000", marginTop: 5 },
  itemActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  quantityControl: { flexDirection: "row", alignItems: "center", borderRadius: 14, backgroundColor: "#FFFFFF", padding: 3 },
  quantityButton: { width: 28, height: 28, borderRadius: 36, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  quantityText: { width: 28, textAlign: "center", fontFamily: "InstrumentSans-SemiBold", fontSize: 13, color: "#000000" },
  removeButton: { width: 34, height: 34, borderRadius: 36, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  continueButton: { minHeight: 50, borderRadius: 36, backgroundColor: "#F96951", alignItems: "center", justifyContent: "center", paddingHorizontal: 18, marginTop: 14 },
  continueButtonDisabled: { opacity: 0.6 },
  continueButtonText: { fontFamily: "InstrumentSans-SemiBold", fontSize: 13, color: "#000000", textAlign: "center" },
  totalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 12, paddingBottom: 4 },
  totalLabel: { fontFamily: "InstrumentSans-SemiBold", fontSize: 16, color: "#000000" },
  totalPrice: { fontFamily: "Fraunces-SemiBold", fontSize: 24, color: "#000000" },
  multiHouseNote: { fontFamily: "InstrumentSans-Regular", fontSize: 12, lineHeight: 18, color: "#000000", textAlign: "center", paddingHorizontal: 20 },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 36 },
  emptyIcon: { width: 68, height: 68, borderRadius: 34, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginBottom: 18 },
  emptyTitle: { fontFamily: "InstrumentSans-Regular", fontSize: 22, color: "#453332" },
  emptyBody: { fontFamily: "InstrumentSans-Regular", fontSize: 14, lineHeight: 21, color: "#000000", textAlign: "center", marginTop: 8, marginBottom: 24 },
  browseButton: { height: 52, borderRadius: 36, backgroundColor: "#F96951", alignItems: "center", justifyContent: "center", paddingHorizontal: 30 },
  browseButtonText: { fontFamily: "InstrumentSans-SemiBold", fontSize: 14, color: "#000000" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(43, 43, 43, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: "center",
    shadowColor: "#404040",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  modalIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  modalTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 24,
    color: "#453332",
    textAlign: "center",
    marginBottom: 8,
  },
  modalSubtitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    lineHeight: 20,
    color: "#404040",
    textAlign: "center",
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  modalPrimaryBtn: {
    width: "100%",
    height: 50,
    borderRadius: 36,
    backgroundColor: "#F96951",
    alignItems: "center",
    justifyContent: "center",
  },
  modalPrimaryBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  modalSecondaryBtn: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  modalSecondaryBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 13,
    color: "#000000",
  },
});
