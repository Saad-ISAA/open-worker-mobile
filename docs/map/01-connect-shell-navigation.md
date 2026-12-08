# 01 Connection, app shell, navigation, global

> Scope: server connection and auth, the app shell (tabs, stacks, deep links, global search, badges), onboarding, theme / text size / language, design tokens, global and miscellaneous routes (`/v1/health`, `/v1/capabilities`, `/v1/activity`, `/v1/agents`, `/v1/system`, `/v1/_debug/*`, `/v1/chat/completions`, `/v1/attachments/*`, `/j/*`, the three OAuth callbacks, `/ws/events`), and the foreground-polling and background-fetch strategy.
> Status: draft; verify before implementing.
> Source root: `/Users/saadmujeeb/Documents/Work/Saad/openworker/openworker`. Paths below are relative to it. `app.py` means `coworker/server/app.py`.

## 1. What this is (user terms)

On the desktop there is no "connect" step. The Tauri shell spawns its own sidecar on `127.0.0.1` and injects the URL and token (`surfaces/gui/src-tauri/src/lib.rs:783-833`; the GUI reads them from `window.__COWORKER_HTTP__` and `__COWORKER_API_TOKEN__`, `surfaces/gui/src/api.ts:17-32`). The mobile app has to add a step the desktop never had: **pick a server, prove the token works, remember it**. After that the shell is the same product as the desktop: a session list, an Inbox, Automations, Settings, Activity, and per-coworker pages.

What the user does here:
1. Adds a server once (URL + token), or scans or pastes a link. Can keep several servers and switch between them.
2. Sees a home with sessions. Needs-attention counts (the Inbox badge) and unseen automation runs are visible from every tab.
3. Gets sent back to the connect screen with a clear message when the token stops working (the server was restarted and generated a new token).
4. Picks theme, text size and language per device.

### 1.1 Where the deployer gets the token

There is exactly one shared secret per server. It is never shown by any API.

| How the server was started | Where the token is | Source |
|---|---|---|
| `COWORKER_API_TOKEN=<value>` set in the environment (Docker, systemd, `.env`) | The value the deployer chose. Stable across restarts. | `app.py:238` (`api_token = os.environ.get("COWORKER_API_TOKEN", "")`) |
| Not set (hand-run `python -m coworker.server.run` / `openworker-server`) | The server generates `secrets.token_hex(32)` (64 hex chars), exports it, and writes it to `<state_dir>/sidecar-<port>.token` (mode user-only). The file is **deleted on clean shutdown**, so the next start generates a **new** token. | `coworker/server/run.py:134-142`, `run.py:225-247` |
| `state_dir()` | `$COWORKER_STATE_DIR`, else `%APPDATA%\coworker` (Windows), else `$OPENWORKER_BASE_DIR/...` when confined, else `~/.config/coworker`. | `coworker/secrets.py:30-45` |
| Tauri desktop | In-memory only; never persisted. Not usable from a phone. | `run.py:136-137` |

Deployer instructions the connect screen should show (help sheet "Where do I find my token?"):
- Docker or a service: set `COWORKER_API_TOKEN` yourself to a 64-char hex string (`openssl rand -hex 32`) so it survives restarts. **Recommended; it is also the only way to avoid the re-pairing problem below.**
- Hand-run: `cat ~/.config/coworker/sidecar-8765.token` (replace the port).
- Reach the server over Tailscale or behind a TLS reverse proxy. The server has no TLS (FEATURE_MAP §1, §5).

## 2. Mobile screens

### Screen: Server list (first launch and "Switch server")
- **Entry points & navigation:** the only screen shown on first launch (no servers stored). Afterwards: More tab › server row, or long-press the tab bar's avatar. Deep link `openworker://connect`.
- **Layout (mobile, top to bottom):**
  - Large title "Servers".
  - One row per saved server: name (editable, default = host), URL host:port, a status dot (green = last probe ok, amber = reachable but token rejected, grey = unreachable or not probed), and a check mark on the active one.
  - Row swipe actions: Edit, Remove (confirm).
  - Footer button "Add server".
  - Empty state: logo, "Connect to your OpenWorker server", one-line explanation, primary button "Add server".
- **Data loaded:** local storage only (§2.1 below). On focus, a cheap probe per row: `GET /v1/health` with the token (`app.py:318-325`). No other call.
- **Actions:**
  - Tap row → set active server → go to Sessions tab (reconnects `/ws/events`, refetches).
  - Remove → delete the Keychain/Keystore item and the metadata. Never touches the server. If it was active, fall back to the next server or to the empty state.
  - Edit → the Add/Edit screen below.
- **States:** a probe that times out (5 s) shows the grey dot, not an error toast. Probing never blocks navigation.
- **Desktop parity:** none (the desktop has one implicit server). Closest analogue is the "machines" list (`Settings › Machines`, `GET /v1/machines`, `acceptor.py:470`), which is a different concept (joined boxes behind a controller) and out of scope here.
- **Copy:** new strings; reuse `misc.app.this_machine` ("This machine") nowhere (the server is not the phone).

### Screen: Add / edit server
- **Entry points & navigation:** "Add server"; row swipe Edit; deep link `openworker://connect?url=<urlencoded>&token=<token>` (prefills, never auto-saves); QR scan button (P1).
- **Layout:**
  1. Name (optional, default host).
  2. Server URL (keyboard type URL, no autocapitalise). Placeholder `https://my-server.tailnet.ts.net` and hint "include the port if not 80/443, for example `http://192.168.1.20:8765`".
  3. Access token (secure text entry, paste button, show/hide, "Scan QR" in P1).
  4. Link "Where do I find my token?" → help sheet from §1.1.
  5. Primary button "Test and save". Below it, a live validation checklist (see §2.2) that fills in as the probe runs.
  6. Inline warnings (non-blocking): URL is `http://` to a public host ("traffic and token are not encrypted"); token contains characters that cannot ride a WebSocket subprotocol (see §2.3).
- **Data loaded:** none until "Test and save".
- **Actions:** "Test and save" runs the validation sequence (§2.2). On success the server and token are stored (§2.1) and the app opens Sessions. On failure the form stays and the failing step is highlighted.
- **States:** testing (spinner on the button, checklist animating), each failure message (table in §2.2), saved-but-offline is allowed only through an explicit "Save anyway" (for LAN servers that are asleep).
- **Desktop parity:** none. It replaces the dev-only `VITE_COWORKER_HTTP` / `VITE_COWORKER_API_TOKEN` env vars (`api.ts:19-32`).
- **Copy:** new. Reuse the tone of `misc.app.unauthorized_title` ("Signed out of the coworker service", `locales/en.json:2873`) for the 401 state.

