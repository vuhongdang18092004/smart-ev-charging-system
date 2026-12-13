const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const sdk = '@vietmap/vietmap-gl-react-native';
const resolveRequest = config.resolver.resolveRequest;

// VietMap 3.0.0's compiled specs omit NativeProps. Metro needs the typed
// codegenNativeComponent calls from the same sources used by Android Codegen.
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === sdk && (platform === 'android' || platform === 'ios')) {
    const root = path.dirname(require.resolve(`${sdk}/package.json`));
    return { type: 'sourceFile', filePath: path.join(root, 'src', 'index.ts') };
  }
  return (resolveRequest ?? context.resolveRequest)(context, name, platform);
};

module.exports = config;
