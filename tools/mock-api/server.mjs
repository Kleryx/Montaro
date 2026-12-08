// Simulated Montaro API for audits on the built web app (Lighthouse CI):
//   node tools/mock-api/server.mjs            (port 8787, or MOCK_API_PORT)
// Build the web app with NEXT_PUBLIC_API_URL=http://localhost:8787 so it calls this server.
// A request with the cookie `mock_signed_in=1` is answered as a signed-in user.
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

import { handle } from "./handler.mjs";

const port = Number(process.env.MOCK_API_PORT ?? 8787);

export function createMockServer() {
  return createServer((req, res) => {
    const origin = req.headers.origin ?? "";
    const cors = origin
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Headers": "content-type, x-csrf-token",
          "Access-Control-Allow-Methods":
            "GET, POST, PUT, PATCH, DELETE, OPTIONS",
          Vary: "Origin",
        }
      : {};
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors).end();
      return;
    }
    const url = new URL(
      req.url ?? "/",
      `http://${req.headers.host ?? `localhost:${port}`}`,
    );
    const result = handle({
      method: req.method ?? "GET",
      pathname: url.pathname,
      search: url.search,
      origin: url.origin,
      signedIn: /(?:^|;\s*)mock_signed_in=1/.test(req.headers.cookie ?? ""),
    });
    const isText = typeof result.body === "string";
    res.writeHead(result.status, {
      ...cors,
      "Content-Type":
        result.contentType ?? (isText ? "text/plain" : "application/json"),
    });
    res.end(isText ? result.body : JSON.stringify(result.body));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  createMockServer().listen(port, () => {
    console.log(`Mock API listening on http://localhost:${port}`);
  });
}
