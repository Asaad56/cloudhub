import { Google, Dropbox, Mega, Blomp, Demo, put, valid } from "./providers.js";
import { googleId } from "./config.js";
const $ = (s) => document.querySelector(s);
const accounts = [
  new Demo(),
  new Google(),
  new Dropbox(),
  new Mega(),
  new Blomp(),
];
const dialog = $("dialog"),
  viewer = $("#viewer"),
  controls = $("#controls"),
  filter = $("#filter");
let active = accounts[0],
  trail = [],
  items = [],
  busy = false,
  objectURL,
  editor;
const parent = () => trail.at(-1)?.id ?? null;
const el = (tag, text, cls = "") => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  e.className = cls;
  return e;
};
const button = (label, fn, cls) => {
  const b = el("button", label, cls);
  b.onclick = fn;
  return b;
};
function icon(name, cls = "") {
  const ns = "http://www.w3.org/2000/svg",
    svg = document.createElementNS(ns, "svg"),
    use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#" + name);
  svg.append(use);
  svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
function size(n) {
  if (n === null || !Number.isFinite(n)) return "Unknown";
  let unit = 0;
  while (n >= 1024 && unit < 4) {
    n /= 1024;
    unit++;
  }
  return Number(n.toFixed(1)) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][unit];
}
function message(s, error = false) {
  $("#notice").textContent = s;
  $("#notice").className = error ? "error" : "";
}
async function run(fn) {
  if (busy) return;
  busy = true;
  message("Working…");
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    await fn();
    if ($("#notice").textContent === "Working…") message("");
  } catch (e) {
    message(e.message || "Request failed. Refresh and try again.", true);
    if (dialog.open) alert($("#notice").textContent);
  } finally {
    busy = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}
