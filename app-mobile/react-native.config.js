module.exports = {
  dependencies: {
    // The SDK's JS implementation only uses react-native-webview. Its bundled
    // native folders are unused sample modules with an obsolete Gradle plugin.
    // Keep WebView linked normally; do not compile those sample native modules.
    'react-native-identity-kyc': { platforms: { android: null, ios: null } },
  },
};
