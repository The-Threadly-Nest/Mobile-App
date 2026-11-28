import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, AppState, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, TextInput, TurboModuleRegistry, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Check, ShieldCheck } from "lucide-react-native";
import type { WebViewProps } from "react-native-webview";
import { Text } from "@/shared/components/Typography";
import { Button } from "@/shared/components/Button";
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { apiFetch } from "@/shared/utils/apiClient";
import { API_BASE_URL } from "@/api/config";
import { useAuthStore } from "@/stores/useAuthStore";
import { colors, textStyles } from "@/shared/utils/designTokens";
import { navigationBackLayout, navigationHeaderLayout, navigationTitleLayout } from "@/shared/utils/navigationHeader";
import { SCREEN_TOP_SPACING } from "@/shared/utils/screenSpacing";

const VerificationWebView: React.ComponentType<WebViewProps> | null = Platform.OS !== "web" && TurboModuleRegistry.get("RNCWebViewModule")
  ? require("react-native-webview").WebView : null;
type VerificationStatus = { enabled: boolean; sandbox?: boolean; state: string; verified: boolean; reason?: string; canStart?: boolean; requiresSelfie?: boolean };

export default function IdentityVerificationScreen() {
  const token = useAuthStore(state => state.token);
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [url, setUrl] = useState<string | null>(null);
  const [firstName, setFirstName] = useState(""), [lastName, setLastName] = useState(""), [dob, setDob] = useState("");
  const [consent, setConsent] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const active = useRef(false), submitting = useRef(false), request = useRef<AbortController | null>(null);
  const sameSession = () => active.current && useAuthStore.getState().token === token;
  const refresh = useCallback(async () => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    try {
      const next = await apiFetch<VerificationStatus>("/api/verification/dojah/status", { silent: true, cache: "no-store", signal: controller.signal });
      if (!controller.signal.aborted && active.current && useAuthStore.getState().token === token) {
        setStatus(next); setError("");
        if (["verified", "failed"].includes(next.state)) setUrl(null);
      }
    } catch {
      if (!controller.signal.aborted && active.current) setError("Couldn't check verification. Please check your connection and try again.");
    } finally { if (!controller.signal.aborted && active.current) setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => {
    active.current = true; setLoading(true); void refresh();
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, 15000);
    const listener = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    return () => { active.current = false; request.current?.abort(); clearInterval(timer); listener.remove(); };
  }, [refresh]));
  const start = async () => {
    if (submitting.current || !consent || !status?.enabled) return;
    if (!VerificationWebView) { setError("Install the latest Owuja APK to verify your identity inside the app."); return; }
    submitting.current = true; setBusy(true); setError("");
    try {
      if (Platform.OS === "android") {
        const permissions = [PermissionsAndroid.PERMISSIONS.CAMERA, ...(status.requiresSelfie ? [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] : [])];
        const granted = await PermissionsAndroid.requestMultiple(permissions);
        if (permissions.some(permission => granted[permission] !== PermissionsAndroid.RESULTS.GRANTED)) throw new Error("Allow camera access to complete verification. Microphone access is needed for video checks.");
      }
      if (!sameSession()) return;
      const session = await apiFetch<{ url: string }>("/api/verification/dojah/session", { method: "POST", silent: true,
        body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim(), dob: dob.trim(), consent: true }) });
      const parsed = new URL(session.url);
      if (parsed.protocol !== "https:" || parsed.hostname !== "identity.dojah.io") throw new Error("The verification link could not be validated.");
      if (sameSession()) { setUrl(session.url); void refresh(); }
    } catch (cause) { if (sameSession()) setError(cause instanceof Error ? cause.message : "Couldn't start verification."); }
    finally { submitting.current = false; if (sameSession()) setBusy(false); }
  };
  const close = () => { setUrl(null); void refresh(); };
  const navigate = (address: string, topFrame = true) => {
    try {
      const next = new URL(address), origin = new URL(API_BASE_URL);
      if (topFrame && next.origin === origin.origin && next.pathname === "/api/verification/dojah/return") { close(); return false; }
      return next.protocol === "https:" && (next.hostname === "dojah.io" || next.hostname.endsWith(".dojah.io"));
    } catch { return false; }
  };
  const done = status?.state === "verified";
  const title = done ? status.sandbox ? "Test verification passed" : "Identity verified" : status?.state === "review" ? "Under review" : status?.state === "failed" ? "Action required" : "Verify your identity";
  return <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
    <View style={[styles.header, navigationHeaderLayout]}>
      <Pressable accessibilityRole="button" accessibilityLabel={url ? "Close verification" : "Back"} style={navigationBackLayout(20)} onPress={() => url ? close() : router.back()}><BackArrowIcon color={colors.secondary} /></Pressable>
      <Text style={[styles.headerTitle, navigationTitleLayout]}>Identity verification</Text>
    </View>
    {url && VerificationWebView ? <>
      <Text style={[styles.body, { paddingHorizontal: 22, paddingBottom: 12 }]}>Secure verification by Dojah</Text>
      {error ? <Text style={[styles.body, { paddingHorizontal: 22 }]} accessibilityLiveRegion="polite">{error}</Text> : null}
      <VerificationWebView source={{ uri: url }} originWhitelist={["*"]} onShouldStartLoadWithRequest={event => navigate(event.url, event.isTopFrame !== false)}
        onNavigationStateChange={event => { try { const target = new URL(event.url); if (target.origin === new URL(API_BASE_URL).origin && target.pathname === "/api/verification/dojah/return") close(); } catch {} }}
        javaScriptEnabled domStorageEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt" javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows
        onOpenWindow={() => setError("A separate browser window was blocked. Please close verification and contact support if this step cannot continue.")}
        sharedCookiesEnabled={false} cacheEnabled={false} mixedContentMode="never" allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
        startInLoadingState renderLoading={() => <ActivityIndicator color={colors.secondary} />} onError={() => setError("Verification couldn't load. Check your connection, then close and try again.")} style={{ flex: 1, backgroundColor: colors.background }} />
    </> : <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {loading && !status ? <ActivityIndicator color={colors.secondary} /> : null}
      <View style={styles.summary}>
        <View style={styles.icon}>{done ? <Check size={32} color={colors.background} /> : <ShieldCheck size={32} color={colors.background} />}</View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{status?.reason || (done ? "Your identity check is complete." : "Confirm the identity of the fashion house owner using a NIN or BVN check.")}</Text>
        {status?.sandbox ? <Text style={styles.test}>Sandbox · test results do not approve a live seller</Text> : null}
      </View>
      {error ? <Text style={styles.body} accessibilityLiveRegion="polite">{error}</Text> : null}
      {status && !status.enabled ? <Text style={styles.body}>Identity verification is not available yet. Please contact Owuja support.</Text> : null}
      {status?.enabled && !done && (status.state !== "review" || status.canStart) ? <View style={styles.form}>
        <Text style={styles.label}>Owner's legal first name</Text>
        <TextInput accessibilityLabel="Owner's legal first name" value={firstName} onChangeText={setFirstName} style={styles.input} autoCapitalize="words" maxLength={80} />
        <Text style={styles.label}>Owner's legal last name</Text>
        <TextInput accessibilityLabel="Owner's legal last name" value={lastName} onChangeText={setLastName} style={styles.input} autoCapitalize="words" maxLength={80} />
        <Text style={styles.label}>Date of birth</Text>
        <TextInput accessibilityLabel="Date of birth as YYYY-MM-DD" value={dob} onChangeText={setDob} style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor={colors.additionalText} maxLength={10} autoCapitalize="none" />
        <Text style={styles.body}>Use the same name and date of birth as your identity record. Enter your NIN/BVN only in Dojah's secure verification screen.</Text>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent(value => !value)} style={styles.consentRow}>
          <View style={[styles.checkbox, consent && { backgroundColor: colors.secondary }]}>{consent ? <Check size={16} color={colors.background} /> : null}</View>
          <Text style={[styles.body, { flex: 1 }]}>I authorise Owuja and Dojah to verify my identity for seller onboarding. I have read the privacy notice.</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: noticeOpen }} onPress={() => setNoticeOpen(value => !value)}><Text style={[styles.body, { textDecorationLine: "underline" }]}>Verification privacy notice</Text></Pressable>
        {noticeOpen ? <Text style={styles.body}>Your identity details are processed by Dojah to run the checks in this verification flow. Owuja uses the result to assess seller identity and prevent fraud. Owuja stores your verification status, session reference, consent record and a protected hash used to match your name and date of birth; it does not store your raw NIN/BVN, selfies or identity documents through this integration. Bachs payout verification is separate. Contact Owuja support if you do not want to proceed or need help with your verification records.</Text> : null}
        <Button label={status.state === "started" ? "Resume verification" : "Start verification"} loading={busy} disabled={!consent || !firstName.trim() || !lastName.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(dob)} onPress={() => void start()} />
      </View> : null}
      {!loading ? <Button label="Check verification status" variant="secondary" onPress={() => void refresh()} /> : null}
      <Text style={styles.footnote}>Identity verification is separate from bank-account verification and does not enable withdrawals.</Text>
    </ScrollView>}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, header: { paddingHorizontal: 20, paddingTop: SCREEN_TOP_SPACING, paddingBottom: 20 },
  headerTitle: { ...textStyles.titleSemibold, color: colors.secondary, flexShrink: 1 }, content: { padding: 22, paddingBottom: 44, gap: 20 },
  summary: { gap: 14, padding: 20, borderRadius: 24, borderWidth: 1, borderColor: colors.grey },
  icon: { height: 64, width: 64, borderRadius: 32, backgroundColor: colors.secondary, justifyContent: "center", alignItems: "center" },
  title: { ...textStyles.titleSemibold, color: colors.secondary }, body: { ...textStyles.bodyM, color: colors.additionalText },
  test: { ...textStyles.captionMedium, color: colors.secondary }, form: { gap: 12 }, label: { ...textStyles.bodyMMedium, color: colors.body },
  input: { ...textStyles.bodyLMedium, color: colors.body, backgroundColor: colors.background, minHeight: 52, borderWidth: 1, borderColor: colors.grey, borderRadius: 36, paddingHorizontal: 18, paddingVertical: 12 },
  consentRow: { flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 12 }, checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: colors.secondary, alignItems: "center", justifyContent: "center" },
  footnote: { ...textStyles.caption, color: colors.additionalText },
});