### Screen: Signed-out gate (token rejected)
- **Entry points & navigation:** shown full-screen (modal over the tabs) whenever a REST call to the active server returns 401, or a WebSocket closes with 1008 before `ready`. Deep link none.
- **Layout:** logo, title "Signed out of the server", body "The server no longer accepts this token. This usually means the server restarted and generated a new one.", buttons "Update token" (opens Edit server with the token field focused) and "Switch server".
- **Data loaded:** none.
- **Actions:**
  - "Update token" → Add/Edit screen → re-run validation → on success dismiss the gate and refetch everything.
  - The gate is raised at most once per 2 s burst, exactly like the GUI (`api.ts:46-52`, `announceUnauthorized`: a 2 s debounce).
- **States:** the gate must only react to 401 from the **active server's own** `/v1/*` (the GUI excludes `/v1/machines/` and `/v1/cloud/` URLs, `api.ts:59-66`). On mobile that rule is moot because those routes are not used (§3).
- **Desktop parity:** `unauthorized-gate` in `App.tsx:2088-2105`; e2e `surfaces/gui/e2e/unauthorized-gate.spec.ts` (mocks 401 on `health|settings|sessions`, expects `data-testid=unauthorized-gate` and a Reload button). On mobile "Reload" becomes "Update token".
- **Copy:** `misc.app.unauthorized_title`, `misc.app.unauthorized_body` (rewrite the body: the "launch token" wording is desktop-specific), `misc.app.reload`.

### Screen: Connection banner (global, not a screen)
- A thin banner under the nav bar on every screen when the server is unreachable (network error or timeout on the last poll) or the `/ws/events` socket is down.
- Copy: `misc.app.reconnecting` ("Reconnecting…") and `misc.app.reconnecting_sub` ("The connection to the coworker dropped; retrying.") (`locales/en.json`, `misc.app`).
- Behavior: show after 2 consecutive failed polls; hide on the next success. Lists keep the last data (read-only) like `misc.app.offline_readonly`.

### Screen: Home shell (tab bar)
See §2.4 for the full information architecture. Summary: four tabs, **Sessions · Inbox · Automations · More**.

### Screen: Global search (sheet)
- **Entry points & navigation:** search field pinned at the top of the Sessions list (pull down to reveal, iOS style), plus a search icon in the nav bar of Inbox and Automations that scopes to that tab. Deep link `openworker://search?q=`.
- **Layout:** search input, then two groups exactly as the desktop modal: "Pinned chats" then "Recent chats" (`locales/en.json`, `search.pinned`, `search.recent`); each row shows title, a right-hand tag (project folder name for project-scoped coworkers, else the short coworker name; `SearchModal.tsx:30-35`), and an age.
- **Data loaded:** none new. It filters the already polled `GET /v1/sessions` list (`app.py:850`, `manager.py:10765-10804`): title (or session id) and tag contain the query, case-insensitive, excluding archived and ids starting with `__` (`SearchModal.tsx:36-41`, the `__run__<id>` automation threads).
- **Actions:** tap a row → open the session. No server search API exists; the desktop does the same client-side filter.
- **States:** empty `search.no_results` ("No chats found."). Caveat: only sessions the server returns are searched; there is no message-body search anywhere in the API (P2 idea: client-side index of fetched messages).
- **Desktop parity:** `SearchModal.tsx` (162 lines), opened from the sidebar Search button. Keyboard nav (↑↓ Enter, ⌘N) has no mobile analogue; replace with tap.
- **Copy:** `search.placeholder` ("Search chats"), `search.no_results`, `search.pinned`, `search.recent`, `sidebar.search`.

### Screen: Onboarding / first run
- **Entry points & navigation:** after the first successful server save. Skippable. Not shown again per server once `onboarded` is true.
- **Layout:** one short card stack, not the desktop's three-step wizard:
  1. "Connected to <name>" + server model line (`health.model`).
  2. Model readiness: if `GET /v1/settings` says `any_model_ready` is false, show "This server has no model connected yet. Add a provider key on the server (Settings › Models on the desktop or in the web UI), then pull to refresh." The phone cannot do the OAuth sign-ins (see FEATURE_MAP §3.10) but P2 adds key entry.
  3. "Allow notifications" (local notifications only, §6) and "Start a session" / "Create your first automation" CTAs (`onboarding.cta_work_title`, `onboarding.cta_automation_title`).
- **Data loaded:** `GET /v1/settings` → `any_model_ready`, `model_ready`, `model`, `onboarded` (`manager.py:6139-6169`). `GET /v1/health` → `model`, `default_workspace`.
- **Actions:** "Done" → `POST /v1/settings/onboarded {onboarded:true}` (`app.py:2711`; the GUI calls `setOnboarded(true)`, `Onboarding.tsx:104`). Note this flag is **server-global**: completing it on the phone also dismisses the desktop wizard. Prefer to keep a **local** per-server `seenIntro` flag and **not** write the server flag unless the user taps the explicit "Mark setup complete" in a later phase.
- **States:** "connect to send" state for the composer when no model is ready: the desktop shows a "No model connected" chip that opens Settings › Models (`App.tsx:~830`, `openModelSetup`). Mobile: same chip, opens the read-only Models page (P1) with the explanation.
- **Desktop parity:** `Onboarding.tsx` (375 lines). **Only shown inside Tauri** (`App.tsx:~800`: `if (isTauri()) getSettings().then(s => !s.onboarded && setOnboarding(true))`), so a browser build never shows it either. Step 1 (provider gallery + key test) is P2 on mobile; step 2 (connect tools: Slack, GitHub, Gmail, calendar) is not possible from a phone (OAuth opens a browser on the host, FEATURE_MAP §3.9); step 3 CTAs are kept. e2e: `surfaces/gui/e2e/onboarding.spec.ts`.
- **Copy:** `onboarding.youre_set_up`, `onboarding.two_ways`, `onboarding.cta_work_title`, `onboarding.cta_work_desc`, `onboarding.cta_automation_title`, `onboarding.cta_automation_desc`, `onboarding.skip_setup`.

### Screen: Appearance (Settings › General, device-local)
- **Entry points & navigation:** More › Appearance.
- **Layout:** three segmented controls and a read-only row.
  - Theme: Light / Dark / Auto (follow system).
  - Text size: Small / Default / Large.
  - Language: System / English / 中文.
  - Read-only: server model and server URL.
