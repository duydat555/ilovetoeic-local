const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');
// This application is restricted to local development origins by shared validation.
module.exports = function withLocalNetwork(config) {
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    application.$['android:usesCleartextTraffic'] = 'true';
    return config;
  });
};
