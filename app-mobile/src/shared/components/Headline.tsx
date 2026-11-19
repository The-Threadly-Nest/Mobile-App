import React from "react";
import { TextProps } from "react-native";
import { Text } from "@/shared/components/Typography";

/**
 * Editorial headings use Fraunces; supporting copy uses Instrument Sans.
 */
export function Headline({ children, className = "", ...rest }: TextProps & { className?: string }) {
  return (
    <Text className={`font-display text-mocha ${className}`} {...rest}>
      {children}
    </Text>
  );
}

export function Subtext({ children, className = "", ...rest }: TextProps & { className?: string }) {
  return (
    <Text className={`font-body text-charcoal ${className}`} {...rest}>
      {children}
    </Text>
  );
}
