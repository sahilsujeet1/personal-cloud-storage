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
 *
 *   EXPO_TV=1                  Android TV / Google TV build: separate app ID
 *                              (com.personalsolutions.pcs.tv), TV launcher banner/icon, no phone-only
 *                              permissions (microphone, photo picker). The TV profiles in eas.json set it.
 */

const ARCHS = (process.env.PCS_ANDROID_ARCHS || 'arm64-v8a,x86_64')
  .split(',')
  .map((arch) => arch.trim())
  .filter(Boolean);

const TV = /^(1|true)$/i.test(process.env.EXPO_TV || '');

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

  if (!TV) return { ...config, plugins };

  // Android TV / Google TV: the same app as a TV app (react-native-tvos + config-tv)
  // Microphone (expo-audio) and camera (expo-image-picker's library manifest): not used on TVs
  const PHONE_ONLY_PERMISSIONS = ['android.permission.RECORD_AUDIO', 'android.permission.CAMERA'];
  return {
    ...config,
    android: {
      ...config.android,
      package: 'com.personalsolutions.pcs.tv',
      permissions: (config.android?.permissions || []).filter((p) => !PHONE_ONLY_PERMISSIONS.includes(p)),
      // Plugins add some back (e.g. expo-audio): removed from the final manifest
      blockedPermissions: [...(config.android?.blockedPermissions || []), ...PHONE_ONLY_PERMISSIONS],
    },
    plugins: [
      // No photo library on TVs (uploads use the file picker where the TV has one)
      ...plugins.filter((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) !== 'expo-image-picker'),
      ['@react-native-tvos/config-tv', { isTV: true, androidTVBanner: './assets/tv-banner.png', androidTVIcon: './assets/tv-icon.png' }],
    ],
  };
};
