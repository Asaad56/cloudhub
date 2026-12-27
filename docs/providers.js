import { googleId, dropboxKey, helper } from "./config.js";
export const enc = encodeURIComponent;
const id = () => crypto.randomUUID();
const equal = (a, b) => a.toLowerCase() === b.toLowerCase();
export function valid(name) {
  if (
    !name.trim() ||
    name === "." ||
    name === ".." ||
    /[\/\\\x00-\x1f\x7f]/.test(name)
  )
    throw Error("Use a name without slashes or control characters.");
  return name;
}
export async function put(
  provider,
  parent,
  name,
  blob,
  confirmReplace,
  edited,
) {
  valid(name);
  let matches = (await provider.list(parent)).filter((x) =>
    equal(x.name, name),
  );
  if (matches.length > 1 || matches.some((x) => x.dir || x.native))
    throw Error("Ambiguous or reserved name. Choose a different name.");
  let old = matches[0];
  if (
    edited &&
    (!old || old.id !== edited.id || edited.version !== old.version)
  )
    throw Error("File changed. Reopen it before editing.");
  if (
    old &&
    !confirmReplace(
      "Overwrite “" +
        old.name +
        "” on " +
        provider.name +
        "? " +
        provider.replace,
    )
  )
    return false;
  await provider.write(parent, old?.name ?? name, blob, old);
  return true;
}
class Provider {
  constructor(
    name,
    warning,
    replace = "The previous contents may be lost permanently.",
  ) {
    Object.assign(this, { name, warning, replace, online: false });
  }
  async request(url, options = {}) {
    let r = await fetch(url, {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      ...options,
    });
    if (!r.ok)
      throw Error(
        this.name +
          " • " +
          r.status +
          " " +
          ({
            401: "Session expired. Disconnect and reconnect.",
            403: "Check access permissions and quota.",
            409: "Conflict. Refresh the folder.",
            412: "File changed. Refresh the folder.",
            429: "Too many requests. Try again later.",
          }[r.status] || "Request failed. Refresh and check the folder."),
      );
    return r;
  }
  async disconnect() {
    this.token = null;
  }
}
export class Demo extends Provider {
  constructor() {
    super(
      "Demo drive",
      "Permanently removes this item and its contents from the demo.",
    );
  }
  async connect() {
    this.data = new Map();
    const folder = await this.mkdir(null, "Projects");
    await this.mkdir(null, "Photos");
    await this.write(
      folder,
      "Ideas.txt",
      new Blob(["A place to collect ideas."]),
    );
    await this.write(
      null,
      "Welcome.txt",
      new Blob([
        "Welcome to CloudHub!\n\nTry editing this note, uploading a photo or creating a folder.\nDemo changes disappear on reload or disconnect.",
      ]),
    );
    await this.write(
      null,
      "Travel budget.csv",
      new Blob(["Item,INR\nTrain,850\nStay,2400\nMeals,600"]),
    );
  }
  async disconnect() {
    this.data.clear();
  }
  async quota() {
    return {
      used: [...this.data.values()].reduce((s, x) => s + x.size, 0),
      total: 1024 ** 3,
    };
  }
  async list(parent) {
    return [...this.data.values()].filter((x) => x.parent === parent);
  }
  async mkdir(parent, name) {
    return this.write(parent, name, null);
  }
  async write(parent, name, blob, old) {
    const key = old?.id ?? id();
    this.data.set(key, {
      parent,
      name,
      blob,
      id: key,
      dir: !blob,
      size: blob?.size || 0,
      version: id(),
    });
    return key;
  }
  async read(x) {
    return x.blob;
  }
  async rename(x, name) {
    x.name = name;
  }
  async remove(x) {
    for (const child of await this.list(x.id)) await this.remove(child);
    this.data.delete(x.id);
  }
}
const drive = "https://www.googleapis.com/drive/v3",
  upload = "https://www.googleapis.com/upload/drive/v3/files";
