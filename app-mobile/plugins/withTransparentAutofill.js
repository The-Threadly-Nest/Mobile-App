const { withAndroidStyles } = require('@expo/config-plugins');

// Keep autofill available without Android's yellow highlight over the input.
module.exports = function withTransparentAutofill(config) {
  return withAndroidStyles(config, mod => {
    const theme = mod.modResults.resources.style?.find(style => style.$?.name === 'AppTheme');
    if (!theme) throw new Error('AppTheme missing: cannot configure autofill highlight.');
    theme.item = (theme.item || []).filter(item => item.$?.name !== 'android:autofilledHighlight');
    theme.item.push({ $: { name: 'android:autofilledHighlight' }, _: '@android:color/transparent' });
    return mod;
  });
};
