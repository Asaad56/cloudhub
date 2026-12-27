const [kind, state] = location.hash.slice(1).split(":");
const site = await (await fetch("/site")).text();
const form = document.querySelector("form"),
  status = document.querySelector("[role=status]"),
  mega = kind === "mega";
history.replaceState(null, "", "/");
if (!opener || !state || !["mega", "blomp"].includes(kind))
  throw Error("Open from CloudHub.");
document.querySelector("h1").textContent =
  "Connect " + (mega ? "MEGA" : "Blomp");
document.querySelector("#info").textContent =
  "Share a session with " +
  site +
  " only if you own and trust that site and this Worker. " +
  (mega
    ? "Experimental. The abandoned MEGAJS library handles your credentials in this browser and shares a session key."
    : "This Worker receives your password and sends it to Blomp over HTTPS.");
document.querySelector("#second").hidden = !mega;
status.textContent =
  "Checking the CloudHub window. If this stays open, verify SITE_ORIGIN.";
await new Promise((resolve) => {
  function check(e) {
    if (
      e.source === opener &&
      e.origin === site &&
      e.data?.approved &&
      e.data.state === state
    ) {
      removeEventListener("message", check);
      resolve();
    }
  }
  addEventListener("message", check);
  opener.postMessage({ state, ready: true }, site);
});
status.textContent = "";
form.hidden = false;
form.onsubmit = async (e) => {
  e.preventDefault();
  let [user, pass, otp, button] = form.elements;
  const email = user.value.trim(),
    password = pass.value,
    secondFactorCode = otp.value.trim();
  form.reset();
  button.disabled = true;
  status.textContent = "Signing in…";
  try {
    let data;
    if (mega) {
      const { Storage } = await import("./megajs-1.3.10.mjs");
      const storage = await new Storage({
        email,
        password,
        secondFactorCode,
        autoload: false,
        keepalive: false,
      }).ready;
      const { key, sid, name, user } = storage.toJSON();
      data = { session: { key, sid, name, user } };
    } else {
      const r = await fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (r.status === 409) {
        status.textContent =
          "Unlisted Swift host. Verify with Blomp before adding to STORAGE_HOSTS: " +
          (await r.text());
        return;
      }
      if (!r.ok) throw Error();
      data = await r.json();
    }
    opener.postMessage({ state, ...data }, site);
    status.textContent =
      "Returning to CloudHub. If this stays open, check SITE_ORIGIN.";
  } catch {
    status.textContent =
      "Connection failed. Check credentials, host settings and connectivity.";
  } finally {
    button.disabled = false;
  }
};