- **Data loaded:** none from the server. Stored on the device (MMKV or AsyncStorage), per the desktop rule "per-device, like macOS appearance" (`theme.ts:1-4`, `textSize.ts:1-4`).
- **Actions:** each control writes locally and applies immediately (React context; `Appearance.setColorScheme` for Auto).
- **States:** none.
- **Desktop parity:** `theme.ts` (key `openwork-theme`, absent = auto), `textSize.ts` (key `openwork-text-size`, three steps), `i18n.ts` (key `openworker.lang`, `SUPPORTED_LANGS = ["en","zh"]`, system locale `zh*` → zh, `i18n.ts:11-31`). e2e: `text-size.spec.ts`.
- **Copy:** `settings.*` appearance keys (look up under `settings` in `locales/en.json`).

### Screen: About / server info (More)
- **Layout:** app version, active server URL, server `model` and `default_workspace` from health, mode (`desktop`), a "Server is idle / N sessions running" line, and a "Copy server URL" row.
- **Data loaded:** `GET /v1/health`, `GET /v1/capabilities` (`app.py:310-325`), `GET /v1/activity` (`app.py:328`): `{running_sessions, last_turn_at}` (`manager.py:9011-9017`), optionally `GET /v1/system` (`app.py:2592`, `manager.py:5332-5337`): processor, graphics, memory, storage facts of the **server host** (P2, read-only "Your system" card).
- **Actions:** none that write.
- **States:** error rows show "Unavailable" independently.
- **Desktop parity:** Settings › Models › "Your system" (`getSystemFacts`, `api.ts:2910`); `/v1/activity` has **no GUI caller** (it is a control-plane idle signal, `app.py:329-331`).

## 2.1 Secure storage

- Token: `expo-secure-store` (iOS Keychain, Android Keystore-backed EncryptedSharedPreferences). One item per server, key `ow.token.<serverId>`; `keychainAccessible: AFTER_FIRST_UNLOCK` so background fetch (§6) can read it while the phone is locked. Never in AsyncStorage, logs, crash reports, or deep-link payloads that are logged.
- Metadata (not secret): `servers: [{id (uuid), name, baseUrl, addedAt, lastOkAt, seenIntro}]`, `activeServerId`, theme, text size, language. AsyncStorage or MMKV.
- Exclude the Keychain item from iCloud backup (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) so a token never migrates to a new phone silently. Android: `allowBackup=false` for the SecureStore file.
- Optional P2: require biometrics to **reveal** or **edit** the token (not to use the app).
- Because the token guards shell and file tools on the server (FEATURE_MAP §5 "Single shared token"), treat it like a root password: do not put it in notification payloads, analytics, or the QR in a screenshot.

## 2.2 Validation sequence ("Test and save")

Normalise first: trim, add `https://` only if the user typed a bare host and port 443/none, strip trailing `/`, reject paths other than empty or `/` (the server is mounted at the root; a reverse proxy sub-path is not supported by the GUI, `api.ts:22-35` builds `${base}/v1/...`). Derive `wsBase` by swapping `http→ws`, `https→wss`.

| # | Call | Auth | Pass condition | Failure message and meaning |
|---|---|---|---|---|
| 1 | `GET {base}/v1/health` | none | HTTP 200 with `status:"ok"` | "Can't reach the server." DNS, wrong port, firewall, Tailscale off, ATS / cleartext block (§2.3). Time out at 8 s. |
| 2 | `GET {base}/v1/health` | `X-OpenWorker-Token` | JSON also contains `model` (and `default_workspace`) | **`/v1/health` never returns 401.** With a missing or wrong token it deliberately returns only `{"status":"ok"}` (`app.py:318-325`). So a missing `model` key means "token wrong", not "server broken". Message: "The server is reachable but rejected this token." |
| 3 | `GET {base}/v1/capabilities` | token | `mode` is `"desktop"` | `mode:"cloud"` (the acceptor-only hosted service, `remote/service.py:133-135`) is a different product: "This looks like OpenWorker Cloud, which needs an account. Standalone servers only." (P2: cloud mode, FEATURE_MAP §3.1). A 404 (older server) is treated as `desktop`, like the GUI (`api.ts:4125-4127`). The `/v1/capabilities` route itself is **not** tokenless (not in `tokenless_paths`, `app.py:239-248`), so it also 401s on a wrong token. |
| 4 | `GET {base}/v1/settings` | token | HTTP 200 JSON | 401 → token rejected (definitive confirmation, in case step 2 was ambiguous on an older server). Also seeds `any_model_ready`. |
| 5 | `WS {wsBase}/ws/events`, subprotocols `["openworker", token]` | token | `onopen`, and `ws.protocol === "openworker"`, then close it | Handshake refused or close 1008 → either bad token or **Origin gate** (§2.3). This step catches the iOS Origin problem before the user hits it in a session. |

Rules: steps 1-2 are unauthenticated-then-authenticated so the error can say **which** half is wrong. Never send the token to step 1. Persist only after steps 1-4 pass; step 5 failure is a warning ("live updates will not work, polling only") because REST alone is still usable for the whole app except session streaming.

Latency expectation: all five calls are tiny; total under 2 s on LAN.

## 2.3 Transport details that decide whether it connects

**REST auth.** Header `X-OpenWorker-Token: <token>` on every request except the tokenless set `{/v1/health, /auth/callback, /mcp/oauth/callback, /oauth/callback, /v1/remote/device/start, /v1/remote/device/poll}` plus prefixes `/v1/board/` and `/j/` (`app.py:239-248`, `app.py:269-285`). Compared with `secrets.compare_digest` (`app.py:250-255`). Failure body `{"error": "missing or invalid OpenWorker sidecar token"}` with status 401 (`app.py:283-286`). Note the GUI's own 401 test fixture uses `{detail:"Unauthorized"}`; **do not parse the body**, key off the status code only.

**WebSocket auth.** `new WebSocket(url, ["openworker", token])` (`api.ts:94-101`). The server accepts if **any** comma-separated protocol part equals the token (`app.py:258-267`), then answers with subprotocol `openworker` (`app.py:3802`). A bad token closes with code 1008 before accept (`app.py:3798-3800`).

