/**
 * Loads every translation file of `packages/i18n/locales/<locale>/<namespace>.json`.
 * Metro resolves `require.context` at build time; tests replace this module.
 */
declare const require: {
  context(path: string, deep: boolean, filter: RegExp): { keys(): string[]; (id: string): unknown };
};

// Only the namespaces of the app (`mobile-*`, and `sync`): the web's ~120 files (1.3 MB of JSON)
// were bundled and parsed at start-up for nothing (#1315).
export const messageFiles = require.context(
  '../../../../packages/i18n/locales',
  true,
  /\/(mobile-[a-z0-9-]+|sync|map-layers|map-slope|map-winter|map-mtb|map-vertical)\.json$/,
);
