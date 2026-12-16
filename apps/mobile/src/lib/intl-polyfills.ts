/**
 * Hermes on Android has no `Intl.PluralRules`, so every message with a plural failed
 * ("FORMATTING_ERROR: Intl.PluralRules is not available", #1315). Loaded once, from `index.js`,
 * before anything else; each polyfill installs itself only where the engine lacks it.
 * `Intl.NumberFormat` and `Intl.DateTimeFormat` are built into Hermes.
 */
import '@formatjs/intl-getcanonicallocales/polyfill.js';
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/ro.js';
