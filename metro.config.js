// Metro config — Windows junction fix.
//
// D:\New Desktop\Desktop and E:\Desktop are the SAME folder (a Windows junction),
// so the same project is reachable by two different path spellings. Metro realpaths
// one of them (E:) while using the other (D:) as the project root, and the bundle
// dies with:
//   UnableToResolveError: Unable to resolve
//   "E:\Desktop\...\node_modules\metro-runtime\src\modules\empty-module.js" from "_"
//
// Disabling symlink resolution makes Metro use the paths it is handed instead of
// realpath()ing them, so both spellings stop appearing in one resolution.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.unstable_enableSymlinks = false;
config.projectRoot = __dirname;
config.watchFolders = [__dirname];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];

module.exports = config;
