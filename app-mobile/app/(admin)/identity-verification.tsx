import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Keyboard, Linking, Modal, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, TextInput, TurboModuleRegistry, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Check, ShieldCheck } from "lucide-react-native";
import * as WebBrowser from "expo-web-browser";
import type { WebViewProps } from "react-native-webview";
import { Text } from "@/shared/components/Typography";
import { Button } from "@/shared/components/Button";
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
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);
  const successShown = useRef(false);
  const failureShown = useRef<string | null>(null);
  const manualCheck = useRef(false);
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
        if (next.state === 'failed' && !manualCheck.current) {
          const message = next.reason || 'Verification was not completed. Please try again.';
          if (failureShown.current !== message) {
            failureShown.current = message;
            alertEmitter.emit({title:'Action required',message,confirmLabel:'OK'});
          }
        } else if (next.state !== 'failed') { failureShown.current = null; }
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
    if (manualCheck.current) return;
    manualCheck.current = true;
    setCheckingStatus(true);
    try {
      const next = await refresh();
      if (!next || next.state === 'verified') return;
      if (next.state === 'failed') failureShown.current = next.reason || 'Verification was not completed. Please try again.';
      alertEmitter.emit({
        title: 'Verification status',
        message: next.state === 'review'
          ? 'Your verification is under review. We’ll update this page when the result is ready.'
          : next.reason || (next.state === 'started'
            ? 'Verification is still in progress. No completed result has been received yet.'
            : next.state === 'failed' ? 'Verification was unsuccessful. Please try again.'
            : !next.enabled ? 'Identity verification is currently unavailable.' : 'Your identity verification has not started yet.'),
        confirmLabel: 'OK',
      });
    } finally { manualCheck.current = false; setCheckingStatus(false); }
  };
  useFocusEffect(useCallback(() => {
    active.current = true; setLoading(true); void refresh();
    const timer = setInterval(() => { if (AppState.currentState === "active" && !manualCheck.current) void refresh(); }, 15000);
    const listener = AppState.addEventListener("change", state => { if (state === "active" && !manualCheck.current) void refresh(); });
    return () => { active.current = false; request.current?.abort(); clearInterval(timer); listener.remove(); };
  }, [refresh]));
  const start = async (agreed = false) => {
    if (submitting.current || !status?.enabled) return;
    if (!resumable && !agreed) { setNoticeOpen(true); return; }
    submitting.current = true; setBusy(true); setError("");
    try {
      if (!sameSession()) return;
      const session = await apiFetch<{ url: string }>(resumable ? "/api/verification/dojah/resume" : "/api/verification/dojah/session", { method: "POST", silent: true,
        body: JSON.stringify(resumable ? { resume: true } : { consent: true }) });
      const parsed = new URL(session.url);
      if (parsed.protocol !== "https:" || parsed.origin !== new URL(API_BASE_URL).origin || parsed.username || parsed.password || parsed.pathname !== '/api/verification/dojah/browser') throw new Error("The verification link could not be validated.");
      if (sameSession()) {
        if (VerificationWebView) {
          if (Platform.OS === 'android') {
            const permissions = await PermissionsAndroid.requestMultiple([
              PermissionsAndroid.PERMISSIONS.CAMERA,
              PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
            ]);
            if (permissions[PermissionsAndroid.PERMISSIONS.CAMERA] !== PermissionsAndroid.RESULTS.GRANTED || permissions[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] !== PermissionsAndroid.RESULTS.GRANTED) {
              throw new Error('Allow camera and microphone access to continue verification.');
            }
          }
          if (sameSession()) setUrl(session.url);
        } else {
          await WebBrowser.openAuthSessionAsync(session.url, "owuja://identity-verification");
          if (sameSession()) void refresh();
        }
      }
    } catch (cause) {
      if (sameSession()) {
        setError(cause instanceof Error ? cause.message : "Couldn't start verification.");
        void refresh();
      }
    }
    finally { submitting.current = false; if (sameSession()) setBusy(false); }
  };
  const close = () => { setUrl(null); void refresh(); };
  const browserOpening = useRef(false);
  const openInBrowser = async () => {
    if (!url || browserOpening.current) return;
    const sessionUrl = url;
    browserOpening.current = true;
    try {
      const target = new URL(sessionUrl);
      if (target.protocol !== 'https:' || target.hostname !== 'identity.dojah.io') throw new Error('The verification link could not be validated.');
      // Release the embedded camera before handing this same session to the browser.
      setUrl(null);
      await Linking.openURL(sessionUrl);
    } catch {
      if (sameSession()) {
        setUrl(sessionUrl);
        setError('Could not open your browser. Please try again.');
      }
    } finally { browserOpening.current = false; }
  };
  const navigate = (address: string, topFrame = true) => {
    try {
      if (address.startsWith("owuja://identity-verification")) { close(); return false; }
      if (!topFrame && address === "about:blank") return true;
      const next = new URL(address), origin = new URL(API_BASE_URL);
      if (topFrame && next.origin === origin.origin && next.pathname === "/api/verification/dojah/return") { close(); return false; }
      if (next.origin === origin.origin && next.pathname === "/api/verification/dojah/browser") return true;
      return next.protocol === "https:" && (next.hostname === "dojah.io" || next.hostname.endsWith(".dojah.io"));
    } catch { return false; }
  };
  const done = status?.state === "verified";
  const dismissSuccess = () => {
    setSuccessOpen(false);
    if (router.canGoBack()) router.back();
    else router.replace('/(admin)/(tabs)/settings');
  };
  const resumable = status?.state === 'started' && status.canStart === false;
  const canSubmit = Boolean(status?.enabled);
  const inputAppearance = { selectionColor: colors.grey, cursorColor: colors.secondary, underlineColorAndroid: 'transparent', importantForAutofill: 'no' as const, autoComplete: 'off' as const, textContentType: 'none' as const };
  const title = done ? "Verification complete" : status?.state === "review" ? "Under review" : status?.state === "failed" ? "Action required" : "Verify your identity";
  return <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
    <View style={[styles.header, navigationHeaderLayout]}>
      <Pressable accessibilityRole="button" accessibilityLabel={url ? "Close verification" : "Back"} style={navigationBackLayout(20)} onPress={() => url ? close() : router.back()}><BackArrowIcon color={colors.secondary} /></Pressable>
      <Text style={[styles.headerTitle, navigationTitleLayout]}>Identity verification</Text>
    </View>
    {url && VerificationWebView ? <>
      <VerificationWebView source={{ uri: url }} originWhitelist={["*"]} onShouldStartLoadWithRequest={event => navigate(event.url, event.isTopFrame !== false)}
        onNavigationStateChange={event => { if (event.url.startsWith("owuja://identity-verification")) { close(); return; } try { const target = new URL(event.url); if (target.origin === new URL(API_BASE_URL).origin && target.pathname === "/api/verification/dojah/return") close(); } catch {} }}
        javaScriptEnabled domStorageEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant" javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows
        onOpenWindow={() => setError("A separate browser window was blocked. Please close verification and contact support if this step cannot continue.")}
        sharedCookiesEnabled={false} cacheEnabled={false} mixedContentMode="never" allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
        startInLoadingState renderLoading={() => <ActivityIndicator color={colors.secondary} />} onError={() => setError("Verification couldn't load. Check your connection, then close and try again.")} style={{ flex: 1, backgroundColor: colors.background }} />
    </> : <ScrollView
      style={styles.formViewport}
      contentContainerStyle={[styles.content, styles.fillContent, done && styles.completedContent]}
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
      {status && !done ? <View style={[styles.completedState, styles.identityIntro]}>
        <View style={styles.successIcon}><ShieldCheck size={42} color={colors.background} strokeWidth={2}/></View>
        <Text style={[styles.title, styles.centeredText]}>{status.state === 'review' ? 'Under review' : resumable ? 'Verification in progress' : 'Complete your verification'}</Text>
        {status.state === 'review' ? <Text style={styles.verificationHint}>Your verification is under review.</Text> : null}
      </View> : null}
      {status && !status.enabled ? <Text style={styles.body}>Identity verification is not available yet. Please contact Owuja support.</Text> : null}
      {status?.enabled && !done && (status.state !== "review" || status.canStart) ? <View style={styles.form}>
        <Pressable accessibilityRole="button" accessibilityState={{disabled:!canSubmit||busy,busy}} disabled={!canSubmit||busy} onPress={()=>void start()} style={{minHeight:56,borderRadius:36,alignItems:'center',justifyContent:'center',backgroundColor:canSubmit?colors.primary:colors.grey}}>
          {busy?<ActivityIndicator color={colors.background}/>:<Text style={{...textStyles.bodyLSemibold,color:canSubmit?colors.background:colors.additionalText}}>{resumable?'Resume verification':'Start verification'}</Text>}
        </Pressable>
      </View> : null}
      {!loading && !done ? <Pressable accessibilityRole="button" disabled={checkingStatus} accessibilityState={{busy:checkingStatus,disabled:checkingStatus}} onPress={() => void checkStatus()} style={{minHeight:44,alignItems:'center',justifyContent:'center'}}>
        {checkingStatus ? <ActivityIndicator color={colors.secondary}/> : <Text style={styles.statusLink}>Check verification status</Text>}
      </Pressable> : null}
    </ScrollView>}
    <Modal visible={successOpen && done} transparent animationType="fade" onRequestClose={dismissSuccess} statusBarTranslucent>
      <View style={styles.noticeOverlay}>
        <View accessibilityViewIsModal style={styles.noticePanel}>
          <View style={styles.successIcon}><Check size={42} color={colors.background} strokeWidth={3}/></View>
          <Text accessibilityRole="header" style={[styles.title,styles.centeredText]}>{title}</Text>
          <Text style={[styles.body,styles.centeredText]}>Your identity check is complete.</Text>
          <Button label="Done" onPress={dismissSuccess}/>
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
            <Text style={styles.noticeBody}>Owuja keeps your verification result, session reference and consent record. Existing checks may also retain a protected identity match.</Text>
            <Text style={styles.noticeBody}>Your NIN or BVN, selfie and identity documents are processed by Dojah. Owuja does not store them through this verification flow.</Text>
          </ScrollView>
          <Text style={styles.body}>By continuing, you authorise Owuja and Dojah to verify your identity and agree to this privacy notice.</Text>
          <Button label="Agree and continue" variant="primary" onPress={()=>{setNoticeOpen(false);void start(true);}}/>
          <Button label="Not now" variant="soft" onPress={()=>setNoticeOpen(false)}/>
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  browserAction:{paddingHorizontal:24,paddingTop:8,paddingBottom:12},
  fillContent:{flexGrow:1},
  identityIntro:{flexGrow:1,justifyContent:'center'},
  verificationHint:{...textStyles.bodyL,color:colors.additionalText,textAlign:'center'},
  resumeForm:{flexGrow:1,gap:32},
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
  consentRow: { flexDirection: "row", gap: 12, alignItems: "flex-start", minHeight:44, paddingVertical: 12 }, checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: colors.secondary, alignItems: "center", justifyContent: "center" },
});
