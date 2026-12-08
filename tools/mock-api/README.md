# tools/mock-api

Simulated Montaro API for accessibility and performance audits (issue #187). It serves the JSON
fixtures from `fixtures/` and nothing else; anything not simulated answers with an explicit error.

- `handler.mjs`: pure request handler, used both by the server and by `apps/web/e2e/a11y.spec.ts`
  (through `page.route`).
- `server.mjs`: HTTP server for Lighthouse CI. `node tools/mock-api/server.mjs` listens on port
  8787 (`MOCK_API_PORT`). Build the web app with `NEXT_PUBLIC_API_URL=http://localhost:8787`.
- Cookie `mock_signed_in=1` makes the server answer as a signed-in user.
