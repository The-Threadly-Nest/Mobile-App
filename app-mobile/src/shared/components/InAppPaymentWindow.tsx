import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, TurboModuleRegistry, View, useWindowDimensions } from "react-native";
import { X } from "lucide-react-native";
import type { WebViewProps } from "react-native-webview";
import { Text } from "./Typography";
import { Button } from "./Button";
import { colors, textStyles } from "@/shared/utils/designTokens";
import { isBachsCheckoutUrl, paymentNavigationAction } from "@/shared/utils/paymentNavigation";

// Avoid crashing older installed builds when Metro supplies the updated JS
// before the native WebView module has been included in a new APK.
const PaymentWebView: React.ComponentType<WebViewProps> | null = Platform.OS !== "web" && TurboModuleRegistry.get("RNCWebViewModule")
  ? require("react-native-webview").WebView : null;

export default function InAppPaymentWindow({ checkoutUrl, returnUrl, onClose, fillSpace = false }: { checkoutUrl: string; returnUrl: string; onClose: (returned?: boolean) => void; fillSpace?: boolean }) {
  const { height } = useWindowDimensions();
  const source = useMemo(() => ({ uri: checkoutUrl }), [checkoutUrl]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [closing, setClosing] = useState(false);
  const finished = useRef(false);
  const close = () => { if (!finished.current) { finished.current = true; onClose(false); } };
  const returned = () => { if (!finished.current) { finished.current = true; onClose(true); } };
  const navigate = (url: string, topFrame = true) => {
    const action = paymentNavigationAction(url, returnUrl, topFrame);
    if (action === "return") { returned(); return false; }
    if (action === "block") setProblem("This payment method requires a link outside Owuja. It was blocked. Choose another method, or close and check payment status before trying again.");
    return action === "allow";
  };

  if (!isBachsCheckoutUrl(checkoutUrl)) return <View style={styles.window}><Text style={styles.body}>This payment link could not be verified.</Text><Button label="Check payment status" variant="secondary" onPress={close} /></View>;
  if (!PaymentWebView) return <View style={styles.window}><Text style={styles.title}>App update required</Text><Text style={styles.body}>Install the new Owuja development build or APK to pay inside the app. No external browser has been opened.</Text><Button label="Close and check status" variant="secondary" onPress={close} /></View>;
  return <View style={[styles.window, fillSpace && { flex: 1, minHeight: 0 }]}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <Text style={styles.title}>Secure payment</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Close checkout" hitSlop={8} onPress={() => setClosing(true)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><X size={22} color={colors.secondary} /></Pressable>
    </View>
    {problem ? <Text accessibilityLiveRegion="polite" style={styles.body}>{problem}</Text> : null}
      <View style={fillSpace ? { flex: 1, minHeight: 0, backgroundColor: colors.background } : { height: Math.max(300, Math.min(640, height * 0.72)), backgroundColor: colors.background }}>
        <PaymentWebView
          source={source}
          // Take ownership of ALL schemes, preventing the default external
          // Linking fallback. Non-HTTPS, bank-app and intent links are rejected.
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={request => navigate(request.url, request.isTopFrame !== false)}
          onNavigationStateChange={state => {
            if (paymentNavigationAction(state.url, returnUrl) === "return") returned();
          }}
          onOpenWindow={() => setProblem("This method requested a separate verification window. Owuja has not opened an external app. Please choose another method or check your payment status.")}
          setSupportMultipleWindows
          javaScriptCanOpenWindowsAutomatically={false}
          javaScriptEnabled
          domStorageEnabled
          scrollEnabled
          nestedScrollEnabled
          automaticallyAdjustContentInsets={false}
          thirdPartyCookiesEnabled
          sharedCookiesEnabled={false}
          incognito
          cacheEnabled={false}
          mixedContentMode="never"
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          allowsLinkPreview={false}
          allowsBackForwardNavigationGestures={false}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onError={() => { setLoading(false); setProblem("Checkout couldn't load. Close and check payment status before retrying."); }}
          onHttpError={event => { if (event.nativeEvent.statusCode >= 400) setProblem("A payment page could not be loaded. Check payment status before retrying."); }}
          style={{ flex: 1, backgroundColor: colors.background }}
        />
        {loading && <View pointerEvents="none" style={styles.loader}><ActivityIndicator color={colors.secondary} /></View>}
        {closing && <View style={[styles.loader, { gap: 16, padding: 20 }]}>
          <Text style={styles.body}>A payment may still be processing. Closing does not cancel it. We'll check its status securely.</Text>
          <Button label="Keep paying" onPress={() => setClosing(false)} />
          <Button label="Close and check status" variant="secondary" onPress={close} />
        </View>}
      </View>
  </View>;
}

const styles = StyleSheet.create({
  window: { gap: 12, backgroundColor: colors.background },
  title: { ...textStyles.titleSemibold, color: colors.secondary },
  body: { ...textStyles.bodyM, color: colors.additionalText },
  caption: { ...textStyles.caption, color: colors.additionalText },
  loader: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
});
