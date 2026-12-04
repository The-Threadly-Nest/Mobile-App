import { typeScale } from "@/shared/utils/typeScale";
import React from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Text } from "@/shared/components/Typography";
import { Sparkles, Info, CheckCircle2, ChevronRight, X } from "lucide-react-native";

interface FlowMessageCardProps {
  stepBadge?: string;
  title: string;
  message?: string;
  steps?: string[];
  icon?: "sparkles" | "info" | "check";
  primaryButtonLabel?: string;
  onPrimaryPress?: () => void;
  secondaryButtonLabel?: string;
  onSecondaryPress?: () => void;
  onDismiss?: () => void;
  onClose?: () => void;
}

export default function FlowMessageCard({
  stepBadge,
  title,
  message,
  steps,
  icon = "sparkles",
  primaryButtonLabel,
  onPrimaryPress,
  secondaryButtonLabel,
  onSecondaryPress,
  onDismiss,
  onClose,
}: FlowMessageCardProps) {
  const IconComponent = icon === "sparkles" ? Sparkles : icon === "check" ? CheckCircle2 : Info;
  const dismissHandler = onDismiss || onClose;

  return (
    <View style={styles.cardContainer}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <View style={styles.iconCircle}>
            <IconComponent size={13} color="#F9E8D3" />
          </View>
          {stepBadge && <Text style={styles.badgeText}>{stepBadge}</Text>}
          <Text style={styles.titleText}>{title}</Text>
        </View>

        {dismissHandler && (
          <Pressable onPress={dismissHandler} style={styles.dismissBtn} hitSlop={8}>
            <X size={14} color="#453332" />
          </Pressable>
        )}
      </View>

      {/* Message Body */}
      {message ? <Text style={styles.messageText}>{message}</Text> : null}

      {/* Vertical Steps List (1, 2, 3) */}
      {steps && steps.length > 0 && (
        <View style={styles.stepsContainer}>
          {steps.map((step, idx) => (
            <View key={idx} style={styles.stepItemRow}>
              <View style={styles.stepNumberBadge}>
                <Text style={styles.stepNumberText}>{idx + 1}</Text>
              </View>
              <Text style={styles.stepItemText}>{step}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Action Buttons Row */}
      {(primaryButtonLabel || secondaryButtonLabel) && (
        <View style={styles.buttonRow}>
          {secondaryButtonLabel && (
            <Pressable onPress={onSecondaryPress} style={styles.secondaryBtn}>
              <Text style={styles.secondaryBtnText}>{secondaryButtonLabel}</Text>
            </Pressable>
          )}

          {primaryButtonLabel && (
            <Pressable onPress={onPrimaryPress} style={styles.primaryBtn}>
              <Text style={[[styles.primaryBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>{primaryButtonLabel}</Text>
              <ChevronRight size={13} color="#FFFDF9" />
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: "#FFFFFF",
    borderColor: "#453332",
    borderWidth: 1.5,
    borderRadius: 20,
    borderTopLeftRadius: 6, // Chat-bubble shape
    padding: 16,
    marginVertical: 4,
    shadowColor: "#453332",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  iconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 10,
    color: "#FFFFFF",
    backgroundColor: "#453332",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: "hidden",
  },
  titleText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 16,
    lineHeight: 22,
    flexBasis: "100%",
    color: "#453332",
    flex: 1,
  },
  dismissBtn: {
    padding: 4,
  },
  messageText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    lineHeight: 18,
    color: "#000000",
    marginBottom: 8,
  },
  stepsContainer: {
    gap: 8,
    marginVertical: 4,
  },
  stepItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  stepNumberBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#453332",
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumberText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 11,
    color: "#FFFFFF",
  },
  stepItemText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 13,
    color: "#000000",
    flex: 1,
  },
  buttonRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  secondaryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  secondaryBtnText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 12,
    color: "#000000",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F96951",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 36,
    gap: 4,
  },
  primaryBtnText: {
    ...typeScale.button,
    color: "#FFFFFF",
  },
});
