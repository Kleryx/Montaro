const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');
const config = getDefaultConfig(projectRoot);

// The shared packages (@montaro/i18n, @montaro/tokens) live outside this folder.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
config.resolver.unstable_enablePackageExports = true;

// The guides of „Învață” are markdown files shared with the web (#1483).
config.resolver.sourceExts = [...config.resolver.sourceExts, 'md'];
config.transformer.babelTransformerPath = require.resolve('./md-transformer.js');

module.exports = config;
