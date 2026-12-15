// Sets the lowest Android version the app installs on. Health Connect
// (androidx.health.connect:connect-client) needs API 26 (Android 8), while the Expo
// template defaults to 24, so the release build fails at the manifest merge without this.
const { withGradleProperties } = require('expo/config-plugins');

module.exports = function withMinSdk(config, minSdkVersion = 26) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === 'property' && item.key === 'android.minSdkVersion'),
    );
    cfg.modResults.push({ type: 'property', key: 'android.minSdkVersion', value: String(minSdkVersion) });
    return cfg;
  });
};
