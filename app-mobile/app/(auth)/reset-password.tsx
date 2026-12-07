import React, { useState } from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "@/shared/components/Typography";
import { router, useLocalSearchParams } from "expo-router";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { KeyboardAwareScrollView } from "@/shared/components/KeyboardAwareScrollView";
import { Button } from "@/shared/components/Button";
import { Input } from "@/shared/components/Input";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { colors, textStyles } from "@/shared/utils/designTokens";
import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";

export default function ResetPasswordScreen() {
  const { token, email, firstTimeStaff } = useLocalSearchParams<{ token: string; email: string; firstTimeStaff?: string }>();
  const sessionToken = useAuthStore((s) => s.token);
  const setSessionToken = useAuthStore((s) => s.setToken);
  const requiresPasswordChange = useAuthStore((s) => s.requiresPasswordChange);
  const setSession = useAuthStore((s) => s.setSession);
  const setOnboardingCompleted = useAuthStore((s) => s.setOnboardingCompleted);
  const [inputEmail, setInputEmail] = useState(email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [inputToken, setInputToken] = useState(token || "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const passwordValid = newPassword.length >= 8 && /[A-Z]/.test(newPassword) && /[0-9]/.test(newPassword);
  const matches = newPassword === confirmPassword && confirmPassword.length > 0;
  const isFirstTimeStaff = firstTimeStaff === "true" || requiresPasswordChange;
  const formComplete = inputEmail.trim().length > 0 && (isFirstTimeStaff ? currentPassword.length > 0 : inputToken.trim().length === 4) && passwordValid && matches;

  const handleReset = async () => {
    setError("");
    setLoading(true);
    try {
      if (isFirstTimeStaff) {
        if (!sessionToken) throw new Error("Please log in before changing your password.");
        const body = await apiFetch<any>("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            currentPassword,
            newPassword,
          }),
        });
        if (!body.token) throw new Error("Please log in again to continue.");
        setSession({ token: body.token, requiresPasswordChange: false, isVerified: true });
        setOnboardingCompleted(true);
        router.replace("/(auth)/loading");
        return;
      }

      if (!isFirstTimeStaff) {
        await apiFetch("/api/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({ email: inputEmail.trim(), token: inputToken.trim(), newPassword }),
        });
      }
      setSuccess(true);
    } catch (e: any) {
      if (e.message?.includes("Network request failed") || e.name === "TypeError") {
        setError("Unable to connect to server. Please check your internet connection.");
      } else {
        setError(e.message ?? "Could not reset password.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    if (isFirstTimeStaff) {
      useAuthStore.getState().logout();
      router.replace("/(auth)/login");
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(auth)/forgot-password");
    }
  };

  if (success) {
    return (
      <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <View style={styles.success}>
        <Text accessibilityRole="header" style={[styles.title, styles.centered]}>Password updated</Text>
        <Text style={[styles.description, styles.centered]}>You can now log in with your new password.</Text>
        <Button label="Go to Login" onPress={() => router.replace("/(auth)/login")} />
      </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
      <View style={[navigationHeaderLayout, styles.header]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={handleBack} style={navigationBackLayout(24)} hitSlop={10}>
          <BackArrowIcon size={24} color={colors.secondary} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.title, navigationTitleLayout]}>{isFirstTimeStaff ? "Set your password" : "Set a new password"}</Text>
      </View>
      <Text style={styles.description}>
        {isFirstTimeStaff
          ? "Enter your current temporary password and choose a new password."
          : "Enter your email, the 4-digit PIN sent to you, and your new password."}
      </Text>

      <Input
        variant="outlined"
        placeholder="Email address"
        keyboardType="email-address"
        autoCapitalize="none"
        value={inputEmail}
        onChangeText={setInputEmail}
        editable={!email}
      />

      {isFirstTimeStaff ? (
        <Input
          variant="outlined"
          placeholder="Temporary password"
          secureTextEntry
          value={currentPassword}
          onChangeText={setCurrentPassword}
        />
      ) : (
        <Input
          variant="outlined"
          placeholder="4-DIGIT PIN"
          autoCapitalize="characters"
          maxLength={4}
          value={inputToken}
          onChangeText={(val) => setInputToken(val.trim().toUpperCase())}
        />
      )}

      <Input variant="outlined" placeholder="New password" secureTextEntry value={newPassword} onChangeText={setNewPassword} />
      <Input variant="outlined" placeholder="Confirm new password" secureTextEntry value={confirmPassword} onChangeText={setConfirmPassword} />
      <Text style={styles.hint}>At least 8 characters, one uppercase letter, one number</Text>

      {error ? <Text accessibilityRole="alert" style={styles.hint}>{error}</Text> : null}

      <Button
        label={isFirstTimeStaff ? "Save Password & Continue" : "Reset Password"}
        onPress={handleReset}
        loading={loading}
        disabled={!formComplete}
      />
    </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: SCREEN_TOP_SPACING, paddingBottom: 32 },
  header: { marginBottom: 24 },
  title: { ...textStyles.titleSemibold, color: colors.secondary, flexShrink: 1 },
  description: { ...textStyles.bodyL, color: colors.additionalText, marginBottom: 24 },
  hint: { ...textStyles.bodyM, color: colors.additionalText, marginBottom: 16 },
  success: { flex: 1, justifyContent: "center", padding: 24, gap: 16 },
  centered: { textAlign: "center" },
});
