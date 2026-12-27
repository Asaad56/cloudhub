// One-time optional deployment for the requested account. No credentials in files.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const owner = "asaad56",
  repo = "cloudhub",
  path = "repos/" + owner + "/" + repo;
const files = [
  "README.md",
  "package.json",
  "publish.mjs",
  "docs/.nojekyll",
  "docs/index.html",
  "docs/app.js",
  "docs/providers.js",
  "docs/config.js",
  "docs/style.css",
  "docs/callback.html",
  "docs/callback.js",
  "docs/vendor/MEGAJS-LICENSE.txt",
  "docs/vendor/megajs-1.3.10.mjs",
  "worker/worker.js",
  "worker/wrangler.toml",
  "worker/public/index.html",
  "worker/public/login.js",
  "worker/public/login.css",
  "worker/public/megajs-1.3.10.mjs",
  "tests/browser.py",
  "tests/providers.test.js",
];
const tree = files.map((path) => ({
  path,
  mode: "100644",
  type: "blob",
  content: readFileSync(path, "utf8"),
}));
function api(endpoint, body, method = "POST") {
  const args = ["api", "--hostname", "github.com", endpoint];
  if (body) args.push("-X", method, "--input", "-");
  const raw = execFileSync("gh", args, {
    input: JSON.stringify(body),
    encoding: "utf8",
    maxBuffer: 5000000,
  });
  return raw ? JSON.parse(raw) : null;
}
if (process.argv[2] !== "--publish") {
  console.log(
    "Checked " +
      tree.length +
      " release files. Run node publish.mjs --publish to create public asaad56/cloudhub and enable Pages.",
  );
  process.exit(0);
}
if (api("user").login.toLowerCase() !== owner)
  throw Error("Sign into GitHub CLI as " + owner);
const created = api("user/repos", {
  name: repo,
  private: false,
  auto_init: true,
  description: "CloudHub personal cloud dashboard",
});
if (created.full_name.toLowerCase() !== owner + "/" + repo || created.private)
  throw Error("Unexpected repository");
const branch = created.default_branch;
let parent;
for (let i = 0; i < 10 && !parent; i++) {
  await new Promise((r) => setTimeout(r, 1500));
  try {
    parent = api(path + "/git/ref/heads/" + branch).object.sha;
  } catch {}
}
if (!parent)
  throw Error(
    "Repository created but initialization took too long. Upload manually using README.md.",
  );
const next = api(path + "/git/trees", { tree });
const commit = api(path + "/git/commits", {
  message: "Add CloudHub dashboard, sign-in helper and tests",
  tree: next.sha,
  parents: [parent],
});
api(
  path + "/git/refs/heads/" + branch,
  { sha: commit.sha, force: false },
  "PATCH",
);
api(path + "/pages", { source: { branch, path: "/docs" } });
console.log(
  "Pages requested. Watch the Actions tab at https://github.com/asaad56/cloudhub/actions",
);
