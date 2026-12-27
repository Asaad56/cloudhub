import test from "node:test";
import assert from "node:assert/strict";
import {
  Demo,
  Google,
  Dropbox,
  Mega,
  Blomp,
  pkce,
  put,
  valid,
} from "../docs/providers.js";
import worker from "../worker/worker.js";
const original = globalThis.fetch;
test.afterEach(() => (globalThis.fetch = original));
function mock(...responses) {
  let calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), ...init });
    assert(responses.length, "unexpected request");
    let next = responses.shift();
    return next instanceof Response ? next : Response.json(next);
  };
  return calls;
}
const data = new Blob(["hello"]),
  ok = () => new Response(null, { status: 204 });
test("demo nested CRUD, overwrite cancellation and reset", async () => {
  const d = new Demo();
  await d.connect();
  const id = await d.mkdir(null, "folder");
  await put(d, id, "a.txt", data, () => false);
  const [f] = await d.list(id);
  assert.equal(await put(d, id, "a.txt", new Blob(), () => false), false);
  assert.equal(await (await d.read(f)).text(), "hello");
  await d.rename(f, "b");
  assert.equal((await d.list(id))[0].name, "b");
  await d.remove({ id });
  assert.equal((await d.list(id)).length, 0);
  await d.disconnect();
  assert.equal((await d.quota()).used, 0);
});
test("path traversal and empty names blocked", () => {
  for (const n of ["", "..", ".", "a/b", "a\\b", "a\n"])
    assert.throws(() => valid(n));
  assert.equal(valid("<svg onload=alert()>"), "<svg onload=alert()>");
});
test("Drive quota and revoke", async (t) => {
  const d = new Google();
  const c = mock({ storageQuota: { usage: "40", limit: "100" } });
  d.token = "mock";
  assert.deepEqual(await d.quota(), { used: 40, total: 100 });
  assert.equal(c[0].headers.Authorization, "Bearer mock");
  let revoked;
  globalThis.google = {
    accounts: { oauth2: { revoke: (t) => (revoked = t) } },
  };
  await d.disconnect();
  delete globalThis.google;
  assert.equal(revoked, "mock");
});
test("Drive pagination, create multipart, update by ID and trash", async () => {
  const d = new Google(),
    f = { name: "a", id: "123", mimeType: "text/plain", version: "1" };
  const calls = mock(
    { nextPageToken: "next", files: [] },
    { files: [f] },
    ok(),
    ok(),
    ok(),
    ok(),
    ok(),
    new Response(data),
  );
  const [x] = await d.list(null);
  assert.match(calls[1].url, /pageToken=next/);
  await d.write(null, "new", data);
  assert.match(await calls[2].body.text(), /"parents":\["root"\]/);
  await d.write(null, "a", data, x);
  assert.equal(calls[3].method, "PATCH");
  await d.remove(x);
  assert.deepEqual(JSON.parse(await calls[4].body.text()), { trashed: true });
  await d.mkdir(null, "folder");
  await d.rename(x, "b");
  assert.equal(await (await d.read(x)).text(), "hello");
});
test("Drive stale edit and duplicate names fail closed", async () => {
  const f = { id: "1", name: "a", mimeType: "text/plain", version: "2" };
  mock({ files: [f] }, { files: [f, f] });
  await assert.rejects(
    put(new Google(), null, "a", data, () => true, { ...f, version: "1" }),
    /changed/,
  );
  await assert.rejects(
    put(new Google(), null, "a", data, () => true),
    /Ambiguous/,
  );
});
test("PKCE S256 RFC 7636 example", async () => {
  assert.equal(
    await pkce("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
});
test("Dropbox cursor, Unicode headers, revision conflict safety, CRUD", async () => {
  const d = new Dropbox();
  const c = mock(
    { entries: [], has_more: true, cursor: "c" },
    { entries: [{ name: "é", path_display: "/é", rev: "r", ".tag": "file" }] },
    ok(),
    new Response(data),
    {},
    {},
    {},
    { used: 8, allocation: { allocated: 10 } },
  );
  const [x] = await d.list(null);
  await d.write(null, x.name, data, x);
  assert.deepEqual(JSON.parse(c[2].headers["Dropbox-API-Arg"]), {
    path: "/é",
    mode: { ".tag": "update", update: "r" },
    strict_conflict: true,
  });
  assert.doesNotMatch(c[2].headers["Dropbox-API-Arg"], /é/);
  assert.equal(await (await d.read(x)).text(), "hello");
  await d.mkdir(null, "z");
  await d.rename(x, "b", null);
  await d.remove(x);
  assert.equal((await d.quota()).used, 8);
});
test("MEGA failed replacement keeps old file, successful upload precedes trash", async () => {
  const m = new Mega(),
    events = [];
  let fail = true;
  m.store = {
    root: {
      upload: () => ({
        complete: Promise.resolve().then(() => {
          if (fail) throw Error("quota");
          events.push("uploaded");
          return { nodeId: "new" };
        }),
      }),
    },
    files: { old: { delete: (v) => events.push(v) } },
  };
  await assert.rejects(m.write(null, "a", data, { id: "old" }), /quota/);
  assert.deepEqual(events, []);
  fail = false;
  await m.write(null, "a", data, { id: "old" });
  assert.deepEqual(events, ["uploaded", false]);
});
test("MEGA browser module exports session API", async () => {
  const { Storage } = await import("../docs/vendor/megajs-1.3.10.mjs");
  assert.equal(typeof Storage.fromJSON, "function");
});
test("Swift header quota, delimiter, marker, conditional writes", async () => {
  const b = new Blomp();
  const c = mock(
    new Response(null, { headers: { "X-Container-Bytes-Used": "7" } }),
    [{ subdir: "dir/" }, { name: "hey", hash: "abc", bytes: 12 }],
    [],
    ok(),
    ok(),
  );
  assert.deepEqual(await b.quota(), { used: 7, total: null });
  const rows = await b.list(null);
  assert.equal(rows[0].dir, true);
  assert.match(c[2].url, /marker=hey/);
  await b.write(null, "hey", data, rows[1]);
  await b.mkdir(null, "folder");
  assert.equal(c[3].headers["If-Match"], "abc");
  assert.equal(c[4].headers["If-None-Match"], "*");
});
test("Swift folder copy failure never starts deletion", async () => {
  let b = new Blomp(),
    c = mock(
      [
        { name: "x/a", hash: "1" },
        { name: "x/b", hash: "2" },
      ],
      [],
      new Response(data),
      new Response(null, { headers: { etag: "1" } }),
      new Response(data),
      new Response(null, { status: 500 }),
    );
  await assert.rejects(b.rename({ dir: true, id: "x/" }, "y", null), /500/);
  assert(!c.some((x) => x.method === "DELETE"));
});
test("Swift successful rename verifies ETag before deleting", async () => {
  const c = mock(
    new Response(data),
    new Response(null, { headers: { etag: '"1"' } }),
    ok(),
  );
  await new Blomp().rename({ id: "old", version: "1" }, "new", null);
  assert.deepEqual(
    c.map((x) => x.method),
    ["GET", "PUT", "DELETE"],
  );
});
const env = {
  SITE_ORIGIN: "https://asaad56.github.io",
  STORAGE_HOSTS: "storage.blomp.com",
};
const base = "https://storage.blomp.com/v1/AUTH_id/user";
function request(
  method = "GET",
  origin = env.SITE_ORIGIN,
  container = base,
  path = "/swift/a",
) {
  return worker.fetch(
    new Request("https://worker.test" + path, {
      method,
      headers: {
        Origin: origin,
        "X-Container": container,
        "X-Auth-Token": "mock",
        Cookie: "ignore",
      },
    }),
    env,
  );
}
test("Worker denies wrong origin, host injection, bucket deletion and unsupported verbs", async () => {
  const c = mock();
  assert.equal((await request("GET", "https://other.example")).status, 403);
  for (const host of [
    "https://evil.test/v1/a/b",
    "https://storage.blomp.com.evil.test/v1/a/b",
    "http://storage.blomp.com/v1/a/b",
  ])
    assert((await request("GET", undefined, host)).status >= 400);
  assert.equal(
    (await request("DELETE", undefined, base, "/swift")).status,
    403,
  );
  assert.equal((await request("POST")).status, 403);
  assert.equal(c.length, 0);
});
test("Worker preflight, minimal headers and no redirect following", async () => {
  const c = mock(new Response(data), Response.redirect("https://other.test"));
  assert.equal((await request("OPTIONS")).status, 204);
  assert.equal(
    (await request()).headers.get("Access-Control-Allow-Origin"),
    env.SITE_ORIGIN,
  );
  assert.equal(c[0].headers.get("Cookie"), null);
  assert.equal(c[0].url, base + "/a");
  assert.equal(c[0].redirect, "manual");
  assert.equal((await request()).status, 502);
});
test("Worker Keystone exchange returns only token and scoped container", async () => {
  const c = mock({
    access: {
      token: { id: "session" },
      serviceCatalog: [
        {
          type: "object-store",
          endpoints: [{ publicURL: "https://storage.blomp.com/v1/AUTH_id" }],
        },
      ],
    },
  });
  const r = await worker.fetch(
    new Request("https://worker.test/login", {
      method: "POST",
      headers: {
        origin: "https://worker.test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email: "user" }),
    }),
    env,
  );
  assert.deepEqual(await r.json(), { token: "session", base });
  assert.equal(c[0].url, "https://authenticate.blomp.com/v2.0/tokens");
});
test("Google GIS callback and Dropbox PKCE popup reject a foreign origin", async () => {
  const { readFileSync } = await import("node:fs");
  const code = readFileSync(
    new URL("../docs/providers.js", import.meta.url),
    "utf8",
  ).replace(
    /^import .*config.js'.*/m,
    "const googleId='mock',dropboxKey='mock',helper=''",
  );
  // Also supports formatted imports.
  const src = code.replace(
    /^import .*config.js".*/m,
    "const googleId='mock',dropboxKey='mock',helper=''",
  );
  const adapters = await import(
    "data:text/javascript;base64," + Buffer.from(src).toString("base64")
  );
  globalThis.google = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => ({
          requestAccessToken: () => cfg.callback({ access_token: "test" }),
        }),
        hasGrantedAllScopes: () => true,
      },
    },
  };
  const google = new adapters.Google();
  await google.connect();
  assert.equal(google.token, "test");
  let listen, params;
  globalThis.location = new URL("https://asaad56.github.io/cloudhub/");
  globalThis.addEventListener = (type, fn) => (listen = fn);
  globalThis.removeEventListener = () => {};
  globalThis.window = {
    open: (url) => {
      params = new URL(url).searchParams;
      const w = { close() {} };
      queueMicrotask(() => {
        for (const origin of ["https://foreign.test", location.origin])
          listen({
            origin,
            source: w,
            data: { state: params.get("state"), code: origin },
          });
      });
      return w;
    },
  };
  const calls = mock({ access_token: "short" });
  const db = new adapters.Dropbox();
  await db.connect();
  const form = calls[0].body;
  assert.equal(form.get("code"), location.origin);
  assert.equal(
    await pkce(form.get("code_verifier")),
    params.get("code_challenge"),
  );
  assert.equal(form.has("client_secret"), false);
  assert.equal(db.token, "short");
  for (const k of [
    "google",
    "location",
    "addEventListener",
    "removeEventListener",
    "window",
  ])
    delete globalThis[k];
});