const folder = "application/vnd.google-apps.folder";
export class Google extends Provider {
  constructor() {
    super(
      "Google Drive",
      "Moves this item and its contents to Google Drive trash.",
    );
  }
  async connect() {
    if (!googleId) throw Error("Add your Google client ID in config.js first.");
    if (!globalThis.google?.accounts?.oauth2)
      throw Error(
        "Google sign-in is unavailable. Check your connection or content blocker.",
      );
    const scope = "https://www.googleapis.com/auth/drive";
    this.token = await new Promise((resolve, reject) => {
      const fail = () =>
        reject(Error("Google sign-in cancelled or permission denied."));
      google.accounts.oauth2
        .initTokenClient({
          client_id: googleId,
          scope,
          callback: (r) =>
            r.access_token &&
            google.accounts.oauth2.hasGrantedAllScopes(r, scope)
              ? resolve(r.access_token)
              : fail(),
          error_callback: fail,
        })
        .requestAccessToken({ prompt: "select_account" });
    });
  }
  async disconnect() {
    if (this.token)
      globalThis.google?.accounts.oauth2.revoke(this.token, () => {});
    this.token = null;
  }
  call(url, method = "GET", body) {
    if (body && !(body instanceof Blob))
      body = new Blob([JSON.stringify(body)], { type: "application/json" });
    return this.request(url, {
      method,
      body,
      headers: { Authorization: "Bearer " + this.token },
    });
  }
  async quota() {
    let { storageQuota: q } = await (
      await this.call(drive + "/about?fields=storageQuota")
    ).json();
    return { used: +q.usage, total: +q.limit || null };
  }
  async list(p) {
    let rows = [],
      pageToken = "";
    do {
      let query = new URLSearchParams({
        q: "'" + (p || "root") + "' in parents and trashed = false",
        fields: "nextPageToken,files(id,name,mimeType,size,version)",
        pageSize: 1000,
        ...(pageToken ? { pageToken } : {}),
      });
      let r = await (await this.call(drive + "/files?" + query)).json();
      for (let x of r.files)
        rows.push({
          ...x,
          dir: x.mimeType === folder,
          size: Number(x.size),
          native:
            x.mimeType.startsWith("application/vnd.google-apps.") &&
            x.mimeType !== folder,
        });
      pageToken = r.nextPageToken;
    } while (pageToken);
    return rows;
  }
  url(x) {
    return drive + "/files/" + enc(x.id);
  }
  read(x) {
    return this.call(this.url(x) + "?alt=media").then((r) => r.blob());
  }
  mkdir(p, name) {
    return this.call(drive + "/files", "POST", {
      name,
      mimeType: folder,
      parents: [p || "root"],
    });
  }
  rename(x, name) {
    return this.call(this.url(x), "PATCH", { name });
  }
  remove(x) {
    return this.call(this.url(x), "PATCH", { trashed: true });
  }
  write(p, name, b, old) {
    if (old)
      return this.call(
        upload + "/" + enc(old.id) + "?uploadType=media",
        "PATCH",
        b,
      );
    const boundary = "hub" + id(),
      nl = "\r\n";
    const body = new Blob(
      [
        "--" +
          boundary +
          nl +
          "Content-Type: application/json; charset=UTF-8" +
          nl +
          nl,
        JSON.stringify({ name, parents: [p || "root"] }),
        nl +
          "--" +
          boundary +
          nl +
          "Content-Type: " +
          (b.type || "application/octet-stream") +
          nl +
          nl,
        b,
        nl + "--" + boundary + "--" + nl,
      ],
      { type: "multipart/related; boundary=" + boundary },
    );
    return this.call(upload + "?uploadType=multipart", "POST", body);
  }
}
function popup(url, origin, state) {
  const w = window.open(url, "_blank", "popup,width=540,height=700");
  if (!w) throw Error("Allow pop-ups and retry.");
  return new Promise((resolve, reject) => {
    function end() {
      clearInterval(check);
      removeEventListener("message", receive);
      w.close();
    }
    function receive(e) {
      if (e.origin !== origin || e.source !== w || e.data?.state !== state)
        return;
      if (origin === helper && e.data.ready) {
        w.postMessage({ state, approved: true }, origin);
        return;
      }
      end();
      if (e.data.error) reject(Error("Sign-in declined."));
      else resolve(e.data);
    }
    addEventListener("message", receive);
    let start = Date.now();
    const check = setInterval(() => {
      if (w.closed || Date.now() - start > 300000) {
        end();
        reject(Error("Sign-in closed or timed out."));
      }
    }, 500);
  });
}
const b64 = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
export async function pkce(verifier) {
  return b64(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
}
const api = "https://api.dropboxapi.com",
  content = "https://content.dropboxapi.com";
const path = (p, name) => (p || "") + "/" + name;
export class Dropbox extends Provider {
  constructor() {
    super(
      "Dropbox",
      "Moves the item and its contents to deleted files. Recovery is time-limited.",
    );
  }
  async connect() {
    if (!dropboxKey)
      throw Error("Add your Dropbox app key in config.js first.");
    let state = id(),
      verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
    let params = {
      client_id: dropboxKey,
      redirect_uri: new URL("callback.html", location.href).href,
    };
    const challenge = await pkce(verifier);
    let { code } = await popup(
      "https://www.dropbox.com/oauth2/authorize?" +
        new URLSearchParams({
          ...params,
          state,
          response_type: "code",
          code_challenge_method: "S256",
          code_challenge: challenge,
          token_access_type: "online",
        }),
      location.origin,
      state,
    );
    const token = await (
      await this.request(api + "/oauth2/token", {
        method: "POST",
        body: new URLSearchParams({
          ...params,
          code,
          grant_type: "authorization_code",
          code_verifier: verifier,
        }),
      })
    ).json();
    this.token = token.access_token;
  }
  async call(route, args = null, data) {
    const headers = { Authorization: "Bearer " + this.token };
    if (data !== undefined) {
      headers["Dropbox-API-Arg"] = JSON.stringify(args).replace(
        /[^\x20-\x7e]/g,
        (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
      );
      if (data) headers["Content-Type"] = "application/octet-stream";
      return this.request(content + "/2/files/" + route, {
        method: "POST",
        headers,
        body: data,
      });
    }
    headers["Content-Type"] = "application/json";
    const r = await this.request(api + "/2/" + route, {
      method: "POST",
      headers,
      body: JSON.stringify(args),
    });
    return route === "auth/token/revoke" ? null : r.json();
  }
  async disconnect() {
    try {
      if (this.token) await this.call("auth/token/revoke");
    } finally {
      this.token = null;
    }
  }
  async quota() {
    const q = await this.call("users/get_space_usage");
    return { used: q.used, total: q.allocation.allocated };
  }
  async list(p) {
    let result = [],
      r = await this.call("files/list_folder", { path: p || "" });
    while (true) {
      for (let x of r.entries)
        result.push({
          id: x.path_display,
          name: x.name,
          size: x.size,
          version: x.rev,
          dir: x[".tag"] === "folder",
        });
      if (!r.has_more) return result;
      r = await this.call("files/list_folder/continue", { cursor: r.cursor });
    }
  }
  mkdir(p, name) {
    return this.call("files/create_folder_v2", { path: path(p, name) });
  }
  read(x) {
    return this.call("download", { path: x.id }, null).then((r) => r.blob());
  }
  write(p, name, b, old) {
    return this.call(
      "upload",
      {
        path: path(p, name),
        mode: old ? { ".tag": "update", update: old.version } : "add",
        strict_conflict: true,
      },
      b,
    );
  }
  rename(x, name, p) {
    return this.call("files/move_v2", {
      from_path: x.id,
      to_path: path(p, name),
    });
  }
  remove(x) {
    return this.call("files/delete_v2", { path: x.id });
  }
}
function login(kind) {
  if (!helper || new URL(helper).origin !== helper)
    throw Error(
      "Set up the sign-in Worker and its exact origin in config.js and index.html first.",
    );
  let state = id();
  return popup(helper + "/#" + kind + ":" + state, helper, state);
}
export class Mega extends Provider {
  constructor() {
    super(
      "MEGA",
      "Moves this item and its contents to the Rubbish Bin.",
      "Uploads a new file first, then moves the original to the Rubbish Bin. Links may change.",
    );
  }
  async connect() {
    const { session } = await login("mega");
    const { Storage } = await import("./vendor/megajs-1.3.10.mjs");
    this.store = Storage.fromJSON({
      ...session,
      options: { keepalive: false },
    });
    await this.store.ready;
  }
  async disconnect() {
    const s = this.store;
    this.store = null;
    await s?.close();
  }
  async quota() {
    let q = await this.store.getAccountInfo();
    return { used: q.spaceUsed, total: q.spaceTotal };
  }
  node(p) {
    const n = p ? this.store.files[p] : this.store.root;
    if (!n) throw Error("Item no longer available.");
    return n;
  }
  async list(p) {
    this.store.files = {};
    await this.store.reload(true);
    return (this.node(p).children || []).map((x) => ({
      id: x.nodeId,
      name: x.name || "Unnamed",
      size: x.size,
      dir: x.directory,
      version: x.nodeId,
    }));
  }
  mkdir(p, name) {
    return this.node(p).mkdir(name);
  }
  async read(x) {
    return new Blob([
      await this.node(x.id).downloadBuffer({ forceHttps: true }),
    ]);
  }
  async write(p, name, b, old) {
    const file = await this.node(p).upload(
      { name, forceHttps: true, size: b.size },
      b.size ? new Uint8Array(await b.arrayBuffer()) : undefined,
    ).complete;
    if (old && file?.nodeId && file.nodeId !== old.id) await this.remove(old);
  }
  rename(x, name) {
    return this.node(x.id).rename(name);
  }
  remove(x) {
    return this.node(x.id).delete(false);
  }
}
const safePath = (s) =>
  s
    .split("/")
    .map((segment) => (segment ? enc(valid(segment)) : ""))
    .join("/");
export class Blomp extends Provider {
  constructor() {
    super(
      "Blomp",
      "Permanently deletes the item and all nested objects. No trash.",
    );
  }
  async connect() {
    let { token, base } = await login("blomp");
    this.token = token;
    this.base = base;
  }
  async disconnect() {
    this.base = null;
    this.token = null;
  }
  call(method, key = "", body, headers = {}, query = "") {
    return this.request(
      helper + "/swift" + (key ? "/" + safePath(key) : "") + query,
      {
        method,
        headers: {
          "X-Auth-Token": this.token,
          "X-Container": this.base,
          ...headers,
        },
        body,
      },
    );
  }
  async quota() {
    const h = (await this.call("HEAD")).headers;
    return {
      used: h.has("x-container-bytes-used")
        ? Number(h.get("x-container-bytes-used"))
        : null,
      total: Number(h.get("x-container-meta-quota-bytes")) || null,
    };
  }
  async list(p, recursive = false) {
    const prefix = p || "",
      items = new Map();
    let marker = "";
    for (;;) {
      const query = new URLSearchParams({
        prefix,
        marker,
        format: "json",
        limit: 1000,
        ...(recursive ? {} : { delimiter: "/" }),
      });
      const r = await this.call("GET", "", undefined, {}, "?" + query);
      if (r.status === 204) break;
      const rows = await r.json();
      if (!rows.length) break;
      for (const v of rows) {
        const key = v.subdir || v.name;
        if (!key.startsWith(prefix)) throw Error("Unexpected storage path.");
        if (!recursive && key === prefix) continue;
        const dir =
          key.endsWith("/") || v.content_type === "application/directory";
        const ident = dir && !recursive ? key.replace(/\/?$/, "/") : key;
        if (!v.subdir || !items.has(ident))
          items.set(ident, {
            id: ident,
            raw: v.name,
            name: key.slice(prefix.length).replace(/\/$/, ""),
            dir,
            size: v.bytes,
            version: v.hash,
            mime: v.content_type,
          });
      }
      const next = rows.at(-1).name || rows.at(-1).subdir;
      if (!next || marker === next) throw Error("Storage pagination stalled.");
      marker = next;
    }
    return [...items.values()];
  }
  mkdir(p, name) {
    return this.write(
      p,
      name + "/",
      new Blob([], { type: "application/directory" }),
    );
  }
  read(x) {
    return this.call(
      "GET",
      x.raw || x.id,
      undefined,
      x.version ? { "If-Match": x.version } : {},
    ).then((r) => r.blob());
  }
  write(p, name, b, old) {
    return this.call("PUT", (p || "") + name, b, {
      "Content-Type": b.type || "application/octet-stream",
      ...(old ? { "If-Match": old.version } : { "If-None-Match": "*" }),
    });
  }
  async objects(x) {
    if (!x.dir) return [x];
    const rows = await this.list(x.id, true);
    if (x.raw && x.raw !== x.id) rows.push({ ...x, id: x.raw });
    return rows;
  }
  async rename(x, name, p) {
    const rows = await this.objects(x);
    for (const row of rows) {
      if (row.size > 95000000)
        throw Error(
          "Object too large for a browser rename. Originals retained.",
        );
      const blob = await this.read(row);
      const target = name + row.id.slice(x.id.replace(/\/$/, "").length);
      const result = await this.write(
        p,
        target,
        new Blob([blob], { type: row.mime }),
      );
      if (
        !row.version ||
        result.headers.get("etag")?.replaceAll('"', "") !==
          row.version.replaceAll('"', "")
      )
        throw Error("Could not verify copy. Originals retained.");
    }
    await this.erase(rows);
  }
  async erase(rows) {
    for (const r of rows.reverse())
      await this.call("DELETE", r.raw || r.id, undefined, {
        "If-Match": r.version,
      });
  }
  async remove(x) {
    await this.erase(await this.objects(x));
  }
}
