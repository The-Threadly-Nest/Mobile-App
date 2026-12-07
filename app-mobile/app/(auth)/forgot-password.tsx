import React, { useState } from "react";
import { View, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Text } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { KeyboardAwareScrollView } from "@/shared/components/KeyboardAwareScrollView";
import { Button } from "@/shared/components/Button";
import { Input } from "@/shared/components/Input";
import { apiFetch } from "@/shared/utils/apiClient";
import { colors, textStyles } from "@/shared/utils/designTokens";
import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";

export default function ForgotPasswordScreen() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setError("");
    try {
      await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      // Navigate to reset password screen where the user enters the PIN & new password
      router.push({
        pathname: "/(auth)/reset-password",
        params: { email: email.trim() },
      });
    } catch (e: any) {
      setError("Unable to connect to server. Please check your internet connection.");
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(auth)/login");
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          isLandscape && { maxWidth: 620, alignSelf: "center", width: "100%" },
        ]}
      >
        <View style={[navigationHeaderLayout, styles.header]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={handleBack} style={navigationBackLayout(24)} hitSlop={10}>
            <BackArrowIcon size={24} color={colors.secondary} />
          </Pressable>
          <Text accessibilityRole="header" style={[styles.title, navigationTitleLayout]}>Reset password</Text>
        </View>
        <Text style={styles.description}>Enter your email and we'll send you a 4-digit reset PIN.</Text>

        <Input variant="outlined" label="Email address" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}

        <View>
          <Button label="Send Reset PIN" onPress={handleSubmit} loading={loading} disabled={!email} />
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: SCREEN_TOP_SPACING, paddingBottom: 32 },
  header: { marginBottom: 24 },
  title: { ...textStyles.titleSemibold, color: colors.secondary, flex: 1 },
  description: { ...textStyles.bodyL, color: colors.additionalText, marginBottom: 24 },
  error: { ...textStyles.bodyM, color: colors.additionalText, marginBottom: 16 },
});