function panel() {
  $("#accounts").replaceChildren(
    ...accounts.map((a, i) => {
      let b = button(a.name, () =>
        run(async () => {
          active = a;
          trail = [];
          filter.value = "";
          await refresh();
        }),
      );
      b.prepend(
        i
          ? el(
              "span",
              ["", "G", "◆", "M", "B"][i],
              "badge " + a.name.split(" ")[0].toLowerCase(),
            )
          : icon("drive"),
      );
      b.append(el("span", "", "dot" + (a.online ? " on" : "")));
      b.setAttribute("aria-current", String(a === active));
      b.setAttribute("aria-label", a.name);
      b.title = a.online ? "Connected" : "Disconnected";
      return b;
    }),
  );
  $("h1").textContent = active.name;
  $("#state").textContent = active.online ? "Connected" : "Not connected";
  $("#connect").textContent = active.online ? "Disconnect" : "Connect";
  $("#quota").textContent = active.online
    ? "Checking storage…"
    : "Connect to browse files";
  $("progress").hidden = true;
  $("#files").hidden = !active.online;
  filter.disabled = !active.online;
}
async function refresh() {
  panel();
  items = [];
  render();
  if (!active.online) {
    message(
      active instanceof Mega
        ? "Experimental • MEGAJS is unofficial and abandoned. Use a test account."
        : active instanceof Blomp
          ? "Connect only through your own Worker. It receives your Blomp password."
          : "",
    );
    return;
  }
  message(
    active instanceof Demo
      ? "Demo files stay in this tab until you reload or disconnect."
      : "",
  );
  try {
    const { used, total } = await active.quota();
    $("#quota").textContent = size(used) + " used • " + size(total) + " total";
    if (total && used != null) {
      $("progress").hidden = false;
      $("progress").value = used / total;
    }
  } catch {
    $("#quota").textContent = "Storage details unavailable";
  }
  items = await active.list(parent());
  render();
}
function render() {
  let nav = $("#crumbs");
  nav.replaceChildren();
  [{ name: "My files" }, ...trail].forEach((x, i) => {
    if (i) nav.append("›");
    nav.append(
      button(x.name, () =>
        run(() => {
          trail = trail.slice(0, i);
          filter.value = "";
          return refresh();
        }),
      ),
    );
  });
  const list = $("#rows");
  list.replaceChildren();
  const rows = items
    .filter((x) => x.name.toLowerCase().includes(filter.value.toLowerCase()))
    .sort(
      (a, b) =>
        Number(!!b.dir) - Number(!!a.dir) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  for (let x of rows) {
    const row = el("div", undefined, "row"),
      name = button(x.name, () =>
        run(() => {
          if (!x.dir) return show(x, true);
          trail.push(x);
          filter.value = "";
          return refresh();
        }),
      );
    name.prepend(
      icon(
        x.dir ? "folder" : "file",
        x.dir ? "folder" : ext(x) === "csv" ? "csv" : "",
      ),
    );
    const more = button("•••", () => run(() => show(x, false)));
    more.setAttribute("aria-label", "Actions for " + x.name);
    row.append(name, el("span", x.dir ? "—" : size(x.size)), more);
    list.append(row);
  }
  if (!rows.length)
    list.append(
      el(
        "div",
        filter.value ? "No matching names" : "This folder is empty",
        "empty",
      ),
    );
}
$("#connect").onclick = () =>
  run(async () => {
    if (active.online) {
      if (
        active instanceof Demo &&
        !confirm("Disconnect and permanently discard all demo changes?")
      )
        return;
      active.online = false;
      trail = [];
      items = [];
      try {
        await active.disconnect();
      } finally {
        await refresh();
      }
    } else {
      await active.connect();
      active.online = true;
      await refresh();
    }
  });
$("#theme").onclick = () => {
  const root = document.documentElement;
  root.className = (
    root.className
      ? root.className === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches
  )
    ? "light"
    : "dark";
};
$("#refresh").onclick = () => run(refresh);
filter.oninput = render;
async function unique(name) {
  valid(name);
  if (
    (await active.list(parent())).some(
      (x) => x.name.toLowerCase() === name.toLowerCase(),
    )
  )
    throw Error("That name is taken. Choose another.");
}
$("#folderBtn").onclick = () =>
  run(async () => {
    let name = prompt("Folder name");
    if (name === null) return;
    await unique(name);
    await active.mkdir(parent(), name);
    await refresh();
  });
$("#textBtn").onclick = () =>
  run(async () => {
    let name = prompt("Text file name", "Untitled.txt");
    if (name === null) return;
    if (!textTypes.has(ext({ name }))) name += ".txt";
    await unique(name);
    edit({ name }, "", false, true);
  });
const limit = 95000000;
async function upload(files) {
  if (!active.online || dialog.open) return;
  for (const f of files) {
    if (f.size > limit) throw Error("The upload limit is 95 MB per file.");
    message("Uploading " + f.name + "…");
    if (await put(active, parent(), f.name, f, (s) => confirm(s)))
      await refresh();
    else message("Upload cancelled.");
  }
}
$("#upload").onclick = () => $("#picker").click();
$("#picker").onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  run(() => upload(files));
};
window.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add("drag");
};
window.ondragleave = () => document.body.classList.remove("drag");
window.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove("drag");
  const files = [...e.dataTransfer.files];
  if (!busy) run(() => upload(files));
};
function close(force = false) {
  if (
    !force &&
    editor &&
    editor.value !== editor.defaultValue &&
    !confirm("Discard unsaved changes?")
  )
    return false;
  dialog.close();
  viewer.replaceChildren();
  controls.replaceChildren();
  editor = null;
  if (objectURL) URL.revokeObjectURL(objectURL);
  objectURL = null;
  return true;
}
$("#close").onclick = () => {
  if (!busy) close();
};
dialog.oncancel = (e) => {
  e.preventDefault();
  if (!busy) close();
};
function open(x) {
  $("#title").textContent = x.name;
  dialog.showModal();
}
const ext = (x) => x.name.split(".").pop().toLowerCase();
const textTypes = new Set(
  "txt md csv json log xml html css js mjs yaml yml ini tsv py sql".split(" "),
);
const types = new Map(
  Object.entries({
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    avif: "image/avif",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    m4a: "audio/mp4",
    ogg: "audio/ogg",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    pdf: "application/pdf",
  }),
);
function edit(x, raw, bom = false, fresh = false) {
  open(x);
  editor = el("textarea");
  editor.setAttribute("aria-label", "File contents");
  editor.defaultValue = raw.replaceAll("\r\n", "\n");
  viewer.append(editor);
  controls.append(
    button(
      "Save",
      () =>
        run(async () => {
          const data =
            (bom ? "\ufeff" : "") +
            (raw.includes("\r\n")
              ? editor.value.replaceAll("\n", "\r\n")
              : editor.value);
          if (
            await put(
              active,
              parent(),
              x.name,
              new Blob([data], {
                type: x.mimeType || x.mime || "text/plain;charset=utf-8",
              }),
              (s) => confirm(s),
              fresh ? null : x,
            )
          ) {
            close(true);
            await refresh();
            message("Saved " + x.name);
          }
        }),
      "primary",
    ),
  );
  editor.focus();
}
async function show(x, preview) {
  const type = types.get(ext(x)),
    text = textTypes.has(ext(x));
  let blob,
    info = "";
  if (x.native)
    info = "Google-native items and shortcuts must be opened in Drive.";
  else if (preview && !x.dir) {
    if (!type && !text) info = "No preview for this file type.";
    else if (x.size > (text ? 2000000 : limit))
      info = "Too large for preview. Download to open.";
    else {
      blob = await active.read(x);
      if (text) {
        if (blob.size > 2000000) throw Error("Text editor limit is 2 MB.");
        const bytes = new Uint8Array(await blob.arrayBuffer());
        try {
          let raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          if (raw.includes("\0")) throw Error();
          edit(
            x,
            raw,
            bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191,
          );
        } catch {
          info = "Only UTF-8 text can be edited.";
        }
      } else {
        const tag =
          type === "application/pdf"
            ? "iframe"
            : type.startsWith("image")
              ? "img"
              : type.split("/")[0];
        if (tag === "iframe" && (await blob.slice(0, 5).text()) !== "%PDF-")
          throw Error("Invalid PDF header.");
        let media = el(tag);
        media.title = x.name;
        media.controls = true;
        media.alt = x.name;
        objectURL = URL.createObjectURL(new Blob([blob], { type }));
        media.src = objectURL;
        viewer.append(media);
        if (tag === "iframe")
          info = "If your browser cannot display PDFs, use Download.";
      }
    }
  }
  if (!dialog.open) open(x);
  if (info) viewer.append(el("p", info));
  if (!x.dir && !x.native)
    controls.append(
      button("Download", () =>
        run(async () => {
          const file = blob || (await active.read(x));
          const a = el("a");
          a.href = URL.createObjectURL(
            new Blob([file], { type: "application/octet-stream" }),
          );
          a.download = x.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }),
      ),
    );
  controls.append(
    button("Rename", () =>
      run(async () => {
        const name = prompt("New name", x.name);
        if (name === null || name === x.name) return;
        await unique(name);
        if (
          active instanceof Blomp &&
          !confirm(
            "Copy to the new name and permanently delete originals after verification? A failure can leave partial copies.",
          )
        )
          return;
        if (!close()) return;
        await active.rename(x, name, parent());
        await refresh();
      }),
    ),
    button(
      "Delete",
      () =>
        run(async () => {
          if (
            !confirm(
              "Delete “" +
                x.name +
                "” from " +
                active.name +
                "? " +
                active.warning,
            ) ||
            !close()
          )
            return;
          await active.remove(x);
          await refresh();
        }),
      "danger",
    ),
  );
}
if (googleId) {
  const script = el("script");
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  document.head.append(script);
}
await run(async () => {
  await active.connect();
  active.online = true;
  await refresh();
});
