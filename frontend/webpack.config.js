const path = require('path');
const createExpoWebpackConfigAsync = require('@expo/webpack-config');

const reactDir = path.dirname(require.resolve('react/package.json', { paths: [__dirname] }));

module.exports = async function (env, argv) {
  const config = await createExpoWebpackConfigAsync(env, argv);

  /**
   * Guard against duplicate React copies in the web bundle (which crash the app
   * with "Invalid hook call" and a blank page). The root package.json "overrides"
   * keep a single React installed; this alias pins every import to that copy.
   */
  config.resolve.alias = {
    ...(config.resolve.alias || {}),
    react: reactDir,
  };

  /**
   * Expo SDK 49's webpack config exposes no EXPO_* variables to web code (only CI),
   * while Metro (Android/iOS) inlines EXPO_PUBLIC_* ones. Add them here so
   * EXPO_PUBLIC_API_URL works the same on every platform.
   */
  const publicEnv = Object.fromEntries(
    Object.entries(process.env)
      .filter(([key]) => key.startsWith('EXPO_PUBLIC_'))
      .map(([key, value]) => [key, JSON.stringify(value)])
  );
  for (const plugin of config.plugins) {
    const processEnv = plugin.definitions && plugin.definitions['process.env'];
    if (processEnv && typeof processEnv === 'object') {
      Object.assign(processEnv, publicEnv);
    }
  }

  // Some packages (e.g. docx-preview) publish source maps that point at source
  // files they don't ship; the loader's "Failed to parse source map" warnings are noise.
  config.ignoreWarnings = [...(config.ignoreWarnings || []), /Failed to parse source map/];

  return config;
};
