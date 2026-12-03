import React from "react";
import { Pressable, ActivityIndicator, PressableProps } from "react-native";
import { Text } from "@/shared/components/Typography";

type Variant = "primary" | "secondary" | "accent" | "soft";

const styles: Record<Variant, { container: string; text: string }> = {
  primary: { container: "bg-tomato", text: "text-white" },
  soft: { container: "bg-[#FEE9E5]", text: "text-mocha" },
  secondary: { container: "bg-mocha", text: "text-white" },
  accent: { container: "bg-white border border-mocha", text: "text-mocha" },
};

/**
 * Functional button labels use Instrument Sans Semibold.
 */
export function Button({
  label,
  variant = "primary",
  loading = false,
  disabled,
  ...rest
}: PressableProps & { label: string; variant?: Variant; loading?: boolean }) {
  const s = styles[variant];
  return (
    <Pressable
      disabled={disabled || loading}
      className={`${disabled ? "bg-grey300" : s.container} rounded-[36px] py-4 px-6 items-center justify-center w-full`}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={disabled ? "#404040" : variant === "secondary" || variant === "primary" ? "#FFFFFF" : "#453332"} />
      ) : (
        <Text className={`${disabled ? "text-charcoal" : s.text} font-body-semibold text-base`} style={{ color: disabled ? "#404040" : variant === "secondary" || variant === "primary" ? "#FFFFFF" : "#453332" }}>{label}</Text>
      )}
    </Pressable>
  );
}
