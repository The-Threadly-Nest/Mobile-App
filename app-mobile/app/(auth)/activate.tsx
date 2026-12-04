import { typeScale } from "@/shared/utils/typeScale";
import React, { useState, useRef } from "react";
import { View, Pressable, StyleSheet, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { Text, TextInput } from "@/shared/components/Typography";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Eye, EyeOff } from "lucide-react-native";
import Svg, { Rect, Path } from "react-native-svg";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { useAuthStore } from "@/stores/useAuthStore";
import { apiFetch } from "@/shared/utils/apiClient";
import { useGoogleAuth } from "@/shared/hooks/useGoogleAuth";

export default function ActivateAccountScreen() {
  const google = useGoogleAuth("customer", "login");
  const params = useLocalSearchParams<{ token?: string | string[]; email?: string | string[] }>();
  const routeToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const routeEmail = Array.isArray(params.email) ? params.email[0] : params.email;
  const initialCode = (routeToken ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 4);
  const [inputEmail] = useState((routeEmail ?? "").trim().toLowerCase());
  const [code, setCode] = useState<string[]>([0, 1, 2, 3].map((index) => initialCode[index] ?? ""));
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const setSession = useAuthStore((s) => s.setSession);

  const inputRefs = [
    useRef<TextInput>(null),
    useRef<TextInput>(null),
    useRef<TextInput>(null),
    useRef<TextInput>(null),
  ];

  const handleCodeChange = (text: string, index: number) => {
    setError("");
    const newCode = [...code];
    const normalized = text.replace(/[^a-z0-9]/gi, "").toUpperCase();

    if (normalized.length > 1) {
      const pasted = normalized.slice(0, 4).split("");
      pasted.forEach((char, i) => {
        if (i < 4) newCode[i] = char;
      });
      setCode(newCode);
      if (pasted.length === 4) {
        inputRefs[3].current?.blur();
      }
      return;
    }

    newCode[index] = normalized;
    setCode(newCode);

    if (normalized && index < 3) {
      inputRefs[index + 1].current?.focus();
    }
  };

  const handleKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === "Backspace" && !code[index] && index > 0) {
      inputRefs[index - 1].current?.focus();
    }
  };

  const handleActivate = async () => {
    setError("");
    const fullCode = code.join("");
    if (fullCode.length < 4) {
      setError("Please enter the 4-digit verification code.");
      return;
    }
    if (!inputEmail) {
      setError("This activation link is missing the email address. Ask your Admin to resend the invitation.");
      return;
    }
    if (password && (password.length < 8 || !/\d/.test(password) || !/[A-Z]/.test(password))) {
      setError("Password must be at least 8 characters with an uppercase letter and a number.");
      return;
    }

    setLoading(true);
    try {
      const body = await apiFetch<any>("/api/auth/activate-account", {
        method: "POST",
        body: JSON.stringify({ email: inputEmail, token: fullCode, ...(password ? { password } : {}) }),
      });

      setSession({ userId: body.user.id, token: body.token, email: body.user.email, role: body.user.role, isVerified: true });
      setIsVerified(true);
    } catch (e: any) {
      setError(e?.message || "Could not activate account. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleContinueExperience = () => {
    router.replace("/(auth)/loading");
  };

  // If verified, show "You're verified!" screen
  if (isVerified) {
    return (
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.verifiedContent}>
          {/* Centered Checkbox Icon */}
          <View style={styles.verifiedIconContainer}>
            <Svg width={100} height={100} viewBox="0 0 100 100" fill="none">
              <Path
                d="M50 8.33337C27.0417 8.33337 8.33337 27.0417 8.33337 50C8.33337 72.9584 27.0417 91.6667 50 91.6667C72.9584 91.6667 91.6667 72.9584 91.6667 50C91.6667 27.0417 72.9584 8.33337 50 8.33337ZM69.9167 40.4167L46.2917 64.0417C45.7084 64.625 44.9167 64.9584 44.0834 64.9584C43.25 64.9584 42.4584 64.625 41.875 64.0417L30.0834 52.25C28.875 51.0417 28.875 49.0417 30.0834 47.8334C31.2917 46.625 33.2917 46.625 34.5 47.8334L44.0834 57.4167L65.5 36C66.7084 34.7917 68.7084 34.7917 69.9167 36C71.125 37.2084 71.125 39.1667 69.9167 40.4167Z"
                fill="#453332"
              />
            </Svg>
          </View>

          {/* Title and Subtitle */}
          <Text style={styles.verifiedTitle}>You’re verified!</Text>
          <Text style={styles.verifiedSubtitle}>
            Your email is confirmed. Your account is ready to go.
          </Text>

          {/* Bottom Button */}
          <View style={styles.bottomContainer}>
            <Pressable
              style={styles.continueBtn}
              onPress={handleContinueExperience}
            >
              <Text style={[[styles.continueBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>Continue your experience</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Back Button */}
          <Pressable style={[styles.backBtn, { width: 24, minWidth: 24, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -1.5, marginRight: 0, padding: 0 }]} onPress={() => router.back()} hitSlop={10}>
            <BackArrowIcon size={24} color="#453332" />
          </Pressable>

          {/* Top Phone Icon */}
          <View style={styles.iconContainer}>
            <Svg width={56} height={56} viewBox="0 0 56 56" fill="none">
              <Rect width={56} height={56} rx={28} fill="#2B2B2B" />
              <Path
                d="M42.955 37.495C42.955 38.035 42.835 38.59 42.58 39.13C42.325 39.67 41.995 40.18 41.56 40.66C40.825 41.47 40.015 42.055 39.1 42.43C38.2 42.805 37.225 43 36.175 43C34.645 43 33.01 42.64 31.285 41.905C29.56 41.17 27.835 40.18 26.125 38.935C24.4 37.675 22.765 36.28 21.205 34.735C19.66 33.175 18.265 31.54 17.02 29.83C15.79 28.12 14.8 26.41 14.08 24.715C13.36 23.005 13 21.37 13 19.81C13 18.79 13.18 17.815 13.54 16.915C13.9 16 14.47 15.16 15.265 14.41C16.225 13.465 17.275 13 18.385 13C18.805 13 19.225 13.09 19.6 13.27C19.99 13.45 20.335 13.72 20.605 14.11L24.085 19.015C24.355 19.39 24.55 19.735 24.685 20.065C24.82 20.38 24.895 20.695 24.895 20.98C24.895 21.34 24.79 21.7 24.58 22.045C24.385 22.39 24.1 22.75 23.74 23.11L22.6 24.295C22.435 24.46 22.36 24.655 22.36 24.895C22.36 25.015 22.375 25.12 22.405 25.24C22.45 25.36 22.495 25.45 22.525 25.54C22.795 26.035 23.26 26.68 23.92 27.46C24.595 28.24 25.315 29.035 26.095 29.83C26.905 30.625 27.685 31.36 28.48 32.035C29.26 32.695 29.905 33.145 30.415 33.415C30.49 33.445 30.58 33.49 30.685 33.535C30.805 33.58 30.925 33.595 31.06 33.595C31.315 33.595 31.51 33.505 31.675 33.34L32.815 32.215C33.19 31.84 33.55 31.555 33.895 31.375C34.24 31.165 34.585 31.06 34.96 31.06C35.245 31.06 35.545 31.12 35.875 31.255C36.205 31.39 36.55 31.585 36.925 31.84L41.89 35.365C42.28 35.635 42.55 35.95 42.715 36.325C42.865 36.7 42.955 37.075 42.955 37.495Z"
                stroke="#2B2B2B"
                strokeWidth={1.5}
                strokeMiterlimit={10}
              />
            </Svg>
          </View>

          {/* Title and Subtitle */}
          <Text style={styles.title}>Verify your email</Text>
          <Text style={styles.subtitle}>
            We sent a 4-digit code to{" "}
            <Text style={styles.emailHighlight}>{inputEmail}</Text>
          </Text>

          {/* 4 OTP Input Boxes */}
          <View style={styles.otpRow}>
            {code.map((digit, idx) => {
              const isFilled = digit !== "";
              return (
                <TextInput
                  key={idx}
                  ref={inputRefs[idx]}
                  style={[
                    styles.otpBox,
                    isFilled ? styles.otpBoxFilled : styles.otpBoxEmpty,
                  ]}
                  value={digit}
                  onChangeText={(text) => handleCodeChange(text, idx)}
                  onKeyPress={(e) => handleKeyPress(e, idx)}
                  keyboardType="default"
                  autoCapitalize="characters"
                  maxLength={1}
                  selectTextOnFocus
                />
              );
            })}
          </View>

          <View style={styles.passwordContainer}>
            <TextInput
              style={styles.passwordInput}
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                if (error) setError("");
              }}
              placeholder="Create password"
              placeholderTextColor="#453332"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable onPress={() => setShowPassword((visible) => !visible)} style={styles.passwordToggle}>
              {showPassword ? <EyeOff size={20} color="#453332" /> : <Eye size={20} color="#453332" />}
            </Pressable>
          </View>
          <Text style={styles.passwordHint}>Set a password with 8+ characters, an uppercase letter and a number. Leave blank to keep the password your admin provided.</Text>
          <Pressable onPress={() => void google.promptAsync()} disabled={google.loading} style={styles.submitBtn}><Text style={[[styles.submitBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>{google.loading ? "Connecting…" : "Activate with Google"}</Text></Pressable>
          <Text style={styles.passwordHint}>Use the exact email address that received the invitation.</Text>
          {google.error ? <Text style={styles.errorText}>{google.error}</Text> : null}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Text style={styles.resendHelp}>Didn't get a code? Ask your Admin to resend the staff invitation.</Text>

          {/* Change Email Address */}
          <Pressable style={styles.changeEmailBtn} onPress={() => router.back()}>
            <Text style={styles.changeEmailText}>Change email address</Text>
          </Pressable>

          {/* Submit Action */}
          <View style={styles.submitContainer}>
            <Pressable
              style={[
                styles.submitBtn,
                (code.join("").length < 4 || loading) && styles.submitBtnDisabled,
              ]}
              onPress={handleActivate}
              disabled={code.join("").length < 4 || loading}
            >
              <Text style={[[styles.submitBtnText, { color: "#000000" }], { color: "#FFFFFF" }]}>{loading ? "Activating..." : "Activate Account"}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
  },
  backBtn: {
    width: 44,
    height: 44,


    alignItems: "center",
    justifyContent: "center",





    marginBottom: 24,


  marginRight: 0, },
  iconContainer: {
    marginBottom: 20,
  },
  title: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 28,
    color: "#453332",
    marginBottom: 8,
  },
  subtitle: {
    ...typeScale.caption,
    color: "#404040",
    marginBottom: 32,
  },
  emailHighlight: {
    fontFamily: "InstrumentSans-SemiBold",
    color: "#404040",
  },
  otpRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 24,
  },
  otpBox: {
    width: 64,
    height: 64,
    borderRadius: 8,
    textAlign: "center",
    fontFamily: "InstrumentSans-Regular",
    fontSize: 26,
    color: "#000000",
  },
  otpBoxEmpty: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#453332",
  },
  otpBoxFilled: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#453332",
  },
  passwordContainer: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#453332",
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    marginBottom: 8,
  },
  passwordInput: {
    flex: 1,
    height: "100%",
    paddingHorizontal: 16,
    fontFamily: "InstrumentSans-Regular",
    fontSize: 15,
    color: "#000000",
  },
  passwordToggle: { padding: 16 },
  passwordHint: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 12,
    color: "#000000",
    marginBottom: 20,
  },
  errorText: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    color: "#F96951",
    textAlign: "center",
    marginBottom: 16,
  },
  resendRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  resendLabel: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#000000",
  },
  resendAction: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 14,
    color: "#000000",
  },
  resendDisabled: {
    color: "#453332",
  },
  resendTimer: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#000000",
  },
  resendHelp: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 13,
    lineHeight: 19,
    color: "#000000",
    textAlign: "center",
    marginBottom: 20,
  },
  changeEmailBtn: {
    alignItems: "center",
    paddingVertical: 8,
    marginBottom: 28,
  },
  changeEmailText: {
    fontFamily: "InstrumentSans-Medium",
    fontSize: 14,
    color: "#000000",
    textDecorationLine: "underline",
  },
  submitContainer: {
    marginTop: 12,
  },
  submitBtn: {
    backgroundColor: "#F96951",
    borderRadius: 36,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  submitBtnDisabled: {
    opacity: 0.5,
  },
  submitBtnText: {
    fontFamily: "InstrumentSans-SemiBold",
    fontSize: 16,
    color: "#000000",
  },

  /* Verified Screen Styles */
  verifiedContent: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  verifiedIconContainer: {
    marginBottom: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  verifiedTitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 28,
    color: "#453332",
    textAlign: "center",
    marginBottom: 12,
  },
  verifiedSubtitle: {
    fontFamily: "InstrumentSans-Regular",
    fontSize: 14,
    color: "#404040",
    textAlign: "center",
    maxWidth: 280,
    lineHeight: 20,
  },
  bottomContainer: {
    position: "absolute",
    bottom: 40,
    left: 24,
    right: 24,
  },
  continueBtn: {
    backgroundColor: "#F96951",
    borderRadius: 36,
    paddingVertical: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  continueBtnText: {
    ...typeScale.button,
    color: "#000000",
  },
});
