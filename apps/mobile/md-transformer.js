// Turns the guides in `content/ghiduri/*.md` (#1483) into a module that exports their text, so the
// app reads the same files as the web, with no extra package. Everything else goes to Expo's
// transformer unchanged.
const { getDefaultConfig } = require('expo/metro-config');

const upstream = require(getDefaultConfig(__dirname).transformer.babelTransformerPath);

module.exports.transform = function transform(props) {
  if (props.filename.endsWith('.md')) {
    return upstream.transform({ ...props, src: `module.exports = ${JSON.stringify(props.src)};` });
  }
  return upstream.transform(props);
};
