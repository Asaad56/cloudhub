const q = new URLSearchParams(location.search);
history.replaceState(null, "", location.pathname);
window.opener?.postMessage(
  {
    state: q.get("state"),
    code: q.get("code"),
    error: q.get("error") || !q.get("code"),
  },
  location.origin,
);
