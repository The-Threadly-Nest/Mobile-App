import React, { useState, useRef, useEffect, useCallback } from "react";
import { Modal, View, Pressable, Animated, StyleSheet, useWindowDimensions, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "@/shared/components/Typography";
import { ShoppingBag } from "lucide-react-native";
import { alertEmitter, AlertPayload } from "@/shared/utils/alertEmitter";

/**
 * AppAlert — Global branded alert modal.
 *
 * Mount exactly ONCE near the root of the app (e.g. in the root _layout.tsx).
 * It listens to alertEmitter so any screen or utility can trigger it.
 *
 * Supports:
 *   - Simple dismissal:  emit({ title, message })
 *   - Confirm/Cancel:    emit({ title, message, confirmLabel, cancelLabel, onConfirm, onCancel })
 */
export default function AppAlert() {
  const [visible, setVisible] = useState(false);
  const [input, setInput] = useState("");
  const [payload, setPayload] = useState<AlertPayload>({ title: "", message: "" });
  const anim = useRef(new Animated.Value(0)).current;

  const open = useCallback((p: AlertPayload) => {
    setPayload(p);
    setInput("");
    setVisible(true);
    anim.setValue(0);
    Animated.spring(anim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 62,
      friction: 10,
    }).start();
  }, [anim]);

  const closingRef = useRef(false);

  const close = useCallback((cb?: () => void | Promise<void>) => {
    if (closingRef.current) return;
    closingRef.current = true;
    Animated.timing(anim, { toValue: 0, duration: 170, useNativeDriver: true }).start(() => {
      setVisible(false);
      closingRef.current = false;
      if (cb) {
        Promise.resolve().then(cb).catch((error) => {
          console.error("Alert action failed", error);
        });
      }
    });
  }, [anim]);

  useEffect(() => {
    const unsub = alertEmitter.subscribe(open);
    return unsub;
  }, [open]);

  const isConfirm = !!(payload.onConfirm || payload.onInputConfirm || payload.confirmLabel);
  const isCartAlert = payload.variant === "cart";
  const { width, fontScale } = useWindowDimensions();
  const stackActions = isConfirm && ((payload.confirmLabel || "OK").length > 12 || width < 360 || fontScale > 1.2);

  return (
    <Modal transparent animationType="none" visible={visible} onRequestClose={() => close(payload.onCancel)}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.overlay}>
        <Pressable
          accessibilityLabel="Close dialog"
          style={StyleSheet.absoluteFill}
          onPress={() => close(payload.onCancel)}
        />
        <Animated.View
          style={[
            styles.card,
            {
              opacity: anim,
              transform: [
                { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
              ],
            },
          ]}
        >
          {/* Oxblood accent bar */}
          <View style={styles.accent} />

          <View style={[styles.body, isCartAlert && styles.cartBody]}>
            {isCartAlert && (
              <View style={styles.cartHeading}>
                <View style={styles.cartIconCircle}>
                  <ShoppingBag size={28} color="#453332" strokeWidth={1.8} />
                </View>
                <Text style={styles.cartEyebrow}>CART UPDATED</Text>
              </View>
            )}

            <Text style={[styles.title, isCartAlert && styles.centeredText]}>{payload.title}</Text>
            <Text style={[styles.message, isCartAlert && styles.centeredText]}>{payload.message}</Text>
            {payload.inputLabel && <TextInput accessibilityLabel={payload.inputLabel} placeholder={payload.inputLabel} value={input} onChangeText={setInput} maxLength={500} multiline style={{ minHeight: 80, maxHeight: 140, borderWidth: 1, borderColor: "#453332", borderRadius: 14, padding: 12, marginBottom: 16, color: "#000000", backgroundColor: "#FFFFFF", textAlignVertical: "top" }} />}

            <View style={[styles.actions, isConfirm && styles.actionsRow, stackActions && styles.actionsStack]}>
              {isConfirm && (
                <Pressable
                  style={({ pressed }) => [
                    styles.cancelBtn,
                    styles.btnEqual,
                    stackActions && styles.btnStack,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                  onPress={() => close(payload.onCancel)}
                >
                  <Text style={styles.cancelText}>{payload.cancelLabel ?? "Cancel"}</Text>
                </Pressable>
              )}
              <Pressable
                style={({ pressed }) => [
                  styles.confirmBtn,
                  isConfirm && styles.btnEqual,
                  stackActions && styles.btnStack,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
                disabled={Boolean(payload.inputLabel) && input.trim().length < 3}
                onPress={() => close(payload.onInputConfirm ? () => payload.onInputConfirm!(input.trim()) : payload.onConfirm)}
              >
                <Text style={[styles.confirmText, { color: "#000000" }]}>{payload.confirmLabel ?? "OK"}</Text>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(43, 43, 43, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    overflow: "hidden",
    shadowColor: "#453332",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 12,
  },
  accent: {
    height: 6,
    backgroundColor: "#453332",
  },
  body: {
    padding: 24,
  },
  cartBody: {
    paddingTop: 22,
  },
  cartHeading: {
    alignItems: "center",
    marginBottom: 14,
  },
  cartIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#453332",
    marginBottom: 10,
  },
  cartEyebrow: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 11,
    letterSpacing: 1.5,
    color: "#453332",
  },
  title: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 20,
    color: "#453332",
    marginBottom: 8,
  },
  message: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#453332",
    lineHeight: 21,
    marginBottom: 24,
  },
  centeredText: {
    textAlign: "center",
  },
  actions: {
    alignItems: "flex-end",
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    width: "100%",
  },
  btnEqual: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 36,
    borderWidth: 1.5,
    borderColor: "rgba(69, 51, 50, 0.3)",
  },
  cancelText: {
    textAlign: "center",
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  confirmBtn: {
    backgroundColor: "#F96951",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 36,
  },
  confirmText: {
    textAlign: "center",
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#FFFFFF",
    letterSpacing: 0.5,
  },
  actionsStack: { flexDirection: "column-reverse", alignItems: "stretch" },
  btnStack: { flex: 0, width: "100%", minHeight: 48 },
});
