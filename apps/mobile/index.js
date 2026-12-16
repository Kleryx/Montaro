// The app's entry: the Intl polyfills first (Hermes lacks `Intl.PluralRules`, #1315), then Expo Router.
import './src/lib/intl-polyfills';
import 'expo-router/entry';
