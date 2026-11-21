export function isBachsCheckoutUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["checkout.bachs.io", "sandbox-checkout.bachs.io"].includes(url.hostname) && !url.username && !url.password && !url.port;
  } catch { return false; }
}

export function paymentNavigationAction(value: string, returnUrl: string, topFrame = true): "allow" | "return" | "block" {
  if (value === "about:blank") return "allow";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return "block";
    const target = new URL(returnUrl);
    if (topFrame && target.protocol === "https:" && url.origin === target.origin && url.pathname === target.pathname) return "return";
    // Banks/3DS may redirect across HTTPS origins. The WebView gets no Owuja
    // auth headers, injected scripts or card-data message bridge.
    return "allow";
  } catch { return "block"; }
}
