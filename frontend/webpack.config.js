const path = require('path');
const createExpoWebpackConfigAsync = require('@expo/webpack-config');

/**
 * Guard against duplicate React copies in the web bundle (which crash the app
 * with "Invalid hook call" and a blank page). The root package.json "overrides"
 * keep a single React installed; this alias pins every import to the copy the
 * app itself resolves, wherever npm placed it.
 */
const reactDir = path.dirname(require.resolve('react/package.json', { paths: [__dirname] }));

module.exports = async function (env, argv) {
  const config = await createExpoWebpackConfigAsync(env, argv);

  config.resolve.alias = {
    ...(config.resolve.alias || {}),
    react: reactDir,
  };

  return config;
};
