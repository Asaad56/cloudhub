const auth = "https://authenticate.blomp.com/v2.0/tokens";
const methods = ["GET", "HEAD", "PUT", "DELETE"];
const exposed = "ETag, X-Container-Bytes-Used, X-Container-Meta-Quota-Bytes";
function endpoint(raw, env) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.search ||
    u.hash ||
    !env.STORAGE_HOSTS.split(",").includes(u.hostname) ||
    !/^\/v1\/[^/]+\/[^/]+$/.test(u.pathname)
  )
    throw Error();
  return u.href;
}
export default {
  async fetch(req, env) {
    const url = new URL(req.url),
      origin = req.headers.get("origin"),
      method = req.method;
    const headers = new Headers({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://g.api.mega.co.nz",
    });
    const reply = (status, body = null) =>
      new Response(body, { status, headers });
    try {
      if (url.pathname === "/site" && method === "GET")
        return reply(200, env.SITE_ORIGIN);
      if (url.pathname === "/login") {
        if (
          origin !== url.origin ||
          method !== "POST" ||
          req.headers.get("Content-Type") !== "application/json"
        )
          return reply(403);
        const { email, password } = await req.json();
        const response = await fetch(auth, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            auth: {
              tenantName: "storage",
              passwordCredentials: { username: email, password },
            },
          }),
        });
        if (!response.ok) return reply(401);
        const { access } = await response.json();
        const catalog = access.serviceCatalog.find(
          (x) => x.type === "object-store",
        );
        const root = new URL(catalog.endpoints[0].publicURL);
        if (!env.STORAGE_HOSTS.split(",").includes(root.hostname))
          return reply(409, root.hostname);
        const base = endpoint(
          root.href.replace(/\/$/, "") + "/" + encodeURIComponent(email),
          env,
        );
        headers.set("Content-Type", "application/json");
        return reply(200, JSON.stringify({ token: access.token.id, base }));
      }
      if (!/^\/swift(\/|$)/.test(url.pathname)) {
        if (
          method !== "GET" ||
          ![
            "/",
            "/index.html",
            "/login.js",
            "/login.css",
            "/megajs-1.3.10.mjs",
          ].includes(url.pathname)
        )
          return reply(404);
        const asset = await env.ASSETS.fetch(req);
        headers.set(
          "Content-Type",
          url.pathname.endsWith(".mjs")
            ? "text/javascript"
            : asset.headers.get("content-type") || "text/plain",
        );
        return reply(asset.status, asset.body);
      }
      if (origin !== env.SITE_ORIGIN) return reply(403);
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Vary", "Origin");
      headers.set("Access-Control-Allow-Methods", methods.join(", "));
      headers.set(
        "Access-Control-Allow-Headers",
        "X-Auth-Token, X-Container, Content-Type, If-Match, If-None-Match",
      );
      headers.set("Access-Control-Expose-Headers", exposed);
      if (method === "OPTIONS") return reply(204);
      const suffix = url.pathname.slice(6);
      if (
        !methods.includes(method) ||
        ((!suffix || suffix === "/") && !["GET", "HEAD"].includes(method)) ||
        !req.headers.get("X-Auth-Token")
      )
        return reply(403);
      if (
        /%2f|%5c/i.test(suffix) ||
        [...url.searchParams.keys()].some(
          (k) =>
            !["format", "limit", "prefix", "marker", "delimiter"].includes(k),
        )
      )
        return reply(400);
      const base = endpoint(req.headers.get("X-Container"), env);
      const target = new URL(base + suffix + url.search);
      if (!target.href.startsWith(base + (suffix ? "/" : "")))
        return reply(403);
      const forward = new Headers();
      for (const key of [
        "X-Auth-Token",
        "Content-Type",
        "If-Match",
        "If-None-Match",
      ])
        if (req.headers.has(key)) forward.set(key, req.headers.get(key));
      const r = await fetch(target, {
        method,
        redirect: "manual",
        headers: forward,
        body: method === "PUT" ? req.body : undefined,
      });
      if (!r.ok) return reply(r.status >= 400 ? r.status : 502);
      for (const key of exposed.split(", "))
        if (r.headers.has(key)) headers.set(key, r.headers.get(key));
      headers.set("Content-Type", "application/octet-stream");
      headers.set("Content-Disposition", "attachment");
      return reply(r.status, r.body);
    } catch {
      return reply(502);
    }
  },
};
