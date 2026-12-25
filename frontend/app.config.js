/**
 * App config = app.json + Android build settings that depend on the EAS build profile
 * (set through `env` in eas.json):
 *
 *   PCS_ANDROID_ARCHS          CPU types to include, comma-separated. Phones from 2020 on are all
 *                              arm64-v8a; the development-emulator profile adds x86_64.
 *                              Default: arm64-v8a,x86_64.
 *   PCS_COMPRESS_NATIVE_LIBS   "1": compress native libraries inside the APK (much smaller file to
 *                              download/share; Google Play does its own compression for app bundles).
 *
 * Release builds also shrink code and resources with R8.
 */

const ARCHS = (process.env.PCS_ANDROID_ARCHS || 'arm64-v8a,x86_64')
  .split(',')
  .map((arch) => arch.trim())
  .filter(Boolean);

module.exports = ({ config }) => {
  const android = {
    usesCleartextTraffic: true, // the PCS server on the LAN is plain http
    buildArchs: ARCHS,
    enableMinifyInReleaseBuilds: true,
    enableShrinkResourcesInReleaseBuilds: true,
    useLegacyPackaging: process.env.PCS_COMPRESS_NATIVE_LIBS === '1',
  };

  const plugins = (config.plugins || []).map((plugin) => {
    const [name, options = {}] = Array.isArray(plugin) ? plugin : [plugin];
    if (name !== 'expo-build-properties') return plugin;
    return [name, { ...options, android: { ...(options.android || {}), ...android } }];
  });

  return { ...config, plugins };
};
