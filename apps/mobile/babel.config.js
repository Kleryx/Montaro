// babel-preset-expo comes with `expo`, not as a direct dependency of this app. With pnpm's
// isolated node_modules (as on the EAS build servers) it is only reachable from inside `expo`,
// so resolve it from there instead of by bare name.
const presetExpo = require.resolve('babel-preset-expo', {
  paths: [require.resolve('expo/package.json')],
});

module.exports = function (api) {
  api.cache(true);
  return { presets: [presetExpo] };
};
