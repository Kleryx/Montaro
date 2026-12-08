// Pure request handler of the simulated Montaro API. It serves the JSON fixtures from
// `fixtures/`, the same ones the Playwright accessibility audit uses, so the audit and
// Lighthouse CI see the same data. No network, no database.
import { readFileSync } from "node:fs";

const FIXTURES = new URL("./fixtures/", import.meta.url);

function fixture(name, origin) {
  const text = readFileSync(new URL(`${name}.json`, FIXTURES), "utf8");
  return JSON.parse(text.replaceAll("__ORIGIN__", origin));
}

function error(status, code, message) {
  return { status, body: { error: { code, message, details: {} } } };
}

/**
 * @param {{ method: string, pathname: string, search?: string, origin: string, signedIn?: boolean }} request
 * @returns {{ status: number, body: unknown, contentType?: string }}
 */
export function handle({ method, pathname, origin, signedIn = false }) {
  if (pathname.startsWith("/tiles/")) {
    if (pathname.endsWith(".json")) {
      const name = pathname.split("/").pop().replace(".json", "");
      return {
        status: 200,
        body: {
          tilejson: "3.0.0",
          tiles: [`${origin}/tiles/${name}/{z}/{x}/{y}.pbf`],
          minzoom: 0,
          maxzoom: 14,
        },
      };
    }
    return { status: 200, body: "", contentType: "application/x-protobuf" };
  }

  if (!pathname.startsWith("/api/v1/"))
    return error(404, "not_found", "Not found.");
  const path = pathname.slice("/api/v1".length);

  if (method === "GET") {
    if (path === "/map/config")
      return { status: 200, body: fixture("map-config", origin) };
    if (path === "/search")
      return { status: 200, body: fixture("search", origin) };
    if (path === "/trails")
      return { status: 200, body: fixture("trails", origin) };
    const trail = /^\/trails\/([^/]+)$/.exec(path);
    if (trail) {
      const full = fixture("trail", origin);
      return trail[1] === full.slug
        ? { status: 200, body: full }
        : error(404, "trail_not_found", "Trail not found.");
    }
    if (path === "/auth/me") {
      return signedIn
        ? { status: 200, body: fixture("me", origin) }
        : error(401, "unauthorized", "Authentication required.");
    }
    if (signedIn && path === "/me/sessions")
      return { status: 200, body: { items: [] } };
    if (signedIn && path === "/me/notification-preferences") {
      return { status: 200, body: fixture("notification-preferences", origin) };
    }
  }
  // Anything else is not simulated: an explicit error, never an invented success.
  return error(401, "unauthorized", "Authentication required.");
}
