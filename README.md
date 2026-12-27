# CloudHub

A personal, static file manager. The dashboard lives in **docs/**. Open one account per provider at a time and switch between them. Demo drive starts automatically. No build, framework, paid plan, trial, database or personal server is required.

## Before you connect

- The planned Pages address is **https://asaad56.github.io/cloudhub/**. Use it only after you have verified the repository and deployment. Treat all scripts on your GitHub Pages origin as trusted code. Other projects under that hostname share its origin. Keep that account and the Worker account secure.
- Demo data and connected sessions are held in memory. Reloading clears the tab. Disconnect before leaving a shared device. Closing a tab does not revoke remote tokens. Google disconnect requests revocation, Dropbox revokes its short-lived token, MEGA requests logout, and Blomp forgets the token locally until it expires. Review connected apps or sessions at each provider if needed.
- Public config contains only a Google **client ID**, a Dropbox **app key**, and your Worker **origin**. Keep secrets, passwords, authorization codes and tokens out of files, commits, screenshots and browser storage. Separate registrations are required once. Approve new sessions per device and reconnect on expiry.
- GitHub advises against handling passwords on Pages. Use the dedicated sign-in window on your own Worker for Blomp and MEGA. **Blomp credentials and file traffic pass through your Worker and Cloudflare**. MEGA credentials are handled in that window by MEGAJS and the browser sends login requests to MEGA directly. The dashboard receives a sensitive session key. MEGAJS is unofficial and [abandoned](https://mega.js.org/). Use a test account and keep independent backups.
- The personal free quotas and API policies may change. Stay on free tiers and decline billing or trial offers. Stop if a provider requires a paid upgrade. Use small disposable files to test before relying on a connection.

## 1 · Start the demo

If already deployed, open your Pages URL. Otherwise, unzip CloudHub.zip and open the folder containing this README. On Windows, click the File Explorer address bar, type **powershell** and press Enter. With [Python 3](https://www.python.org/downloads/) installed, run

    py -m http.server 8000 --bind 127.0.0.1 --directory docs

Open [the local dashboard](http://127.0.0.1:8000/). Press Ctrl+C in the terminal when finished. On macOS or Linux use python3 instead of py. This optional static preview serves files only. Double-clicking index.html will fail in many browsers because of ES module restrictions.

Try Projects → Ideas.txt → Save. Click a folder to enter, use the breadcrumb to return, and select ••• for actions. Search filters the current folder. Upload accepts several files, or drag files onto the page. The moon switches the system theme for this tab. On narrow screens swipe the account row horizontally. Demo drive resets after a refresh of the browser tab.

## 2 · Publish to GitHub Pages

**If the repository already exists**, check its Settings → Pages and Actions first. Skip creation. Do not overwrite another project.

### Option A · One-time publishing command for asaad56

1. Install [Node.js 22 or newer](https://nodejs.org/) and [GitHub CLI](https://cli.github.com/). Reopen PowerShell in the extracted CloudHub folder.
2. Run **gh auth login**. Choose GitHub.com and browser login. Sign in as **asaad56**. GitHub CLI handles credentials. Do not put them in the project.
3. Run **node publish.mjs** to check the release files. Review config.js and the file list in publish.mjs. Everything on that list becomes public.
4. Run **node publish.mjs --publish** once. It creates a new public asaad56/cloudhub repository with an initial commit, adds only the release files, then requests Pages from /docs. It stops if the account differs or the repository already exists. This is an optional publishing utility, never part of the app.
5. Check [Actions](https://github.com/asaad56/cloudhub/actions) and wait for the Pages deployment to succeed. If GitHub rejects the Pages API request, select the source manually below. If creation succeeded but upload failed, use the upload step below.

### Option B · GitHub website

1. Sign in as asaad56. Open [New repository](https://github.com/new). Name it **cloudhub**, select **Public** for free Pages, initialize with a README and create it.
2. Choose Add file → Upload files. Drag the extracted **docs**, **worker** and **tests** folders and the top-level README.md, package.json and publish.mjs into the upload area. Keep the directory structure. Upload only the distributed files, never a local .wrangler directory. Commit to the default branch. The empty docs/.nojekyll file is optional for these filenames.
3. Under Settings → Pages → Build and deployment choose **Deploy from a branch**. Choose the default branch (usually main), select **/docs**, then Save.
4. Wait for the Pages task under Actions to finish. Open the link shown under Pages. The address should end in **/cloudhub/**. Test the demo before configuring accounts.
5. For later configuration changes, open a file on GitHub, click the pencil, edit, and Commit changes. Wait for Pages to redeploy and reload the site. Reload ends active sessions. If you use a different domain or account, change every origin and callback below.

## 3 · Google Drive

1. In [Google Cloud Console](https://console.cloud.google.com/) create a project called CloudHub. Under APIs & Services → Library, enable **Google Drive API**. No service account or API key is needed.
2. Open Google Auth Platform. Under Branding or Get started, add CloudHub and your contact email. Choose External for a personal Gmail account. Under Audience keep it in Testing and add your Google email under Test users.
3. Under Data Access add **https://www.googleapis.com/auth/drive**. This restricted scope grants broad control, including modifications and trash. It is required here to browse existing My Drive files. Personal testing may show an unverified-app warning and organizational policies may block it. Only continue with your own reviewed project. Public distribution may require verification.
4. Under Clients → Create client select **Web application**. Add the authorized JavaScript origin **https://asaad56.github.io** without a path or trailing slash. For local testing add **http://127.0.0.1:8000** if supported. GIS token mode uses a popup. No Google redirect URI is needed.
5. Copy the client ID ending in .apps.googleusercontent.com between the quotes for **googleId** in docs/config.js. Leave the client secret out. Commit, wait for deployment, allow popups and choose Google Drive → Connect.
6. My Drive folders and ordinary uploaded files are supported. Native Docs, Sheets, Slides and shortcuts require Drive for opening or exporting. Shared drive roots are outside this browser. Google storage usage can include Gmail and Photos.

## 4 · Dropbox

1. Visit [Dropbox App Console](https://www.dropbox.com/developers/apps) → Create app. Choose Scoped access, Full Dropbox for browsing existing files, and a unique name. App folder limits the view to the app's own folder.
2. Under Permissions enable **account_info.read**, **files.metadata.read**, **files.metadata.write**, **files.content.read** and **files.content.write**. Submit. Use your own developer account.
3. Under Settings → OAuth 2 → Redirect URIs add **https://asaad56.github.io/cloudhub/callback.html** exactly, including case. For optional local testing register **http://127.0.0.1:8000/callback.html** if accepted.
4. Copy the App key into **dropboxKey** in docs/config.js. Commit, wait, reload, then choose Dropbox → Connect. Authorization uses PKCE S256, a random state and short-lived access. Allow the popup and return to the original tab. No app secret or refresh token is needed.

## 5 · Free Worker for Blomp and the MEGA sign-in window

Blomp's authentication preflight did not return a usable CORS grant during development. The Worker forwards Swift requests only to explicitly allowed HTTPS hosts. Google and Dropbox work without this helper. MEGA uses the helper for an isolated password entry window only.

1. Create a [Cloudflare Free account](https://dash.cloudflare.com/). In Workers & Pages, choose a workers.dev subdomain when prompted. Stay on Workers Free. No custom domain is needed.
2. Install Node.js 22 or newer. In PowerShell at the project root, enter **cd worker**. Check wrangler.toml. **SITE_ORIGIN** must be exactly **https://asaad56.github.io** with no path or trailing slash. Change the Worker name if needed. **STORAGE_HOSTS** is a comma-separated list of verified exact Swift hostnames without spaces. The initial storage.blomp.com entry is a candidate only. Actual Swift hosts depend on Blomp's service catalog.
3. Run each line separately. Wrangler uploads the Worker and static sign-in files. It is a deployment tool only.

       npx wrangler@4 login
       npx wrangler@4 deploy

4. Approve Cloudflare account access in your browser. Copy the resulting HTTPS workers.dev origin, without a final slash. Keep Worker logging, tracing and payload capture disabled.
5. Set **helper** in docs/config.js to the exact Worker origin, for example **https://cloudhub-access.your-subdomain.workers.dev** using your actual subdomain. In docs/index.html find the CSP **connect-src** directive. Add a space and that same origin immediately after **https://*.userstorage.mega.nz** before its semicolon. Keep the rest unchanged. Do not add a wildcard Worker domain. Commit both files, wait and reload.
6. To test locally instead, use **npx wrangler@4 dev --local --ip 127.0.0.1 --port 8787 --var SITE_ORIGIN:http://127.0.0.1:8000** in the worker folder while serving docs on port 8000. Use **http://127.0.0.1:8787** in both local settings only. Restore the production origins before publishing.

### Blomp

Choose Blomp → Connect. Check the address of your own Worker, then enter your exact Blomp email and password. It uses Keystone v2 at https://authenticate.blomp.com/v2.0/tokens with tenant storage and the email as the Swift container. If the catalog reports an unlisted hostname, verify that exact host directly with Blomp support before adding it to STORAGE_HOSTS and redeploying the Worker. Unencrypted endpoints, ports, unexpected paths, unapproved hosts and redirects fail closed. The Worker expects a public endpoint ending in /v1/account-id. If the catalog differs, contact Blomp. Never loosen the host check.

Swift reports container usage. Missing quota headers are shown as Unknown. Swift folders are object prefixes. Renaming copies objects through the browser, verifies each returned ETag, then permanently deletes source objects. Interruption can leave duplicate or partial trees. Avoid concurrent edits, large folder operations, metadata-sensitive objects and segmented files. The implementation copies bytes and content type, not arbitrary metadata. Refresh and compare both locations after an error. Deleting a prefix permanently removes its listed objects, even on a partial failure.

### MEGA

Choose MEGA → Connect. Confirm the Worker origin and enter the account email, password and current two-factor code if applicable. The browser uses the pinned MEGAJS 1.3.10 ES module from npm, stored under docs/vendor and worker/public. The bundled license is in docs/vendor. SHA-256 for each unmodified module is **2198bb5e17bd71eb0da7a4ec4483f55fa4f927aef9680b33e1411e21e4235ff0**. No CDN is used. Account restrictions, SDK incompatibilities, CORS and regional transfer hosts can prevent login or transfer. Never disable CSP to fix this. Use the official MEGA client if uncertain.

## Behavior and safety

- Every adapter supplies connect, disconnect, quota, list, read, write, mkdir, rename and remove. Root is null. Add a class in docs/providers.js, register it in docs/app.js, provide its badge and explicitly approve necessary hosts in the CSP. The app never renders names or file text as HTML.
- Uploads and media previews are capped at 95 MB per file. The UTF-8 editor opens files up to 2 MB and supports common extensions including txt, md, csv, html, js and json. It preserves UTF-8 BOM and normalizes line endings when saved. Media support depends on browser codecs and native PDF rendering. Downloads use memory, so choose smaller files on phones. No resumable transfers, offline sync or cross-provider copying.
- Uploading over a name or saving an existing file asks first. Ambiguous duplicates and rename collisions are refused. Drive uses PATCH, Dropbox uses revision updates, and Swift uses conditional PUT. MEGA uploads before trashing the previous node. Failed cleanup can leave two copies. Changes by another client between checking and writing remain possible. There is no cross-provider transaction or guaranteed rollback.
- Drive uses trash, Dropbox uses its deleted-file retention, and MEGA uses the Rubbish Bin. Swift and demo deletion are permanent. Read prompts carefully. Use separate backups.
- The CSP allows only specific services, local scripts and typed blob previews. GitHub Pages cannot set all security headers with a meta tag, including frame-ancestors. Origin checks distinguish hosts, not paths. CORS does not authenticate non-browser clients. Swift still requires the provider token. The login route accepts same-origin Worker form submissions only. No provider password belongs in the Pages site.

## Tests and verification

From the project root with Node.js 22+ run **node --test tests/providers.test.js**. No npm install is needed. The suite covers the demo, Google and Dropbox mocked auth, PKCE, storage operations, pagination, conflicts, MEGA replacement ordering and browser module import, Swift copy verification and Worker origin, host and redirect checks.

For the optional browser test install Python and Playwright with **py -m pip install playwright**. In PowerShell set **$env:CHROME_BIN = "C:\Program Files\Google\Chrome\Application\chrome.exe"** or your actual Chromium executable path and run **py tests/browser.py**. The test starts a temporary local static server. To include Worker popup checks, use the original blank config, start Wrangler locally as above with SITE_ORIGIN set to **http://127.0.0.1:8765**, set **$env:CHECK_WORKER = "1"**, and rerun the browser test.

**Run during development** — 16 Node tests passed. Chromium checked 360 px light, 768 px dark and 1366 px light. Tested navigation, text creation and editing, confirmation cancellation, rename, download, deletion, image preview, picker, synthetic drop, filtering, theme switching, reset and empty browser storage. Both popup origin handshakes and MEGA module loading passed with a local Wrangler Worker. The test host needed a local-only workaround to skip Wrangler network interface enumeration.

**Unverified** — real account consent, expiry and revocation, provider quotas and transfers, actual Blomp catalog and conditional request behavior, MEGA login and transfer hosts, live Cloudflare deployment, device-specific codecs, native PDF viewer, physical phones and cross-browser compatibility. The optional publisher was checked in dry-run mode. Confirm live Pages status in GitHub Actions.

## Reference links

[GitHub Pages](https://docs.github.com/en/pages/quickstart) · [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [Google GIS](https://developers.google.com/identity/oauth2/web/guides/use-token-model) · [Drive files](https://developers.google.com/workspace/drive/api/reference/rest/v3/files) · [Drive quotas](https://developers.google.com/workspace/drive/api/guides/quotas) · [Dropbox OAuth](https://developers.dropbox.com/oauth-guide) · [Dropbox HTTP](https://www.dropbox.com/developers/documentation/http/documentation) · [Official MEGA SDK](https://github.com/meganz/sdk) · [Unofficial MEGAJS](https://mega.js.org/) · [Blomp Swift](https://support.blomp.com/viewtopic.php?t=6479) · [OpenStack Swift](https://docs.openstack.org/api-ref/object-store/) · [Worker limits](https://developers.cloudflare.com/workers/platform/limits/) · [Static assets](https://developers.cloudflare.com/workers/static-assets/binding/)
