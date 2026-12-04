import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Keyboard, Modal, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, TextInput, TurboModuleRegistry, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Check, ShieldCheck } from "lucide-react-native";
import type { WebViewProps } from "react-native-webview";
import { Text } from "@/shared/components/Typography";
import { Button } from "@/shared/components/Button";
import BirthDatePicker,{validBirthDate} from '@/shared/components/BirthDatePicker';
import BackArrowIcon from "@/shared/components/BackArrowIcon";
import { apiFetch } from "@/shared/utils/apiClient";
import { alertEmitter } from "@/shared/utils/alertEmitter";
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
  useEffect(() => {
    if (!error) return;
    alertEmitter.emit({ title: 'Identity verification', message: error, confirmLabel: 'OK' });
    setError('');
  }, [error]);
  const [firstName, setFirstName] = useState(""), [lastName, setLastName] = useState(""), [dob, setDob] = useState("");
  const [consent, setConsent] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);
  const successShown = useRef(false);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const active = useRef(false), submitting = useRef(false), request = useRef<AbortController | null>(null);
  const sameSession = () => active.current && useAuthStore.getState().token === token;
  const refresh = useCallback(async () => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    try {
      const next = await apiFetch<VerificationStatus>("/api/verification/dojah/status", { silent: true, cache: "no-store", signal: controller.signal });
      if (!controller.signal.aborted && active.current && useAuthStore.getState().token === token) {
        setStatus(next); setError("");
        if (["verified", "failed"].includes(next.state)) setUrl(null);
        // Only the authenticated server result may confirm verification, not a WebView message.
        if (next.state === 'verified') {
          Keyboard.dismiss();
          setNoticeOpen(false);
          if (!successShown.current) {
            successShown.current = true;
            setSuccessOpen(true);
          }
        }
        return next;
      }
    } catch {
      if (!controller.signal.aborted && active.current) setError("Couldn't check verification. Please check your connection and try again.");
    } finally { if (!controller.signal.aborted && active.current) setLoading(false); }
  }, [token]);
  const checkStatus = async () => {
    if (checkingStatus) return;
    setCheckingStatus(true);
    try {
      const next = await refresh();
      if (!next || next.state === 'verified') return;
      alertEmitter.emit({
        title: 'Verification status',
        message: next.reason || (next.state === 'review'
          ? 'Your verification is under review. We’ll update this page when the result is ready.'
          : next.state === 'started'
            ? 'Verification is still in progress. No completed result has been received yet.'
            : next.state === 'failed' ? 'Verification was unsuccessful. Please try again.'
            : !next.enabled ? 'Identity verification is currently unavailable.' : 'Your identity verification has not started yet.'),
        confirmLabel: 'OK',
      });
    } finally { setCheckingStatus(false); }
  };
  useFocusEffect(useCallback(() => {
    active.current = true; setLoading(true); void refresh();
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, 15000);
    const listener = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    return () => { active.current = false; request.current?.abort(); clearInterval(timer); listener.remove(); };
  }, [refresh]));
  const start = async () => {
    if (submitting.current || (!consent && !resumable) || !status?.enabled) return;
    if (!VerificationWebView) { setError("Install the latest Owuja APK to verify your identity inside the app."); return; }
    submitting.current = true; setBusy(true); setError("");
    try {
      if (Platform.OS === "android") {
        const permissions = [PermissionsAndroid.PERMISSIONS.CAMERA, ...(status.requiresSelfie ? [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] : [])];
        const granted = await PermissionsAndroid.requestMultiple(permissions);
        if (permissions.some(permission => granted[permission] !== PermissionsAndroid.RESULTS.GRANTED)) throw new Error("Allow camera access to complete verification. Microphone access is needed for video checks.");
      }
      if (!sameSession()) return;
      const session = await apiFetch<{ url: string }>(resumable ? "/api/verification/dojah/resume" : "/api/verification/dojah/session", { method: "POST", silent: true,
        body: JSON.stringify(resumable ? { resume: true } : { firstName: firstName.trim(), lastName: lastName.trim(), dob: dob.trim(), consent: true }) });
      const parsed = new URL(session.url);
      if (parsed.protocol !== "https:" || parsed.hostname !== "identity.dojah.io") throw new Error("The verification link could not be validated.");
      if (sameSession()) { setUrl(session.url); void refresh(); }
    } catch (cause) {
      if (sameSession()) {
        setError(cause instanceof Error ? cause.message : "Couldn't start verification.");
        void refresh();
      }
    }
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
  const resumable = status?.state === 'started' && status.canStart === false;
  const canSubmit = resumable || (consent && Boolean(firstName.trim()) && Boolean(lastName.trim()) && validBirthDate(dob));
  const inputAppearance = { selectionColor: colors.grey, cursorColor: colors.secondary, underlineColorAndroid: 'transparent', importantForAutofill: 'no' as const, autoComplete: 'off' as const, textContentType: 'none' as const };
  const title = done ? status.sandbox ? "Test verification passed" : "Identity verified" : status?.state === "review" ? "Under review" : status?.state === "failed" ? "Action required" : "Verify your identity";
  return <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
    <View style={[styles.header, navigationHeaderLayout]}>
      <Pressable accessibilityRole="button" accessibilityLabel={url ? "Close verification" : "Back"} style={navigationBackLayout(20)} onPress={() => url ? close() : router.back()}><BackArrowIcon color={colors.secondary} /></Pressable>
      <Text style={[styles.headerTitle, navigationTitleLayout]}>Identity verification</Text>
    </View>
    {url && VerificationWebView ? <>
      <VerificationWebView source={{ uri: url }} originWhitelist={["*"]} onShouldStartLoadWithRequest={event => navigate(event.url, event.isTopFrame !== false)}
        onNavigationStateChange={event => { try { const target = new URL(event.url); if (target.origin === new URL(API_BASE_URL).origin && target.pathname === "/api/verification/dojah/return") close(); } catch {} }}
        javaScriptEnabled domStorageEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt" javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows
        onOpenWindow={() => setError("A separate browser window was blocked. Please close verification and contact support if this step cannot continue.")}
        sharedCookiesEnabled={false} cacheEnabled={false} mixedContentMode="never" allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
        startInLoadingState renderLoading={() => <ActivityIndicator color={colors.secondary} />} onError={() => setError("Verification couldn't load. Check your connection, then close and try again.")} style={{ flex: 1, backgroundColor: colors.background }} />
    </> : <ScrollView
      style={styles.formViewport}
      contentContainerStyle={[styles.content, done && styles.completedContent, resumable && styles.resumeContent]}
      onLayout={event => setViewportHeight(event.nativeEvent.layout.height)}
      onContentSizeChange={(_, height) => setContentHeight(height)}
      scrollEnabled={contentHeight > viewportHeight + 1}
      bounces={false}
      alwaysBounceVertical={false}
      overScrollMode="never"
      showsVerticalScrollIndicator={false}
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag">
      {loading && !status ? <ActivityIndicator color={colors.secondary} /> : null}
      {done ? <View style={styles.completedState} accessibilityLiveRegion="polite">
        <View style={styles.successIcon}><Check size={42} color={colors.background} strokeWidth={3}/></View>
        <Text style={[styles.title, styles.centeredText]}>{title}</Text>
        <Text style={[styles.body, styles.centeredText]}>{status.sandbox ? 'Your test identity check is complete.' : 'Your identity has been verified.'}</Text>
      </View> : null}
      {status && !done && (['review', 'failed'].includes(status.state) || status.reason) ? <View style={styles.summary}>
        {status && ['verified', 'review', 'failed'].includes(status.state) ? <Text style={styles.title}>{title}</Text> : null}
        {status?.reason || done ? <Text style={styles.body}>{status?.reason || "Your identity check is complete."}</Text> : null}
      </View> : null}
      {status && !status.enabled ? <Text style={styles.body}>Identity verification is not available yet. Please contact Owuja support.</Text> : null}
      {status?.enabled && !done && (status.state !== "review" || status.canStart) ? <View style={styles.form}>
        {resumable ? <View style={styles.completedState}>
          <View style={styles.successIcon}><ShieldCheck size={42} color={colors.background} strokeWidth={2}/></View>
          <Text style={[styles.title, styles.centeredText]}>Verification in progress</Text>
        </View> : <>
        <Text style={styles.label}>Legal first name</Text>
        <TextInput {...inputAppearance} accessibilityLabel="Owner's legal first name" value={firstName} onChangeText={setFirstName} style={styles.input} autoCapitalize="words" maxLength={80} />
        <Text style={styles.label}>Legal last name</Text>
        <TextInput {...inputAppearance} accessibilityLabel="Owner's legal last name" value={lastName} onChangeText={setLastName} style={styles.input} autoCapitalize="words" maxLength={80} />
        <Text style={styles.label}>Date of birth</Text>
        <BirthDatePicker value={dob} onChange={setDob}/>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent(value => !value)} style={styles.consentRow}>
          <View style={[styles.checkbox, consent && { backgroundColor: colors.secondary }]}>{consent ? <Check size={16} color={colors.background} /> : null}</View>
          <Text style={[styles.body, { flex: 1 }]}>I agree to identity verification and the privacy notice.</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: noticeOpen }} onPress={() => setNoticeOpen(true)} style={{minHeight:44,justifyContent:'center'}}><Text style={[styles.body, { color:colors.secondary, textDecorationLine: "underline" }]}>Verification privacy notice</Text></Pressable>
        </>}
        <Pressable accessibilityRole="button" accessibilityState={{disabled:!canSubmit||busy,busy}} disabled={!canSubmit||busy} onPress={()=>void start()} style={{minHeight:56,borderRadius:36,alignItems:'center',justifyContent:'center',backgroundColor:canSubmit?colors.primary:colors.grey}}>
          {busy?<ActivityIndicator color={colors.background}/>:<Text style={{...textStyles.bodyLSemibold,color:canSubmit?colors.background:colors.additionalText}}>{status.state==='started'?'Resume verification':'Start verification'}</Text>}
        </Pressable>
      </View> : null}
      {!loading && !done ? <Pressable accessibilityRole="button" disabled={checkingStatus} accessibilityState={{busy:checkingStatus,disabled:checkingStatus}} onPress={() => void checkStatus()} style={{minHeight:44,alignItems:'center',justifyContent:'center'}}>
        {checkingStatus ? <ActivityIndicator color={colors.secondary}/> : <Text style={styles.statusLink}>Check verification status</Text>}
      </Pressable> : null}
    </ScrollView>}
    <Modal visible={successOpen && done} transparent animationType="fade" onRequestClose={()=>setSuccessOpen(false)} statusBarTranslucent>
      <View style={styles.noticeOverlay}>
        <View accessibilityViewIsModal style={styles.noticePanel}>
          <View style={styles.successIcon}><Check size={42} color={colors.background} strokeWidth={3}/></View>
          <Text accessibilityRole="header" style={[styles.title,styles.centeredText]}>{title}</Text>
          <Text style={[styles.body,styles.centeredText]}>{status?.sandbox ? 'Your test identity check is complete.' : 'Your identity has been verified.'}</Text>
          <Button label="Done" onPress={()=>setSuccessOpen(false)}/>
        </View>
      </View>
    </Modal>
    <Modal visible={noticeOpen} transparent animationType="fade" onRequestClose={()=>setNoticeOpen(false)} statusBarTranslucent>
      <View style={styles.noticeOverlay}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={()=>setNoticeOpen(false)}/>
        <View accessibilityViewIsModal style={styles.noticePanel}>
          <Text accessibilityRole="header" style={styles.title}>Your verification privacy</Text>
          <ScrollView style={{maxHeight:320}} contentContainerStyle={{gap:16}}>
            <Text style={styles.noticeBody}>Dojah checks your identity details to help Owuja verify sellers and prevent fraud.</Text>
            <Text style={styles.noticeBody}>Owuja keeps your verification result, session reference, consent record and a protected match of your name and date of birth.</Text>
            <Text style={styles.noticeBody}>Your NIN or BVN, selfie and identity documents are processed by Dojah. Owuja does not store them through this verification flow.</Text>
          </ScrollView>
          <Button label="Close" variant="primary" onPress={()=>setNoticeOpen(false)} style={{backgroundColor:colors.primary}}/>
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  resumeContent:{flexGrow:1,paddingTop:64},
  statusLink:{...textStyles.bodyLMedium,color:colors.secondary,textDecorationLine:'underline'},
  completedContent:{flexGrow:1,justifyContent:'center'},
  completedState:{alignItems:'center',gap:16},
  centeredText:{textAlign:'center'},
  successIcon:{width:88,height:88,borderRadius:44,backgroundColor:colors.secondary,alignItems:'center',justifyContent:'center',alignSelf:'center'},
  noticeOverlay:{flex:1,backgroundColor:'rgba(0,0,0,0.4)',justifyContent:'center',padding:24},
  noticePanel:{width:'100%',maxWidth:440,alignSelf:'center',maxHeight:'85%',backgroundColor:colors.background,borderRadius:24,padding:24,gap:24},
  noticeBody:{...textStyles.bodyL,color:colors.additionalText},
  screen: { flex: 1, backgroundColor: colors.background }, header: { paddingHorizontal: 20, paddingTop: SCREEN_TOP_SPACING, paddingBottom: 0 },
  formViewport: { flex: 1 },
  headerTitle: { ...textStyles.titleSemibold, color: colors.secondary, flexShrink: 1 }, content: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16, gap: 16 },
  summary: { gap: 8 },
  title: { ...textStyles.titleSemibold, color: colors.secondary }, body: { ...textStyles.bodyM, color: colors.additionalText },
  form: { gap: 12 }, label: { ...textStyles.bodyM, color: colors.body },
  input: { ...textStyles.bodyLMedium, color: colors.body, backgroundColor: colors.background, minHeight: 52, borderWidth: 1, borderColor: colors.grey, borderRadius: 36, paddingHorizontal: 18, paddingVertical: 12 },
  consentRow: { flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 12 }, checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: colors.secondary, alignItems: "center", justifyContent: "center" },
});
