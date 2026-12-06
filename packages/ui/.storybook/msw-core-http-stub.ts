// Storybook 9 bundles @vitest/mocker, which imports `msw/core/http` from MSW 2. The workspace uses
// MSW 3 (web tests), where that path no longer exists; stories do not mock requests, so a stub is enough.
export const http = {};
export const HttpHandler = function HttpHandler() {
  return undefined;
};
