/**
 * Loads every translation file of `packages/i18n/locales/<locale>/<namespace>.json`.
 * Metro resolves `require.context` at build time; tests replace this module.
 */
declare const require: {
  context(path: string, deep: boolean, filter: RegExp): { keys(): string[]; (id: string): unknown };
};

export const messageFiles = require.context('../../../../packages/i18n/locales', true, /\.json$/);