**FINDING: the `ow.b64.` envelope is not understood by this server.** The GUI wraps tokens that are not RFC 6455 tokens as `ow.b64.<base64url>` (`api.ts:84-92`, regex `WS_TOKEN_SAFE`), and the comment claims "the backend unwraps". There is no unwrap in `app.py` or `remote/service.py`: `_websocket_authenticated` compares the raw protocol parts to `api_token` (`app.py:258-267`; `remote/service.py:125-131` is identical), and `grep "ow\.b64"` over `coworker/` returns nothing. So a token with characters outside the RFC 6455 token set (anything but `!#$%&'*+-.^_`|~0-9A-Za-z`) can **never** authenticate a WebSocket, from this app or from the desktop GUI. Consequences for the app:
- Generated tokens (`token_hex(32)`) are safe. Deployer-chosen `COWORKER_API_TOKEN` values must also be from that set. Add a client check on the token field: if it fails `WS_TOKEN_SAFE`, show "This token contains characters WebSockets cannot carry; REST will work but live streaming will not. Use a hex token (`openssl rand -hex 32`)."
- Do **not** implement the `ow.b64.` wrapping; it would only produce a token the server rejects. Send the raw token and let step 5 of §2.2 fail loudly.
- Verify against a real server in the first spike (the claim in FEATURE_MAP §2 "tokens ... use the form `ow.b64.`" was copied from the GUI comment and is not backed by server code).

**Origin gate.** `_ALLOWED_ORIGIN_RE` allows only `tauri://localhost`, `http(s)://localhost[:port]`, `http(s)://127.0.0.1[:port]`, `http(s)://tauri.localhost` (`app.py:36-48`). A **missing** Origin passes (`app.py:50-52`). The gate is applied on `/ws/session/{id}` (`app.py:2962`), `/ws/events` (`app.py:3801`) and `/v1/providers/openrouter-account/*` REST (`app.py:270-274`). Ordinary REST ignores Origin, and CORS is irrelevant to a native client.
- **Risk to verify first: React Native's iOS WebSocket stack (SocketRocket-derived) may add an `Origin` header itself** (`http://<host>`), which this gate would reject with 1008 for any non-localhost host. Android OkHttp does not add one. Spike: connect `/ws/events` from an iOS dev build to a LAN IP and read the close code.
- Fallback if iOS sends Origin: pass an explicit header via the RN third argument `new WebSocket(url, protocols, { headers: { Origin: "http://localhost" } })` (an allowed origin; legitimate for a native client holding the token), or wrap `URLSessionWebSocketTask` in a small Expo module (sends no Origin). Never ask the deployer to widen the regex (server is as-is).

**http vs https.**
- Always prefer `https://` / `wss://`: Tailscale `tailscale serve` (HTTPS, MagicDNS `*.ts.net`) or Caddy/nginx in front of `--host 127.0.0.1` (FEATURE_MAP §5). The base URL must be the proxy's origin; WebSocket upgrades must be forwarded (`/ws/*`).
- **iOS App Transport Security** blocks cleartext `http://` and `ws://` unless exempted. For LAN development set in `app.json`: `ios.infoPlist.NSAppTransportSecurity.NSAllowsLocalNetworking = true` (covers `.local` names and bare IPs in private ranges). Whether Tailscale CGNAT `100.64.0.0/10` addresses count as "local networking" is **unverified**; if not, a per-domain `NSExceptionDomains` entry is impossible for arbitrary user-entered hosts, so the realistic choices are `NSAllowsArbitraryLoads` (App Review friction; keep it off production, ship a dev-only build variant) or telling users to use Tailscale HTTPS. Also unverified: whether RN's WebSocket path is subject to ATS the same way as `fetch` (SocketRocket uses CFStream); test both.
- **Android** blocks cleartext by default from API 28. Set `android.usesCleartextTraffic: true` through `expo-build-properties` for a dev flavour, or a `network_security_config.xml` with `cleartextTrafficPermitted` for specific domains. Expo Go cannot change either; use a dev client build.
- UI rule: allow `http://` only when the host is `localhost`, an RFC 1918 address, `*.local`, or a `100.x` Tailscale address; for any other host show a blocking confirm ("Your token will be sent unencrypted").
- Self-signed certificates: not supported in P0 (RN `fetch` offers no pinning API). Recommend Tailscale or a real certificate.

**Tailscale.** Phone and server on the same tailnet; use the MagicDNS name or `100.x.y.z`. `tailscale serve --bg https+insecure://localhost:8765` (or `tailscale serve --https=443 8765`) terminates TLS. The app needs nothing Tailscale-specific, but should detect the common failure (step 1 timeout) and suggest "Is Tailscale connected on this phone?". Linux/containers: the server's default `--host 127.0.0.1` (`coworker/config.py:106`) means a LAN or tailnet IP only works if it was started with `--host 0.0.0.0` (or behind a proxy on the same box).

**Server restart behavior.** If `COWORKER_API_TOKEN` is not pinned, every restart makes every phone return 401 (§1.1). The gate (§2) turns this from a mystery into one tap. The restart also drops sockets (see §6 resync).

## 2.4 Mobile information architecture

### Desktop shell, as read from source
`App.tsx` renders one of six `surface` values (`App.tsx:408-410`): `session | scheduled | audit | inbox | persona | settings`, next to a `Sidebar` (1435 lines) and a right rail. Surfaces are switched with `setSurface` (`App.tsx:2227-2290`, `2319-2331`). Sidebar contents (`Sidebar.tsx`): New session, Search, Pinned, Recent (cap `RECENT_PEEK=4`) or per-coworker groups (`SURFACES`, `Sidebar.tsx:34-38`; peek per group from `sessions_peek`, default 5), Archived disclosure, an Automations row with an unseen badge (`UnseenBadge`, `Sidebar.tsx:78-90`, fed by `GET /v1/automations` polled every 15 s, `Sidebar.tsx:235-247`), and a single account row at the bottom with the Inbox chip carrying the count (e2e `sidebar-account.spec.ts`: "inbox chip is state-driven, clicks straight to Inbox; account menu lists Inbox + Connectors; Settings carries the ⌘, hint"). Keyboard shortcuts: only two in `App.tsx:525-531`: ⌘/Ctrl+B toggles the nav, ⌘/Ctrl+, opens Settings (a third, ⌘N / ↑↓ Enter, lives in `SearchModal`). `UpdateBanner.tsx` (129 lines) is Tauri-only (`isTauri()` guard); it is dropped on mobile (stores handle updates). Layout prefs `nav_layout` (flat | grouped | machine), `sessions_peek`, `surfaces` (which coworkers show) come from `GET /v1/settings` (`manager.py:6165-6169`) and are written by `POST /v1/settings/nav-layout|sessions-peek|surfaces` (`app.py:2739-2743`, `2719`).

### Proposed mobile structure

**Tab bar (4 tabs).** Sessions, Inbox, Automations, More.

| Tab | Root screen | Pushes | Badge |
|---|---|---|---|
| **Sessions** | Session list: Pinned, Recent (or grouped by coworker, a local toggle replacing `nav_layout`), archived at bottom; search at top; "New session" as a nav-bar button and FAB-like compose button | Session conversation (`/ws/session/{id}`), session artifacts, session settings sheet | None, but each row shows `attention` and `liveness` (working / sleeping / idle) exactly like the sidebar rows (`Sidebar.tsx:639-640`, `sidebar.status_working`, `sidebar.status_sleeping`) |
| **Inbox** | Pending items across sessions (`GET /v1/inbox?state=pending`) | Inbox item detail (approval / question / plan card), "open session" | Count of pending items (see §2.5) |
| **Automations** | List with next run, last status | Automation detail, run list, run session (`__run__<id>`), create/edit | Sum of `unseen_runs` over automations; tint when any `unseen_failed` (`UnseenBadge`, `Sidebar.tsx:78-90`) |
| **More** | Server switcher header, then: Coworkers, Skills, Memory, Connectors (read-only), Models, Activity (Log / Usage), Appearance, About | Each settings page; Persona detail (surface `persona`) pushes from Coworkers or from a session's coworker chip | None (a dot if the signed-out gate is pending or the server has `any_model_ready:false`) |

Reasoning: three high-frequency, attention-driven areas get a tab (the desktop gives the same three prominence: session list, Automations row, Inbox chip). Settings (`⌘,`), Activity (`audit` surface, reachable only from the account menu on the desktop) and Persona pages are infrequent, so they live under More. Activity is not promoted to a tab because it is read-only history (Log + Usage tabs, `routes.ts:11-12`, `#/activity/{log|usage}`).

**Stacks.** Each tab owns a native stack. The conversation screen is a stack screen (hides the tab bar while composing). Modal presentations: Add/Edit server, Signed-out gate, Global search, approval and question sheets opened from a notification, attachment picker, image viewer. Use Expo Router (file routes map 1:1 to deep links) with groups `(tabs)/sessions`, `(tabs)/inbox`, `(tabs)/automations`, `(tabs)/more`, and `(modals)/...`.

**Right rail on mobile.** The desktop's right rail (artifacts, board, access, steps) becomes a bottom sheet with segments launched from the conversation header (owned by other sections).

### Deep-link scheme (`openworker://`)
The GUI's links are hashes read once at load (`routes.ts:1-12`, `initialHash`): `#/approve/XXXX-XXXX`, `#/s/{sessionId}`, `#/settings/{page}?m={id}`, `#/activity/{log|usage}`. Slug table (`routes.ts:21-39`, `TAB_BY_SLUG`): general, voice, account, models, context, skills, memory, coworkers, machines, connectors, customization, observability, slack, github (unknown slug opens the first page, `routes.ts:47-51`).

Mobile mapping (the server is selected by an optional `server` query param, an id or the URL host; absent = active server):

| Link | Opens | Notes |
|---|---|---|
| `openworker://s/{sessionId}` | Sessions › conversation | Session id regex `^[A-Za-z0-9_.-]{1,64}$` (server), GUI regex `[\w-]+` (`routes.ts:14`) is narrower: accept the server's |
| `openworker://inbox` and `openworker://inbox/{itemId}` | Inbox tab (and item) | Notification tap target |
| `openworker://automations` and `openworker://automations/{taskId}` | Automations tab | Run-started notification: `openworker://s/{run.session_id}` |
| `openworker://settings/{slug}` | More › matching page | Same slugs as `TAB_BY_SLUG`; unsupported ones (`machines`, `voice`, `customization`, `observability`, `slack`, `github`) open More |
| `openworker://activity/{log\|usage}` | More › Activity | Defaults to `log` (`routes.ts:63-66`) |
| `openworker://connect?url=&token=&name=` | Add/Edit server (prefilled, requires confirm) | Never auto-save from a link; warn that links can be crafted |
| `openworker://approve/{CODE}` | **Not supported (X)** | Device-code approval is for the Machines/controller flow (`routes.ts:6`, `acceptor.py:418`); not a standalone-server feature |
| `openworker://search?q=` | Global search | New |

Also register `https://` universal links only if the user hosts an association file (not possible for a self-hosted app); skip. Cold-start links must be buffered until the server list is loaded and the target server is the active one; if the link names a server that is not saved, show Add server with the URL prefilled and drop the rest.

### Keyboard shortcuts, sidebar toggle, nav collapse
Not carried. `⌘B`, `⌘,`, `⌘N`, hover-peek, collapse-for-artifact-preview (`App.tsx:~490-520`, e2e `nav-collapse.spec.ts`) are replaced by the tab bar and native navigation. iPad / hardware keyboard (P2): `⌘,` Settings, `⌘N` new session, `⌘F` search, `⌘1-4` tabs.

## 2.5 Global badges and state (the "shell store")

One poller, one store, consumed by every screen. Do not let each screen poll.

| Badge / signal | Computation | Source | Why |
|---|---|---|---|
| Inbox count | `sum(session.attention)` over non-archived real sessions | `GET /v1/sessions` (`attention = len(inbox.pending(session_id))`, `manager.py:10784`). This is exactly how the sidebar rolls attention up session → coworker → Inbox chip (`Sidebar.tsx:418-430`) | Free (the session list is polled anyway). Includes inline (attended) prompts that the cross-session list omits, so the badge can be larger than the Inbox tab rows; label the tab badge "N need you" and keep both numbers honest |
| Inbox tab list | `GET /v1/inbox?state=pending` returns only `visibility=inbox` items (`app.py:346-357`: `visibility=None if session_id else VIS_INBOX`) | `app.py:346` | Per-session items need `?session_id=` |
| Unseen automation runs | `sum(unseen_runs)`; tint if any `unseen_failed` | `GET /v1/automations` (`api.ts:3178-3180`) | Same as `UnseenBadge` |
| Working / sleeping | `session.liveness` and `sleeping_until` | `GET /v1/sessions` (`manager.py:10787-10790`) | Live dots in the list |
| Issues unseen | `session.issues_unseen` | `GET /v1/sessions` (`manager.py:10786`) | Ring (`IssueRing`, `Sidebar.tsx:639`) |
| Connection | last poll ok, `/ws/events` state | local | Banner |

Mark-seen: opening an automation detail calls `POST /v1/automations/{task_id}/seen` (`app.py:2941`; `markAutomationSeen`, `api.ts:3313`), then refetch (the GUI announces `AUTOMATIONS_CHANGED`).

## 2.6 Design tokens (mobile table)

Source of truth: `surfaces/gui/src/styles.css:60-171` (light `:root`, dark `html[data-theme="dark"]`), `surfaces/gui/tailwind.config.js:17-60`. Semantic tokens map one-to-one; build `tokens.ts` with `light` and `dark` objects and a theme context (Auto uses `useColorScheme()`).

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#ffffff` | `#191b1f` | Reading column / screen background |
| `panel` | `#ffffff` | `#1c1e22` | Cards, sheets, inputs |
| `chrome` | `#fafafa` | `#16171b` | Tab bar, nav bars, list backgrounds |
| `chromeHover` | `#e9ebee` | `#212329` | Pressed state |
| `paper` | `#f3f4f6` | `#131417` | Chips, code blocks, segmented-control track |
| `ink` | `#17191c` | `#e6e8eb` | Primary text |
| `muted` | `#4d535c` | `#9aa1ab` | Secondary text |
| `faint` | `#6f7680` | `#62686f` | Tertiary, icons |
| `placeholder` | `#a6acb4` | `#55595f` | Input hints |
| `line` / `lineStrong` | `#e8eaed` / `#d8dce1` | `#2a2d33` / `#3a3e46` | Hairlines, borders |
| `accent` / `accentSoft` | `#2563eb` / `#e9f0fd` | `#4c8dff` / `#1c2a44` | Primary action, counts, links |
| `ok` / `okSoft` / `okLine` / `okDot` | `#2f7d57` / `#eef6f0` / `#cfe6d6` / `#3f9c5a` | `#58b07f` / `#1a2b21` / `#2c4736` / `#4dac72` | Success, working dot |
| `warnInk` / `warnSoft` | `#92400e` / `#fef3c7` | `#e8b04b` / `#36280f` | Warnings |
| `danger` / `dangerSoft` | `#b91c1c` / `#f9e7e5` | `#f07067` / `#3d2422` | Destructive, failed |
| `tealInk` / `tealSoft` / `tealLine` | `#0f766e` / `#edfafa` / `#cfebea` | `#46c0b2` / `#11302d` / `#1f4a45` | Connector approval badges |
| `solid` / `onSolid` | `#f0f1f4` / `#1f2227` | `#2e3138` / `#e6e8eb` | User message bubble |
| `scrim` | `rgba(29,27,24,.32)` | `rgba(0,0,0,.5)` | Modal backdrop |

Type scale (`styles.css:109-117`, `127-132`; font size in px is points on mobile; apply the system dynamic-type multiplier on top, and expose the three steps as an app-level scale):

| Token | Small | Default | Large | Weight / use |
|---|---|---|---|---|
| `title` | 20 | 20 | 20 | 600, page titles |
| `heading` | 15 | 16 | 17 | 600, section headings, -0.01em |
| `body` | 13 | 14 | 15 | 400, transcript (line height 1.6) |
| `ui` | 12 | 13 | 14 | 400, rows and controls (line height 1.45) |
| `meta` | 11 | 12 | 13 | 400, captions, chips |
| `mono` | 11 | 12 | 13 | code (JetBrains Mono → `Menlo`/`monospace`) |
| `label` | 11 | 11 | 12 | 500, section labels, sentence case |

Fonts: sans stack Inter / system (`styles.css:103`; on mobile use the system font, bundle Inter only if brand parity is wanted), mono JetBrains Mono / Menlo (`styles.css:104`). Radii in use: 4 (chip), 6-8 (inputs, buttons), 9-12 (cards, popovers), 14 (`xl2`, `tailwind.config.js:42`), full for avatars. Mobile minimums: 44 pt touch targets (the desktop rows are 28-32 px, so rows grow). Note: the desktop moved the whole scale up one notch in UX-048 and rejected 17 px body ("ugly") in the owner review (`styles.css:124-126`), so keep Default at 14 and cap Large at 15 before applying OS dynamic type.

Internationalisation: reuse `locales/en.json` and `locales/zh.json` as the source of strings. Copy the keys the mobile app uses into the app's own JSON (the files hold roughly 3.9k lines of keys, many desktop-only); i18next with the same `{{n}}` interpolation works unchanged; `returnNull:false` and `fallbackLng:"en"` as `i18n.ts:34-42`. Language choice stored locally (not server-side).

## 6. Polling and background strategy (no push)

Agreed: no server push. Desktop polling cadences, read from source, are the baseline.

| What | Desktop | Mobile foreground | Mobile background |
|---|---|---|---|
| `GET /v1/sessions` | every 5 s (`App.tsx:880-883`) | every 5 s on the Sessions tab, 15 s on other tabs (the badge still needs it), paused when a conversation is open (the socket is the live source) except a 10 s keepalive | included in the background task |
| Per-session `GET /v1/inbox?session_id=` | every 4 s while the session is open (`App.tsx:1507-1508`) | same 4 s while the conversation is open and the socket is connected; also immediately on `ready`, `permission_required`, `question_requested` | no |
| `GET /v1/inbox?state=pending` | on opening the Inbox | on Inbox tab focus and every 5 s while visible | background task, only if the sessions poll showed `attention` increased |
| `GET /v1/automations` | every 15 s (`Sidebar.tsx:240-241`) | every 15 s on Automations, 30 s elsewhere | included in the background task |
| `/ws/events` | one socket, reconnect after 5 s on close (`api.ts:3300-3302`) | one socket for the whole foreground lifetime; reconnect after 5 s, back off to 30 s; reconnect on app foreground; when it delivers `automation_run_started` show an in-app toast (5 s, `App.tsx:~1750-1770`, `toast.automation_started`, `toast.view_run`) and refetch automations | no (sockets are killed; see below) |
| Health / capabilities | boot only, 40 retries × 500 ms (`App.tsx:~820-832`) | on app start and on foreground, 3 retries, then the connection banner | no |

**Foreground resync.** On `AppState` → active: reconnect `/ws/events`, refetch sessions + automations, and for an open conversation do `ready` → `GET /v1/sessions/{id}/messages` → `GET /v1/inbox?session_id=` (no replay or cursor exists, FEATURE_MAP §2). The server drops a socket whose sends block over 15 s (`ws_guard.py`), so assume every backgrounding kills the sockets.

**Background fetch.** `expo-background-task` / `expo-task-manager` (iOS `BGAppRefreshTask`, Android WorkManager). Both are best-effort with a floor of about 15 minutes; iOS may run far less often and stops entirely if the user force-quits the app. The task, per saved server, reads the token from SecureStore (hence `AFTER_FIRST_UNLOCK`), then:
1. `GET /v1/sessions` and `GET /v1/automations` (two cheap calls).
2. Diff with the last stored snapshot:
   - a session's `attention` went up → one local notification "Needs approval in <title>"; to get the card title, `GET /v1/inbox?state=pending` (or per-session);
   - a session was `liveness: working` and is now idle with a newer `updated_at` → "Finished: <title>" (only for sessions the user starred "notify me", default off, so it does not spam);
   - an automation's `unseen_runs` went up → "<Automation> ran" (or "failed" when `unseen_failed`);
   - `sleeping_until` passed → optional.
3. Store the new snapshot; update the app-icon badge to the inbox count.

**Local notifications (`expo-notifications`).** Categories with action buttons: an approval notification gets **Deny** and **Open**; **Approve** (`POST /v1/inbox/{id}/resolve {resolution:"once"}`, `app.py:384-396`) only when the item is `kind:"approval"` and the card offered a one-time grant, because the server downgrades any grant the card did not offer to `once` anyway. The default resolution if the body omits it is `"deny"` (`app.py:393`), so never POST without an explicit resolution. Resolution is idempotent and first-responder wins (`ok:false` means someone answered first; show "Already handled"). Notification payloads carry only `{serverId, kind, itemId?, sessionId?}`, never the token or message text beyond the title.

**Honest limits to tell the user:** notifications arrive up to ~15 minutes late (often later on iOS), and not at all while the app is force-quit. A foreground-service Android "watch" mode (persistent notification, 30 s polling) is a P2 option for people who want near-live approvals. A companion push relay is out of scope (no server change allowed; FEATURE_MAP §5).

## 3. Route disposition (EVERY route in scope, no omissions)

Phase: P0 = MVP, P1 = next, P2 = later, X = cannot work remotely without server changes.

| Method | Path | Mobile use (screen → action) or "Not on mobile: <reason>" | Phase |
|---|---|---|---|
| GET | `/v1/health` (`app.py:318`) | Add server → validation steps 1 and 2 (tokenless reachability vs token proof: tokenless returns only `{status}`); server list status dots; connection banner; About (`model`, `default_workspace`) | P0 |
| GET | `/v1/capabilities` (`app.py:310`) | Add server step 3: `mode` desktop OK, cloud rejected (needs account); 404 → treat as desktop | P0 |
| GET | `/v1/capabilities` (`remote/service.py:133`) | Same path on the hosted cloud service (`mode:"cloud"`); only used to detect and refuse (P0) or to route to cloud sign-in later | P2 (cloud) |
| GET | `/v1/health` (`remote/service.py:137`) | Cloud-mode twin of the above | P2 (cloud) |
| GET | `/v1/settings` (`remote/service.py:50`) | Cloud-mode settings stub; not used for standalone | P2 (cloud) |
| WS | `/ws/events` (`remote/service.py:72`) | Cloud-mode twin of the app socket | P2 (cloud) |
| GET | `/v1/settings` (`app.py:2677`) | Add server step 4 (token proof); onboarding readiness (`any_model_ready`, `model_ready`, `onboarded`, `model`); read `surfaces`, `sessions_peek`, `context_bar`, `hide_reasoning_running`. Full settings pages are owned by the settings section | P0 |
| POST | `/v1/settings/onboarded` (`app.py:2711`) | Onboarding "Done" only if the user opts in; **server-global**, so default is a local flag instead | P2 |
| POST | `/v1/settings/surfaces` (`app.py:2719`) | Which coworkers appear in the sidebar (server-global). Mobile reads it; writing is in Coworkers settings | P1 (read P0) |
| POST | `/v1/settings/nav-layout` (`app.py:2739`) | Not on mobile: desktop sidebar layout (flat/grouped/machine); mobile keeps a local group-by toggle instead | X (not needed) |
| POST | `/v1/settings/sessions-peek` (`app.py:2743`) | Not on mobile: per-group row cap for the desktop sidebar; mobile lists are scrollable | X (not needed) |
| GET | `/v1/activity` (`app.py:328`) | About › "N sessions running, last turn X ago" (also a cheap idle probe the background task could use instead of `/v1/sessions`) | P1 |
| GET | `/v1/agents` (`app.py:334`) | Coworker/agent picker and session-row glyph fallback before `/v1/personas` loads (owned by sessions/coworkers sections); cache per server | P0 |
| GET | `/v1/system` (`app.py:2592`) | About › "Server host" card (processor, graphics, memory, storage; the server's machine, not the phone). Read-only | P2 |
| POST | `/v1/_debug/inject_inbound` (`app.py:2896`) | Not on mobile: dev-only, registered only when `COWORKER_DEBUG_INJECT=1` (`app.py:2894`), fabricates Slack inbound messages for testing. Never call from the app | X (not applicable) |
| POST | `/v1/chat/completions` (`app.py:1477`) | Not on mobile: OpenAI-compatible provider passthrough used by external harnesses, not by the GUI (the GUI has no caller). No user-facing feature; could power a "raw prompt" debug screen, not planned | X (not applicable) |
| POST | `/v1/attachments/inspect-pdf` (`app.py:2876`) | Composer attach flow: send the picked PDF as a data URL to learn page count / size before sending (composer's threshold check, `api.ts:1307`). Owned by the composer section; listed here because it lives under `/v1/attachments/` | P1 |
| GET | `/j/{token}` (`remote/acceptor.py:286`) | Not on mobile: a plain-text hint page for a human on a **joining machine** (`openworker join <URL>`); tokenless by design (`app.py:278-280`). Phone is never a joiner | X (not applicable) |
| GET | `/auth/callback` (`app.py:2042`) | Not on mobile: loopback landing page for OpenWorker Cloud sign-in (Auth0), served on the **server host** and opened in the host's browser | X (host browser) |
| POST | `/oauth/callback` (`app.py:2212`) | Not on mobile: managed-connector OAuth landing; runs on the server host | X (host browser) |
| GET | `/mcp/oauth/callback` (`app.py:1543`) | Not on mobile: MCP server OAuth landing (`mcp/oauth.py`); redirect URI is the server's loopback | X (host browser) |
| WS | `/ws/events` (`app.py:3793`) | Foreground app-wide socket: `automation_run_started` → in-app toast + refetch automations (`manager.py:9668-9680`: `task_id, task_title, session_id, workspace, agent, trigger`). Auth, Origin and reconnect rules in §2.3, §6. Nothing else is sent | P0 |
| GET | `/v1/sessions` (`app.py:850`) | Shell poller: list, attention/liveness badges, global search (owned in detail by the sessions section) | P0 |
| GET | `/v1/inbox` (`app.py:346`) | Inbox tab list (cross-session, pending only shows `visibility=inbox`) and per-session `?session_id=`; owned in detail by the inbox section | P0 |
| POST | `/v1/inbox/{item_id}/resolve` (`app.py:384`) | Notification actions Deny / Approve-once, plus Inbox cards | P0 |
| GET | `/v1/automations` (`app.py:2921`) | Automations tab badge and list (`unseen_runs`, `unseen_failed`); detail in the automations section | P0 |
| POST | `/v1/automations/{task_id}/seen` (`app.py:2941`) | Clear the unseen badge when a detail opens | P0 |
| GET | `/openapi.json`, `/docs`, `/redoc` (FastAPI defaults, `app.py:237`) | Not on mobile: developer tooling. Note they are **not** tokenless, so a browser cannot fetch them without the header | X (not applicable) |

Routes in the template's scope that are really owned elsewhere (sessions, inbox, automations) appear only where the shell consumes them; their full dispositions belong to those files.

## 4. Desktop-only / excluded items

| Item | Why excluded | Mobile alternative |
|---|---|---|
| `UpdateBanner` and `check_for_update`, `download_update`, `clear_pending_update`, `install_update` Tauri commands (`UpdateBanner.tsx:1-129`, `tauri_commands.txt`) | Tauri updater; `isTauri()` guard means it does not even render in a browser | App Store / Play Store updates. Show a soft "server version" line only if a version field ever appears |
| `pick_folder` (`/v1/workspaces/pick`) | Native dialog opens on the **server's** screen | Recent workspaces + temporary workspace (FEATURE_MAP §3.11) |
| `get_autostart`, `set_autostart`, `get_keep_awake`, `set_keep_awake` | Desktop OS integration of the sidecar host | None; iOS/Android lifecycle is handled by the OS |
| `start_window_drag`, window titlebar, traffic-light layout, collapse sidebar, hover-peek (`windowDrag.ts`, `nav-collapse.spec.ts`) | Window chrome | Native navigation |
| Dictation commands (`get_dictation_status`, `start_dictation`, `stop_dictation`, `cancel_dictation`, `download_dictation_model`, `cancel_dictation_model_download`, `verify_dictation_model`, `mark_dictation_test_passed`, `delete_dictation_model`, `dictation_level`) | Local speech-to-text model, runs in the Tauri shell; the server has no STT | On-device speech recognition feeding the composer (composer section, P1) |
| Keyboard shortcuts ⌘B, ⌘, | Desktop | Tab bar; optional hardware-keyboard shortcuts on iPad (P2) |
| OpenWorker Cloud sign-in (`/auth/callback`, `cloudAuth.ts`) and the `X-OCW-Org` header (`api.ts:41-43`, `api.ts:93-98` `?org=` on WS) | A different deployment (hosted, Auth0, orgs); `/v1/me` and org resolution are not in this repo | P2 only if targeting hosted OpenWorker (`mode:"cloud"`) |
| Machines / controller topology (`#/approve/CODE`, `#/settings/machines?m=`, `/v1/machines/*`, `/ws/machines/*`, `sessionMachines` routing in `api.ts:104-135`) | A phone cannot be the controller; joined boxes dial **out** to the controller | Out of scope; the base-URL abstraction in the API client keeps room for a path prefix (FEATURE_MAP §1) |
| `/v1/_debug/*`, `/j/*`, `/v1/chat/completions` | See §3 | None |
| First-run wizard steps "connect your tools" and provider key gallery | OAuth opens a browser **on the host**; provider keys are sensitive | Server-side setup; P2 key entry |

## 5. Open questions / risks

1. **Resolved 2026-12-08, see [docs/spike.md](../spike.md):** both platforms add a URL-derived Origin and the server refuses it (403). Sending `origin: http://localhost` opens the socket. Original note: **iOS WebSocket Origin header (blocker to verify first).** If RN's iOS socket adds `Origin: http://<host>`, `/ws/events` and `/ws/session/*` are rejected with 1008 (`app.py:2962`, `3801`). Spike on a real device against a LAN IP before building anything on sockets. Fallback: explicit `Origin: http://localhost` header, or a native module over `URLSessionWebSocketTask`.
2. **The `ow.b64.` envelope does nothing on this server** (§2.3). FEATURE_MAP §2 states the opposite. Confirm with a real server and a token containing `@`; update FEATURE_MAP. Practical rule: require RFC 6455-safe tokens and lint the field.
3. **Token regeneration on every restart** (unless `COWORKER_API_TOKEN` is pinned) will look like "the app logs me out" after any server restart or Docker redeploy. The signed-out gate plus loud deployer guidance is the mitigation; no automation is possible without a server change.
4. **`/v1/health` is not an auth check** (never 401). Using it alone to "validate" a token would accept wrong tokens. The sequence in §2.2 compensates by checking for the `model` field and by finishing with `GET /v1/settings`.
5. **ATS and Tailscale addresses.** Unverified whether `NSAllowsLocalNetworking` covers `100.x` and whether RN's WebSocket is subject to ATS. Decide the policy (HTTPS-only in production, relaxed dev build) after a device test.
6. **Server-global preferences.** `onboarded`, `surfaces`, `nav_layout`, `sessions_peek`, `context_bar`, `hide_reasoning_running` are stored on the server and shared with every other client (desktop, web). A phone changing them changes the desktop. Default: read-only on mobile for P0; writes only behind explicit controls.
7. **Inbox badge semantics.** `sum(attention)` from `/v1/sessions` counts inline (attended) prompts that the cross-session Inbox list does not show (`app.py:353-357`). Decide whether the tab badge shows the larger sum (recommended: it is what needs the user) and whether the Inbox tab also lists inline items by merging per-session queries (extra calls).
8. **Single shared token is a root-equivalent credential** (guards shell and file tools). Lost-phone story: the only revocation is changing `COWORKER_API_TOKEN` on the server and restarting. Say this in the help text; consider biometric gating of the app (P2).
9. **Background fetch reliability.** iOS gives no guarantees; approvals may sit up to hours. Needs an honest in-app explanation and an optional Android foreground-service mode.
10. **Multiple servers and notifications.** The background task polls every saved server; cap at, say, 3 active servers to protect battery, and include `serverId` in every notification and deep link.
11. **Cloud mode** (`/v1/capabilities` → `cloud`, Auth0 Bearer + `X-OCW-Org`): endpoints in `remote/service.py` exist but the multi-tenant service is not in this repo; scoped to P2 and untestable here.
12. **`/ws/events` payload is the only app-wide push** and carries nothing for inbox or turn completion (`manager.py:9668`, FEATURE_MAP §2), so the 5 s sessions poll remains the real heartbeat; confirm acceptable battery cost in the foreground.
