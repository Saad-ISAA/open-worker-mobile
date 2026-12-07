# 07 Settings, models and providers, usage and audit, observability, sandbox, local models, machines

> Scope: `/v1/settings/*`, `/v1/providers*`, `/v1/llamacpp/*`, `/v1/system`, `/v1/observability/*`, `/v1/audit`,
> `/v1/machines*`, `/v1/remote/*`, `/v1/wallet`, `/j/*`, `/ws/machine`, `/ws/machines/*`, and the two `api_route` proxies
> (`remote/acceptor.py:831`, `remote/cloudproxy.py:221`). Desktop: `SettingsView.tsx`, `ManageTabs.tsx` (ModelsTab),
> `providers/ProviderSetup.tsx`, `providers/OpenRouterSignIn.tsx`, `components/models/*`, `SandboxSection.tsx`,
> `ObservabilitySection.tsx`, `UsagePage.tsx`, `AuditView.tsx`, `CustomizationTab.tsx`, `MachinesSection.tsx`, `useMachineData.ts`, `seal.ts`.
> Status: draft; verify before implementing.
> Paths are relative to `openworker/coworker/` (server) and `openworker/surfaces/gui/src/` (GUI) unless a full path is given.

## 0. Findings that change the plan (read first)

1. **A standalone server is a full machines controller.** `create_app` mounts the join acceptor unconditionally
   (`server/app.py:3816-3836`, `mount_acceptor(app, MachinesRegistry(manager.session_store.db_path), ws_authenticated=…, wallet=manager.secrets, …)`),
   with no `tenant_resolver`, so everything runs in the single org `""` (`acceptor.py:238-241`). It is the same code the desktop uses as controller.
   Linux boxes can run `openworker join https://<server>/j/<token> --name=box` and become machines of this server.
   `GET /v1/capabilities` still answers `{"mode":"desktop"}` (`app.py:316`) and the wallet is the server's own SecretStore, so the GUI's wallet flows apply as-is.
2. **The phone can run the whole controller side from REST + WS with the one token**: arm, device-code approve, list, rename, remove,
   deploy keys by profile *name* (the server seals them itself, `acceptor.py:600-608`), per-machine sessions, and the full per-machine API through the proxy.
   This makes the phone a multi-machine console behind one server URL (§2.12).
3. **Every settings page is per-machine.** The GUI picks a "scope" and rewrites the base to `…/v1/machines/{id}/p` (`api.ts:142-143` `engineBase`).
   So Models, Context, Sandbox, Observability, Customization, Memory, Skills and Usage can all be shown for *any joined machine*
   through the same code as for the server. The mobile client needs one `engineBase(machineId?)` abstraction from day one.
4. **OpenRouter sign-in works from a phone** via the manual-code mode (§2.5). The Origin gate (`app.py:270`) only rejects requests that carry an `Origin`; a native RN request carries none.
5. **Codex (ChatGPT) sign-in can work only with deployment config plus a client trick** (§2.6): the OAuth redirect is the fixed `http://localhost:1455/auth/callback`
   (`providers/codex_auth.py:54`), which on a phone points at the phone. The server already supports container deployments through `COWORKER_OAUTH_CALLBACK_HOST` (`codex_auth.py:46-54`),
   and the app can replay the redirect to the server's port 1455. No server code change, but it needs port 1455 published and reachable.
6. **The "gallery of 13 brands" is really 41 built-in providers plus unlimited custom ones**: 15 explicit descriptors in `providers/registry.py:491-1160`
   (openai, azure, openai-codex, anthropic, gemini, bedrock, vertex, openrouter-account, ollama, llamacpp, vllm, lmstudio, jan, docker, mlx) and 26 OpenAI-compatible vendors via `_compat` / `_responses_compat`
   (ark, ark-agent-plan-cn, zai, deepseek, kimi, minimax, qwen, xai, mistral, meta, sambanova, atlascloud, novita, upstage, sarvam, together, fireworks, openrouter, nebius, orcarouter, nvidia, groq, cerebras, huggingface, cohere, siliconflow).
   The mobile gallery must be **data-driven from `GET /v1/providers`** (fields, help, choices, `show_when`), never a hard-coded list.
7. **The Inbox across machines is assembled client-side** (`api.ts:2098-2128`: local `/v1/inbox` plus every connected machine's inbox through the proxy). Section 03 must reuse the machine registry from this section.
8. `GET /v1/settings` is the one-stop read. It returns the default model, picker models, labels, context windows, `model_ready`, `auto_approve*`, worktree and PDF and compaction values,
   `model_config`, and also `secrets_path` (a host path, `manager.py:6186`) which the phone should never display.

## 1. What this is (user terms)

On the desktop, Settings is a full page with three groups (`SettingsView.tsx:251-286`):

| Group | Tabs (SetTab key) | Scope |
|---|---|---|
| App | General (`appearance`), Voice input (`voice`), Account (`account`), Slack (`slack`), GitHub (`github`) | this computer / this user |
| Machine | Models & Keys (`models`), Connectors, Customization, Context optimization (`context`), Skills, Memory, Sandbox, Observability, Coworkers (`personas`) | the machine picked in the scope selector |
| Inventory | Machines (`machines`) | the fleet |

Outside Settings: **Usage** (`UsagePage.tsx`) and **Activity** (`AuditView.tsx`, the "log" tab) are two tabs of one page; Help hover tooltips (`components/Help.tsx`, no content of its own).
A user sets up model access (provider keys, default model, per-model limits), tunes how the agent behaves (compaction, PDF handling, Auto-Approve, worktrees),
watches what it costs (tokens, never prices) and what it did (audit), and can add Linux boxes that run sessions on their own disk.

## 2. Mobile screens

Navigation shape: **Settings tab, a grouped list**, with a **scope chip** at the top ("This server" or a joined machine) that applies to the Machine group only.
Each row opens a push screen; a single `SettingsRepo(scope)` wraps `engineBase`. Every write shows a result toast and refetches `GET /v1/settings` for the scope.

Control classification used throughout: **[S] server-wide** (affects every client of this server, plus the desktop users if any; show a "Shared by everyone using this server" caption and confirm risky ones),
**[D] device-local** (stored on the phone, no call), **[H] host-only** (excluded or read-only).

### Screen: Settings home
- **Entry points & navigation:** Settings tab. Deep links: model-not-ready banner from the composer opens Models; a push about a machine opens Machines.
- **Layout (mobile, top to bottom):** server header (name, URL host, health dot from `GET /v1/health`, model chip); scope chip (shown when at least one machine exists);
  grouped list: **App** (Appearance and language [D], Voice [D], Account), **Server or machine** (Models and keys, Context, Auto-Approve, Customization, Sandbox, Observability, Connectors → 06, Skills and Memory → 05, Coworkers → 05),
  **Insight** (Usage, Activity), **Fleet** (Machines), **Server** (Servers list / sign out, About and version). Slack and GitHub glance rows appear only when connected → 06.
- **Data loaded:** `GET /v1/settings` (`app.py:2677`, `manager.py:6093`) for the model-ready badge; `GET /v1/machines` (`acceptor.py:470`) for the scope chip.
- **Actions:** row taps navigate. Scope chip: picks `scopeId`; the id selects the base for every request on Machine-group screens. The scope persists per server on the device.
- **States:** loading skeleton; `GET /v1/settings` failure shows "Couldn't read settings" with Retry (`manage.settings_failed`, `ManageTabs.tsx:121-130`); 401 → signed-out; machine offline → scope chip shows "offline" and screens degrade to cached/read-only (see Machines).
- **Desktop parity:** `SettingsView.tsx:251-286` left rail with the scope `<select>` (`settingsx.machine_scope_aria`). Mobile replaces the rail with the list.
- **Copy:** `settings.tab.*`, `settingsx.tab.*`, `settingsx.group.app|machine|inventory`, `settingsx.back_to_app`.

### Screen: Appearance and language (General, device part) [D]
- **Entry points:** Settings home → Appearance.
- **Layout:** Theme segmented (Light / Dark / Auto); Language segmented (System / English / 中文); Text size (Small / Default / Large); a "Run setup again" row is **not** shown (see §4).
- **Data loaded:** none; AsyncStorage keys. Desktop uses `useThemePref`, `getStoredLanguage`, `useTextSize` (`SettingsView.tsx:993-1075`).
- **Actions:** local only. No server call. Language switches via the shared i18n JSON.
- **States:** none.
- **Desktop parity:** `settings.theme*`, `settings.language*`, `settingsx.text_size.*`. Same three controls.
- **Copy:** `settings.theme`, `settings.theme_light|dark|auto`, `settings.theme_auto_help`, `settings.language*`, `settingsx.text_size.title|small|default|large|help`.

### Screen: Behavior (General, server part) [S] with [D] overrides
Cards from `AppearanceSection` (`SettingsView.tsx:1076-1124`). All read from `GET /v1/settings`; all writes are global to the server.

| Control | Server field and write | Class | Mobile treatment |
|---|---|---|---|
| Chat / Code surfaces (`surfaces.chat`, `surfaces.code`) | `POST /v1/settings/surfaces {chat?, code?}` (`app.py:2719`); read as `settings.surfaces` | [S] | Toggles. They only decide which agent entries the **desktop sidebar** shows. On mobile, read the value to decide which agents to offer by default but do not hide agents from the picker. Write allowed (P1). |
| Sidebar layout `nav_layout` (flat / grouped / machine) | `POST /v1/settings/nav-layout {nav_layout}` (`:2739`) | [S] stored, UI-only | **Do not write.** Mobile keeps its own list grouping on the device ([D]). |
| Sessions per group `sessions_peek` (default 5) | `POST /v1/settings/sessions-peek {sessions_peek}` (`:2743`) | [S] stored, UI-only | Not used. Device-local page size. |
| Context bar `context_bar` | `POST /v1/settings/context-bar {context_bar}` (`:2748`) | [S] stored, UI-only | Default = server value; allow a device-local override ("Show context ring in composer"). Write to server only on an explicit "Apply to all devices". |
| Hide live reasoning `hide_reasoning_running` | `POST /v1/settings/hide-reasoning {hide_reasoning_running}` (`:2753`) | [S] stored, UI-only | Same hybrid as context bar. Cross-ref section 02 (reasoning stream). |
| Scratch folder `scratch_base` | `POST /v1/settings/scratch-base {path}` (`:2724`) | [S] + [H] path on host | Editable text field, labelled "Folder on the server". No picker. Validate by the `{ok,error}` reply. Confirm before change. |
| Feature worktrees | `POST /v1/settings/worktrees {…}` global defaults; `POST /v1/settings/worktrees/repo {path, settings}` per repo (`:2730,2734`); read via `worktree_settings_payload()` in `GET /v1/settings` | [S] + [H] paths | Where (in repo / sibling / custom), custom dir (typed, no Browse), branch prefix, setup command, fetch first, cleanup, prune days. Per-repo override only from a repo path typed or chosen from `GET /v1/workspaces/recent` (section 01). Setup command is shell run on the server: show a warning and require confirm. |
| Trusted workspaces list | `GET /v1/workspaces/trusted`, `POST /v1/workspaces/trust {path, trusted:false}` (`api.ts:251-261`, `app.py:818,822`) | [S] | List with "Revoke" (swipe action). Owned by section 01; shown here for parity with `TrustedWorkspacesCard` (`SettingsView.tsx:1125`). |
| Auto-Approve flag and reviewer | see Auto-Approve screen | [S] | See below. |
| Compaction, PDF | see Context screen | [S] | See below. |
| Open at login, keep awake, update check | Tauri only (`SettingsView.tsx:1089-1111`) | [H] | **Excluded**, §4. |
| Experimental connectors | `POST /v1/settings/experimental-connectors {value}` (`:2715`); read `experimental_connectors` | [S] | Admin toggle, hidden behind "Advanced" (P2). Cross-ref 06. |
| `onboarded` | `POST /v1/settings/onboarded {value}` (`:2711`) | [S] | Read only: if `onboarded:false` and `any_model_ready:false` the app shows its own first-run (see Models). **Never write `false`**, since that would re-trigger the desktop onboarding for desktop users of the same server. Write `true` after the mobile first-run completes (P1). |

- **States:** each card saves on change (toggle) or with a Save button (worktrees, scratch). Error shapes: `{ok:false,error}` in the body with HTTP 200.
- **Copy:** `settings.sidebar_card_*`, `settings.context_bar_title|desc`, `settings.hide_reasoning_title|desc`, `settings.files_*`, `settings.scratch_placeholder`, `settings.worktrees_*`, `settings.trusted_workspaces*`, `settings.trust_*`.
- **E2E to mirror:** `settings.spec.ts`, `settings-routes.spec.ts`.

### Screen: Account
- **Entry points:** Settings home → Account.
- **Layout:** a standalone server has **no user accounts**, so the screen is "Connected server": URL, health, model, app version of the server if exposed by `GET /v1/health`, "Sign out of this server" (deletes the stored token), "Switch server".
  The desktop's "OpenWorker Cloud sign-in" card (`DesktopCloudCard`, `SettingsView.tsx:924`) and hosted org cards (`HostedAccountCards`, `:869`) belong to section 06 and are hidden unless `GET /v1/capabilities` says otherwise.
- **Data loaded:** `GET /v1/health` (tokenless, `app.py:240`, route `:318`), `GET /v1/capabilities` (`app.py:310`).
- **Actions:** sign out = local wipe of the Keychain entry. No server call.
- **States:** offline → last-known info with a banner.
- **Desktop parity:** `settingsx.account.*`. The `me`/org cards do not apply.
- **Copy:** `settingsx.account.signed_in_as`, `settingsx.account.no_signin_service`.

### Screen: Voice
- **Not a server feature.** The Voice tab (`SettingsView.tsx:596-815`) downloads a local Whisper model through Tauri and is marked desktop-only (`settings.voice_desktop_only`, `:720`). The server has no STT.
- **Mobile:** a small screen with the on-device dictation language and permission status (iOS Speech / Android SpeechRecognizer). All [D]. No routes. Cross-ref section 02 composer.

### Screen: Models and keys (provider gallery)
- **Entry points:** Settings home → Models and keys; composer "No model connected" chip; machine scope chip.
- **Layout (top to bottom):**
  1. Default model card (label from `model_labels`, a "ready / not ready" pill from `model_ready`, tap to change).
  2. Search field and **provider groups** (`components/models/ProviderGroups.tsx`): "Connected" first, then "Available". Each row = brand mark, title, status pill (key saved / from env var / signed in / local server running), "N new models".
  3. Footer rows: "Add a custom provider", "Per-model settings".
  4. Composer picker card (`ComposerPickerCard`, `ManageTabs.tsx`): the picker models with remove (swipe) and "Add model".
- **Data loaded:** `GET /v1/providers` (`app.py:2554`, `manager.py:4601`): per provider `name, title, needs_key, fields[{key,label,secret,required,help,placeholder,default,choices,show_when}], recommended_model, blurb, auth ("oauth" for codex and openrouter-account), kind ("local"/"subscription"), configured, values (non-secret only), key_source ("store"/"env"), env_key, suggested_models, key_set_at, last_used_at, is_custom, new_models, alive (local), signed_in/account (oauth), setup_here and managed (llamacpp)`.
  Plus `GET /v1/settings` for `models`, `model`, `model_labels`, `model_context_windows`, `model_verification`, `model_picked_anyway`, `any_model_ready`, `model_ready`, `has_key`, `source`.
- **Actions:**
  - Open provider → provider form (below).
  - Change default → `POST /v1/settings/default-model {model}` → `{ok,error?,model}`; refetch settings. Cross-ref section 02 for the per-session `set_model`.
  - Remove a picker model → `POST /v1/settings/models/remove {model}`.
  - Add a picker model → "Pick a model" sheet (below).
- **States:** loading; empty ("No providers connected": show the gallery with the recommended three); settings fetch error with Retry; `any_model_ready:false` → persistent banner.
- **Desktop parity:** `ManageTabs.tsx:100-230` (ModelsTab), `ProviderGroups.tsx`, e2e `provider-keys.spec.ts`, `persona-models.spec.ts`, `model-switch.spec.ts`. On mobile the gallery is a list (not a card grid) with search, since 41+ providers.
- **Copy:** `manage.*`, `provider.*`, `settings.models_sub`, `settings.tab.models`.

### Screen: Provider form (set key, test, remove)
- **Entry points:** gallery row.
- **Layout:** brand mark, blurb, one input per `fields[]` entry: `secret:true` → `secureTextEntry` and "Paste" button; `choices` → radio list (with `desc`, `tag`, `command` shown as selectable monospace); `show_when` drives conditional fields;
  `default` prefilled (e.g. endpoint for OpenAI-compatible vendors). Below: **Test** (or **Detect** for keyless local servers), **Save**, "Remove key" (only when `key_source == "store"`, `ps.removeKey`, matches the #742 rule), key hygiene line ("Saved 12 Nov · last used 2 h ago").
- **Data loaded:** the provider's descriptor from the list above. For a keyed provider with a saved key the secret field shows a "Key saved" pill, never a value (`get_providers` never returns secrets, `manager.py:4602`).
- **Actions:**
  - **Test:** `POST /v1/providers/verify {name, fields}` (`app.py:2630`) → `{ok, error?, warning?}`. Read-only; does not save. Runs off-loop on the server (a live HTTP probe), so allow 20 s.
  - **Save:** `POST /v1/providers {name, fields}` (`app.py:2558`) → `{ok, error?, provider, recommended_model}`. The server also adds the recommended model to the picker and may set the default (`manager.set_provider`). After success, refetch providers and settings; show "Added <model>".
  - **Remove key:** `DELETE /v1/providers/{name}` (`:2575`).
  - **Detect (keyless: ollama, llamacpp, vllm, lmstudio, jan, docker, mlx):** `POST /v1/providers/verify {name, fields:{base_url}}`; success marks it live (`provider.detect_btn`).
  - Legacy one-key path `POST /v1/settings/model-key {api_key}` (`app.py:2681`) writes the OpenAI profile only. **Do not use**; use `POST /v1/providers {name:"openai"}`.
  - Client-side key sniffing `detectProvider(key)` (`api.ts:3123`) mirrors the server's `detect_provider`. It is pure TS, so copy it to guess the provider when the user pastes a key in the first-run flow.
- **Security (key from phone to server is allowed):** the key crosses once, in the POST body, over the same channel as the token. Rules: refuse to send keys on plain `http://` unless the host is a Tailscale/LAN address and the user confirms;
  keep the key only in component state (no persistence, no logs, no crash-reporter breadcrumbs); require device authentication (biometric) before opening this screen; clear the field after save; never put keys in deep links.
  Note the server stores it in its SecretStore (`secrets.py`); `GET /v1/providers` only ever answers a `key_set_at` date and `key_source`.
  Also `GET /v1/providers/{name}/models` and `/catalog` use the saved key server-side; no key leaves the server.
- **States:** testing spinner; `warning` shown as amber (key valid but a caveat); `error` red, fixed line (`ps.verify.state`); duplicate-save guard; offline disables Save.
- **Desktop parity:** `providers/ProviderSetup.tsx:341-759` (gallery and `ProviderForm`), `provider.tested_saved_pill|detected_pill|test_btn|detect_btn`.
- **Copy:** `provider.*` (52 keys in en.json), `manage.key_*`.

### Screen: Custom provider (OpenAI-compatible)
- **Entry points:** gallery footer.
- **Layout:** Name (display title, up to 80 chars), Route prefix (slug `^[a-z][a-z0-9_-]{0,31}$`, immutable, becomes the model prefix `slug:model`), Endpoint (https URL; rules from `_custom_endpoint_error`), API key.
  After creation: "Fetch models from server" and a checklist (ModelChecklist) to tick which model ids to add.
- **Actions:** `POST /v1/providers/custom {name, title, fields:{base_url, api_key}}` (`app.py:2568`) → `{ok,error?,provider}`; then `GET /v1/providers/{name}/models` (`app.py:2582`, `local_model_facts`) to list ids; `POST /v1/settings/models/add {model:"slug:id"}` per tick.
  Delete = `DELETE /v1/providers/{name}`.
- **States:** prefix already in use → `{ok:false,error:"That route prefix is already in use."}`; endpoint rule failure inline.
- **Desktop parity:** `CustomProviderForm` in `ManageTabs.tsx`, e2e `custom-provider.spec.ts`. Phase P2.

### Screen: Pick a model (add, verify, configure)
- **Entry points:** composer "Pick or configure a model", Models → "Add model", a picker row tap (configure).
- **Layout:** step 1 provider, step 2 list of the provider's own catalog (`rows` = chat models with context, tools, reasoning, image, PDF badges, "recommended", "new", "retires on"), a collapsed "Set aside" group (embedding, image, speech... with the reason), a "type a model id" row.
- **Data loaded:** `GET /v1/providers/{name}/catalog?refresh=` (`app.py:2586`, 20 s timeout in GUI) → `{ok, configured, listing:"live"|"none"|"error", rows[], set_aside[], new[], not_on_key[], fetched_at}`; `GET /v1/providers/{name}/models` for local servers (`LocalModelRow`: size, tools, thinking, vision, `fit` runs_well/tight/too_large).
- **Actions:**
  - Add: `POST /v1/settings/models/add {model, anyway?}` → `{ok, error?, reason?:"not_on_key"|"unavailable", suggestions?, …settings}`. `anyway:true` is "Use anyway" on a set-aside row (marked "Your pick · untested").
  - Remove: `POST /v1/settings/models/remove {model}`. Make default: `POST /v1/settings/default-model {model}`.
  - Refresh list: same catalog call with `refresh=true`.
- **States:** `listing:"none"` shows the provider's reason; `listing:"error"` keeps last good rows with a note; `not_on_key` rows show a lock.
- **Desktop parity:** `components/models/PickModelDialog.tsx`, `ProviderModels.tsx`, `LocalModels.tsx`; e2e `session-model-settings.spec.ts`, `persona-models.spec.ts`. Phase P1 (add and default), P2 (set-aside and "Use anyway").
- **Copy:** `pick.*` (47 keys), `models.*`.

### Screen: Per-model settings
- **Entry points:** model row "Settings" in Pick a model, or Models → "Per-model settings".
- **Layout:** fields present for that model only: Context size, Max output, Thinking toggle, Reasoning effort (low/medium/high), Temperature, Top-p, Compaction threshold %, "Default for new sessions". Each field shows `from: "user" | "recommended"` as a caption, plus the recommendation block (`context_max`, `context_for_agents`, source link) and, for a local model, storage/memory facts (`storage_total_bytes`, `model_memory_bytes`, `runs_well_up_to_bytes`).
- **Data loaded:** `GET /v1/settings/model-config?model=<id>` (`app.py:2699`; id in the query because ids carry `:` and `/`) → `ModelConfigView`. Bulk: `settings.model_config` in `GET /v1/settings`.
- **Actions:** `POST /v1/settings/model-config {model, values:{context_size?, max_output_tokens?, thinking?, reasoning_effort?, temperature?, top_p?, compaction_threshold_pct?, default?}}` (`:2703`); a null value clears one field; `POST /v1/settings/model-config/remove {model}` resets all (`:2707`).
- **Class:** [S]; changes apply to everyone and to the next request (Ollama `num_ctx`). Warn: "Applies to all sessions on this server."
- **Desktop parity:** `PickModelDialog.tsx` configure mode, `docs/model-settings.md`. Session-level model override is section 02 (`set_model`, composer). Phase P2.

### Screen: OpenRouter account sign-in
- **Entry points:** Models → OpenRouter account provider (name `openrouter-account`, `auth:"oauth"`).
- **Trace (verified):** `start(manual=true)` skips the loopback listener and returns `authorize_url = https://openrouter.ai/auth?code_challenge=…&code_challenge_method=S256&key_label=OpenWorker` (`openrouter_auth.py:80-111`).
  The PKCE verifier stays on the server. The user signs in on openrouter.ai in the phone's browser, which displays an authorization code. The user pastes it, and `complete(code, attempt_id)` exchanges it server-side, stores the key as `provider:openrouter-account`, and fires `openrouter_changed` which adds the recommended model and may switch the default (`app.py:193-208`). The attempt expires after 600 s (`openrouter_auth.py:77-78,111`).
- **Layout:** "Sign in with OpenRouter" button; waiting state with "Reopen browser", Cancel, and a code field with Connect; connected state with Disconnect and "Manage or revoke keys on OpenRouter" link.
- **Actions:**
  1. `POST /v1/providers/openrouter-account/signin {manual:true}` → `{connected, authorizing, attempt_id, authorize_url, error}`. **Always send `manual:true`.** The non-manual mode starts a listener on the *server's* 127.0.0.1 (`openrouter_auth.py:96-109`) that the phone's browser can never reach.
  2. Open `authorize_url` with `expo-web-browser` / `Linking.openURL`.
  3. Poll `GET /v1/providers/openrouter-account/status` every 2 s (as `OpenRouterSignIn.tsx:29-43`) for `connected`.
  4. `POST /v1/providers/openrouter-account/complete {code, attempt_id}` → status; `error` text on failure.
  5. `…/cancel`, `…/disconnect` (POST, no body).
- **Origin gate:** the middleware 403s `/v1/providers/openrouter-account/*` when an `Origin` header is present and not in the allow-list (`app.py:270-275`). React Native `fetch` sends no `Origin`, so it passes. **Do not route these calls through a WebView or a web build.**
- **States:** `error` strings: "This sign-in attempt is no longer available.", "Enter a valid authorization code.", "OpenRouter sign-in failed. The code may have expired...". Connection errors → `openrouter.unreachable`.
- **Desktop parity:** `providers/OpenRouterSignIn.tsx`, e2e `openrouter-signin.spec.ts`. The alternative on mobile is the plain `openrouter` API-key provider (works with `POST /v1/providers`). Phase P2.
- **Copy:** `openrouter.*` (12 keys).

### Screen: ChatGPT (Codex) sign-in
- **Entry points:** Models → "OpenAI Codex (ChatGPT subscription)" (`openai-codex`, `kind:"subscription"`, `auth:"oauth"`).
- **Trace (verified):**
  - `POST /v1/providers/openai-codex/signin` (`app.py:2638`) returns `{ok:true, started:true}` at once and runs `codex_auth.sign_in` as a background task (`manager.py:5019`).
  - `sign_in` binds a callback server on `callback_host():1455` (`codex_auth.py:399`), builds the authorize URL with `redirect_uri=http://localhost:1455/auth/callback` (`:54,111`), publishes it as `last_authorize_url` (`:425`), calls `webbrowser.open` **on the host** (`:430-433`), then waits up to 300 s for the redirect (`:46`).
  - `GET /v1/providers/openai-codex/status` (`manager.py:5043`) exposes `{signed_in, account, authorizing, last_error, authorize_url}`, so the phone can read the URL.
  - Consequence: the browser that completes the login is on the phone, so `localhost:1455` is the phone, not the server. Out of the box the sign-in cannot finish.
- **What makes it work (no server code change):**
  1. The deployment sets `COWORKER_OAUTH_CALLBACK_HOST=0.0.0.0` (`codex_auth.py:46-53`, written for containers) and publishes port 1455 to the phone's network (Tailscale or LAN; do not expose publicly).
  2. App flow: call signin; poll status for `authorize_url`; open it in the system browser; after login the browser tries `http://localhost:1455/auth/callback?code=…&state=…` and fails to connect.
     The app asks the user to **paste that address-bar URL** (or captures it from an in-app WebView navigation hook), rewrites host to `<server-host>:1455`, and sends one native `GET`.
     The server's handler validates `state` against its expected value (`codex_auth.py:372-384`) and exchanges the code with its PKCE verifier. Keep polling status until `signed_in`.
     The port-1455 listener is unauthenticated by design (the `state` is the secret), so never log the pasted URL.
  3. iOS `ASWebAuthenticationSession` cannot capture an `http://localhost` redirect (needs a custom scheme); use a WebView or the paste fallback. OpenAI's login page may refuse embedded WebViews: paste is the safe default.
- **Where it cannot work:** a server whose port 1455 is loopback-only or unreachable (default install, or Docker without `-p 1455:1455`). The app must detect failure after a 10 s probe of `http://<host>:1455/` and show "Sign in with ChatGPT on the server's machine instead" with the instructions. Also "Port 1455 is already in use" (`PORT_BUSY_ERROR`, a running Codex CLI) arrives as `last_error`.
- **Other actions:** `POST /v1/providers/openai-codex/signout` (`app.py:2672`) → `{ok, had_tokens, default_model?}` (the default may move off Codex).
- **Desktop parity:** `OAuthSignIn` in `ProviderSetup.tsx`; `api.ts:2781-2793`. No dedicated e2e. Phase P2, flagged "needs deployment config", otherwise classified X-for-default-install.
- **Copy:** `provider.*` sign-in keys.

### Screen: Local models and llama.cpp
- **Class:** the server's own hardware: **[H] host administration**. Mobile gets a **read-only status** (P1) and a few safe actions (P2).
- **Layout:** "Your system" card (processor, graphics, memory, storage, "largest model that runs well"); per local provider (ollama, llamacpp, vllm, lmstudio, jan, docker, mlx) a table of `LocalModelRow`s with fit badge, tools/thinking/vision chips, "Add to picker", "Settings".
  llama.cpp page: setup phase, installed server, chosen GGUF, running model, autostart switch.
- **Data loaded:** `GET /v1/system` (`app.py:2592`, `local_machine.system_facts`), `GET /v1/providers/{name}/models`, `GET /v1/llamacpp/setup` (`:2597`, poll while installing; only when the provider row has `setup_here:true`, which is Mac only, `get_providers` `manager.py:4649-4656`).
- **Actions (phase):**
  - Add or remove local models to the picker: `POST /v1/settings/models/add|remove` (P1).
  - llama.cpp `POST /v1/llamacpp/install` (no body), `/start {choice}`, `/stop`, `/cancel`, `/autostart {on}` (P2, hidden unless `setup_here`; start loads a model into the server's RAM/VRAM and can be heavy, so confirm).
  - **`POST /v1/llamacpp/pick-file`**: opens a native file dialog **on the server's screen** (`llamacpp_setup.pick_gguf_file`) and blocks the worker thread. **Not on mobile (X).** Alternative: choose from the recommended list (`choice`) the setup overview returns.
- **States:** phase machine from `GET /v1/llamacpp/setup` (polled 2 s); local server not answering → `alive:false`, table hidden.
- **Desktop parity:** `components/models/LocalModels.tsx`, `LlamaCppSetup.tsx`; e2e `llamacpp-setup.spec.ts`, `local-server-help.spec.ts`.
- **Copy:** `llamacpp.*` (62 keys), `manage.local_*`.

### Screen: Context optimization (compaction, PDF)
- **Class:** [S].
- **Layout:** Compaction card: "Compact at N % of the window", "or at N tokens (smaller of the two)", "Summarizer model" picker (`""` = the session's own model); Token savings card: PDF fallback (Extract text / Send as images), "Max pages", "Max size MB".
- **Data loaded:** `GET /v1/settings` fields `compaction_threshold_pct`, `compaction_cap_tokens`, `compaction_model` (`compaction_settings_payload()`), `pdf_fallback`, `pdf_max_pages`, `pdf_max_mb` (`pdf_settings()`); model options from `settings.models` and `model_labels`.
- **Actions:** `POST /v1/settings/compaction {compaction_threshold_pct?, compaction_cap_tokens?, compaction_model?}` (`app.py:2865`); `POST /v1/settings/pdf {pdf_fallback?, pdf_max_pages?, pdf_max_mb?}` (`:2793`). Per-model compaction threshold overrides the global one (per-model settings screen).
- **States:** numeric validation errors come back as `{ok:false,error}`.
- **Desktop parity:** `CompactionCard` (`SettingsView.tsx:1335`), `TokenSavingsCard` (`:1248`), `settings.tab.context`; e2e `compaction.spec.ts`. The composer reads PDF thresholds via `POST /v1/attachments/inspect-pdf` (section 02). Phase P1.
- **Copy:** `settingsx.compaction.*`, `settings.token_savings*`, `settings.pdf_*`.

### Screen: Auto-Approve (reviewer)
- **Class:** [S] security-relevant (decides what runs without a human). Hide behind a confirm and device auth.
- **Layout:** Enable switch ("Add an Auto-Approve mode"), Shadow switch ("Record what the reviewer would decide; you still decide"), Reviewer picker (session model / OpenAI Decisions / TypeSafe Jev) with key field when a decision-model reviewer is chosen (shows "Key set" from `auto_approve_reviewer_keys`), Shadow summary card (30 days: decided, stopped, matched), "Export" button (see below).
- **Data loaded:** `GET /v1/settings`: `auto_approve`, `auto_approve_shadow`, `auto_approve_reviewer`, `auto_approve_reviewer_keys`; `GET /v1/settings/auto-approve-shadow-summary` (`app.py:2783`) → counts (`ShadowSummary`, `api.ts:1450`).
- **Actions:** `POST /v1/settings/auto-approve {auto_approve}` (`:2758`), `/auto-approve-shadow {auto_approve_shadow}` (`:2765`), `/auto-approve-reviewer {auto_approve_reviewer}` (`:2771`), `/auto-approve-reviewer-key {reviewer, api_key}` (`:2777`, never echoed, same key-handling rules as provider keys).
  `POST /v1/settings/auto-approve-shadow-export` (`:2788`) writes a CSV **on the server** and returns `{ok, path, rows}`; there is no download route, so the phone can only say "Saved on the server at <path>" (X for retrieving the file; low value, keep behind a "Show export" advanced row).
- **Effect on mobile:** `auto_approve:true` is what unlocks the "auto-approve" permission mode in the session mode picker (section 02) and in unattended behaviour (section 03). `dangerously-*` modes stay hidden (feature map §3.2).
- **Reviewer stats:** `GET /v1/observability/approver` (see Usage). Phase P2 for toggles and keys, P1 for read-only summary.
- **Desktop parity:** `AutoApproveCard` (`SettingsView.tsx:1515-1725`), `settingsx.auto_approve.*`.

### Screen: Customization (web search)
- **Class:** [S] per scope.
- **Layout:** Search provider radio (DuckDuckGo first, then keyed providers) with key rows ("Key saved" / "From env var X" / "Add key" with `key_url` link), "Use provider for fetch" switch (only when `supports_fetch`).
- **Data and actions:** `GET /v1/web-search` (`app.py:2520`) → `{provider, fetch_via_provider, providers[{name, display_name, key_mode, key_url, has_key, key_source, key_env, supports_fetch}]}`;
  `POST /v1/web-search {provider}`; `PUT /v1/web-search/keys/{name} {api_key}`; `DELETE /v1/web-search/keys/{name}`; `POST /v1/web-search/fetch-via-provider {enabled}`. Failures are HTTP 400 `{ok:false,error}`.
- **Desktop parity:** `CustomizationTab.tsx`, e2e `customization.spec.ts`. Phase P2. Keys follow the provider-key rules.

### Screen: Sandbox (read-mostly)
- **Decision:** **read-only status on mobile (P1), with a short list of guarded edits (P2); host setup stays on the host.** Reason: the sandbox is the security wall around the agent's shell and file tools. Weakening it from a phone (provider `direct`, network "allow everything", credential grants that mount host files) is exactly what a stolen token would do. The phone already holds a token that can start sessions, so this adds risk without much value.
- **Layout:** Provider card (effective provider, `refused` message in red, three providers with `usable`/`why`/`state`), Network profile (name, allowed sites by group, extra hosts), Credential grants (name, path kind), Toolchains, and for OpenShell the readiness checklist.
- **Data loaded:** `GET /v1/settings/sandbox` (`app.py:2804`, `sandbox/settings.py:61-91`) → `{platform, provider, effective_provider, refused, providers[], windows_setup, network_profile, network_profiles[], network_sites[], network_hosts[], credentials[], credential_presets[], toolchains[], config_path}`;
  `GET /v1/settings/sandbox/readiness` (`:2823`, off-loop CLI calls, 5 s budget) → `{platform, supported, steps[{key,ok,…}], all_ok}`; `GET /v1/settings/sandbox/setup` (`:2830`) → job state.
  Also the per-session `ready.sandbox` and `sandbox_preparing/ready` events (section 02) drive the session chip.
- **Actions (P2, each behind confirm + device auth, copy "This changes isolation for every session"):**
  - `POST /v1/settings/sandbox {provider?, network_profile?, network_hosts?, credentials?, toolchains?}` (`:2812`) → `{ok,error?,rebuilt_sessions?}`. A provider change drops live engines; reconnect the open session socket for every id in `rebuilt_sessions` (as `onSandboxProviderChanged` does on desktop).
    Allow-list edits (`network_hosts`) are the safest write and the most useful ("let it reach github.com"). **Do not offer** switching to `direct` or "allow everything" without a second confirm. Credential grants take host paths: read-only on mobile.
  - `POST /v1/settings/sandbox/setup` and `…/cancel` (`:2836,2844`): starts the OpenShell setup job that "fixes what the app may fix (never as root), hands the rest over as commands, downloads the image". Mobile can start, poll, and display the shell commands to run on the host. P2.
  - **`POST /v1/settings/sandbox/windows/setup` and `/windows/remove`** (`:2850,2859`): trigger a UAC elevation prompt **on the host screen** and block until Windows answers. X (host, and only Windows).
- **Desktop parity:** `SandboxSection.tsx` (1327 lines), `SettingsView.sandbox.test.tsx`, `SandboxChip` in the session view. Copy `settingsx.sandbox.*`, `sandboxchip.*`.

### Screen: Observability settings (recordings)
- **Class:** [S] per scope. Recording settings decide what content is retained and whether it is sent to a third party.
- **Layout:** Record on/off, Keep for (7 / 30 / 90 days), Destination (Off / Langfuse host + public + secret key / OTLP URL + up to 8 named headers), "What to include" (messages, tool input and output, context, names), content notice, status card (state off/sending/retrying/failed/managed; sent, sent today, failed, dropped, last error; "outside sessions today" calls and tokens), "Send test", managed-by banner.
- **Data loaded:** `GET /v1/observability/settings` (`app.py:894`, `observability/export.py:623`) → `{record, retention_days, destination, include, secrets (masked hints), managed, notice}`; `GET /v1/observability/status?day_start_ms=` (`:907`; pass the phone's local midnight).
- **Actions:** `PUT /v1/observability/settings {record?, retention_days?, destination?, include?, secrets?}` (`:898`; status 400 on a bad address or `retention_days`, **409 when managed by a policy**); `POST /v1/observability/test` (`:903`) → `{ok,status,text,ms}`.
  Keys and header values are write-only (answers carry masked hints). Same key-handling rules as provider keys. Warn when turning on `tool_io` / `messages` with an external destination ("conversation content leaves the server").
  Per-session recording download `GET /v1/sessions/{id}/recording` is section 02.
- **Desktop parity:** `ObservabilitySection.tsx`, e2e none dedicated (covered in `obs3.test.ts`). Phase P2 (status read-only P1).
- **Copy:** `settingsx.tab.observability`, `obs.*` (86 keys).

### Screen: Usage
- **Entry points:** Settings home → Usage; session turn footer "Steps" (section 02) links here.
- **Layout (top to bottom):** period segmented (Today / 7 days / 30 days; the desktop builds local-day boundaries, `localDays(period, now)`), optional coworker filter, four tiles (Tokens with delta vs previous period, Turns with automation runs, "With issues" %, Median active time), per-day bar chart (with "overhead" strip), "By coworker" table, "By machine" table with live / cached ("offline as of hh:mm") / offline state, "Heaviest turns" list (open → session steps), "Ratings" card (thumbs-down turns with reasons), "Approver" strip (reviewer counts, shadow checks).
  On a phone, the tables become cards; charts via a lightweight SVG library. Tokens only, never prices (server design rule, `app.py:922`).
- **Data loaded** (`UsagePage.tsx:96-125`, `api.ts:4818+`): all `GET`, query `from` and `to` in epoch ms.
  - `/v1/observability/rollup?from&to&group=all|day,purpose|persona_id,task_id&days=<JSON [[label,startMs,endMs]…]>&persona_id=&team_id=&task_id=` (`app.py:924`; `days` is required when `group` contains `day`; 400 `{error}` when `to <= from`).
  - `/v1/observability/turns?from&to&order=tokens&limit=20&persona_id=` (`:938`; only `order=tokens` is valid).
  - `/v1/observability/approver?from&to&persona_id=` (`:949`), `/v1/observability/ratings?from&to&persona_id=` (`:957`).
  - For each connected machine: the same rollup through `/v1/machines/{id}/p/v1/observability/rollup`. If the machine is offline the controller answers the **cached** last result with `cached.as_of` (`acceptor.py:772-777,820-829`); label it.
- **Actions:** open a heavy turn → section 02 steps (`turn_id`, `session_id`); filter by coworker (names from the response's `names`).
- **States:** loading, error ("p3.usage.load_error"), `unreported > 0` shows "≥" prefix, `kept_from` retention note, `deleted_session_turns` note.
- **Desktop parity:** `UsagePage.tsx`, `usage.ts`, `obs3.ts`, e2e `usage-chip.spec.ts`. Phase P1 (tiles, per-day, heaviest, by-machine), P2 (ratings, approver, coworker filter).
- **Copy:** `p3.usage.*`, `p3.ratings.*`, `p3.ap.*`.

### Screen: Activity (audit log)
- **Entry points:** Settings home → Activity; approval card "changes made without asking" link carries `call_id` (OPE-238).
- **Layout:** filter chips (session, connector, tool), a chronological list: tool name (mono), `connector · stage/status · timestamp`, `session`, approval, resource line; tap a row for detail; tap session id → open session.
- **Data loaded:** `GET /v1/audit?limit=100&session_id=&connector=&tool=&call_id=` (`app.py:2493`) → `{events[]}` (fields in `AuditEvent`, `api.ts:1115-1135`). No cursor: re-query with a larger `limit` (cap the UI at 500).
- **States:** empty ("audit.no_events"); active `call_id` filter shows a clearable chip.
- **Desktop parity:** `AuditView.tsx` + `AuditView.tabs.test.tsx`. Machine scope: `GET /v1/machines/{id}/p/v1/audit` (GUI's `getAudit` uses only the local base; optional on mobile). Phase P1.
- **Copy:** `audit.*` (13 keys), `p3.usage.tab_log|tab_usage`.

### Screen: Machines (fleet)
Everything below runs against the **standalone server as controller**.

- **Entry points:** Settings home → Machines; scope chip; "Run on" chip in the new-session setup row (section 02).
- **Layout:** "This server" row (always available), then machine rows: name, online dot, last seen ("3 min ago"), joined date, version, key fingerprint (first 16 hex), `provenance` tag, "Keys" chip. Row swipe: Rename, Remove (disabled while connected). Bottom actions: **Add a machine**, **Approve a machine** (enter code). Union/cloud sections are hidden (section 06).
- **Data loaded:** `GET /v1/machines` (`acceptor.py:470`) → `{machines:[{id,name,fingerprint,app_version,enrolled_by,provenance,provenance_ref,created_at,last_seen,connected,seal_pubkey,seal_fingerprint}], armed}`. Poll every 5-10 s while the screen is open and every 2 s inside Add-a-machine.
- **Actions:**
  - **Rename:** `PATCH /v1/machines/{id} {name}` (`:480`) → `{machine:{id,name}}`; 400 name required; 409 duplicate name.
  - **Remove:** `DELETE /v1/machines/{id}` (`:502`) → `{removed}`; **409 if connected** ("it must leave (or go offline) first"). The user runs `openworker machine leave` on the box (`joiner.py:1310`) or stops its service, then removes the row.
  - **Add a machine (arm):** `POST /v1/remote/arm` (`:295`) → `{join_url, expires_at, ttl_seconds:600}`. Show the one-line command `openworker join <join_url> --name=<box>` with Copy / Share. Poll `GET /v1/machines` until a new `id` appears and `connected`; then optionally provision keys. On close or expiry `DELETE /v1/remote/arm` (`:308`; clears all tokens).
    **Caveat:** `join_url` is built from `request.base_url` (`acceptor.py:300`). Behind a TLS reverse proxy that uvicorn does not trust (`forwarded_allow_ips` defaults to 127.0.0.1; `server/run.py:253` passes no proxy options) the URL may come back as `http://…`, while the box then dials `ws://` against an https-only endpoint.
    **Fix on the client:** take only the token (last path segment) and rebuild `https://<the server URL the app is configured with>/j/<token>`.
  - **Approve a machine (device-code flow):** a box runs `openworker auth join <server-url>` and prints a code like `ABCD-2345`. The phone lists pending requests with `GET /v1/remote/device` (`:379`; single-org servers only; `{requests:[{user_code,name,fingerprint,created_at,expires_at}]}`) or looks one up by typed code `GET /v1/remote/device/{code}` (`:401`), shows name and fingerprint and the instruction "check the fingerprint matches `openworker machine status`", then `POST /v1/remote/device/{code}/approve` or `/deny` (`:418,451`) → `{ok}`; 404 "unknown or expired code".
    Approval mints the join token bound to the box's fingerprint (`acceptor.py:430-441`); the box picks it up by polling `POST /v1/remote/device/poll` (tokenless). TTL 15 min. Nice mobile use: push or deep link "Approve machine X?" (needs the box's name, which is in the request).
  - **Provision / deploy model keys to a machine:** `GET /v1/wallet` (`:528`) → `{profiles:[{profile,type,account,expired}]}` (names and types only). The user ticks profiles, then `POST /v1/machines/{id}/secrets {profiles:[names]}` (`:566`).
    The **server** resolves the values from its own SecretStore, seals them to the machine's pinned `seal_pubkey` and pushes (`acceptor.py:600-608`), returning `{ok, deployed[]}`. **No client crypto is needed** because `hasWallet()` is true on a standalone server.
    Errors: 503 machine offline, 409 "no pinned sealing key yet — reconnect it once", 400 profile not in wallet, 502 deploy failed, 403 `key_push_disabled` (only with an embedder policy).
    `GET /v1/machines/{id}/secrets` (`:538`) → ledger rows `{profile, deployed_at, stale, missing_from_wallet}`; `DELETE /v1/machines/{id}/secrets {profiles}` (`:778`) revokes (503 if offline).
    **Client-sealed deploy** (`sealed_b64` in the same POST, `connect-sealed`, `managed-grant-sealed`) exists for wallet-less hosted backends; it needs the exact seal format of `seal.ts` (X25519 + HKDF-SHA256 with info `openworker-seal-v1‖eph_pub‖recipient_pub` + ChaCha20-Poly1305, zero nonce; libraries `@noble/curves`, `@noble/hashes`, `@noble/ciphers`, which run in RN given a `getRandomValues` polyfill).
    Only needed to push a value that is *not* in the server's SecretStore (a key typed on the phone that should never touch the server). P2, optional. `connect-sealed` pushes connector fields to a box: cross-ref 06.
  - **Open a machine's data:** the machine's sessions list `GET /v1/machines/{id}/sessions` (`:930`) → `{sessions, live}` (snapshot when offline); one transcript `GET /v1/machines/{id}/sessions/{sid}/messages` (`:898`) → `{messages, live, cached}` (read-only cached copy while offline).
- **Machine as a base URL (the main capability):**
  - REST: `ANY /v1/machines/{id}/p/{path}` for GET/POST/PUT/PATCH/DELETE (`acceptor.py:831`) forwards method, path, query, body and content-type, and returns status, body and content-type. Errors: 404 unknown machine, 503 offline or disconnected, 504 timed out.
    Only `Content-Type` is forwarded (no custom headers); the box sees `actor=""` on a standalone server.
  - WebSocket: `wss://<server>/ws/machines/{id}/p/ws/session/{sid}?workspace=&agent=` (`acceptor.py:1222`) behaves as the box's `/ws/session/{sid}`: same token subprotocol `["openworker", <token>]`, same Origin gate (no Origin from native), server answers with subprotocol `openworker` when offered.
    Close 1008 = unauthenticated or unknown machine; **1013 = machine offline, retry later**; 1001 = the machine went away. **Text frames only** are bridged.
    Open question: whether the box's 4403 "session refused" close is relayed (§5).
  - The phone therefore needs `engineBase(machineId)` and `wsBase(machineId)` helpers exactly like `api.ts:142` and `:134`, and a per-session `sessionMachines` map so a session socket and its REST calls use the same base.
  - Per-machine **Inbox, Automations, Usage, Settings** all use that base; the aggregated Inbox must fan out to every `connected` machine (`api.ts:2098-2128`) and route `POST /inbox/{id}/resolve` back to the machine that parked the item.
- **States:** machine offline: row greyed, sessions and transcripts read-only from cache with a banner ("New messages and approvals wait for the machine to return"); `armed` flag; polling failure; token expiry countdown (`machines.add.token_expires`).
- **Desktop parity:** `MachinesSection.tsx` (card list, `AddMachineCard` :611, `ApproveMachineCard` :472, `MachineKeysCard` :865), `useMachineData.ts` (cache-then-refresh with a visible "as of" timestamp: copy this pattern for every machine-scoped screen), `docs/remote-machines.md`, e2e `machines.spec.ts`. Managed sandboxes (`provenance:"fly"`, `/v1/cloud/machines/*`) and `cloud:` ids are cloud only (section 06).
- **Phase:** P1 list, rename, remove, scope switching, machine sessions and sockets (needs the base-URL abstraction, which also unlocks Inbox aggregation); P2 arm, device approval, key deploy; P2 optional client-sealed deploy.
- **Copy:** `machines.*` (154 keys), `onmachine.*` (47 keys), `settingsx.machine_scope_aria`, `settingsx.this_mac_option` (rename to "This server").

#### Can Linux boxes join a self-hosted server? (explicit answer)
**Yes, with no server change.** What the operator must provide:
1. The server's port reachable **from the box**. The box dials out only (`remote-machines.md:9-12`); it listens on nothing. Use Tailscale on both, or the server's public HTTPS URL.
2. For HTTPS, a reverse proxy that forwards `Upgrade` for `/ws/machine` (the box connects with `wss://<host>/ws/machine`, `joiner.py:83-86`), and the proxy must not add an `Origin` (the machine socket closes any request that carries one, `acceptor.py:964-967`).
3. The server's `COWORKER_API_TOKEN` is **not** given to boxes. They authenticate with the single-use enrollment token (10 min, `acceptor.py:42`) then an ed25519 challenge on every reconnect. `/j/*`, `/v1/remote/device/start|poll` and `/ws/machine` are intentionally tokenless (`app.py:239-250,279-282`).
4. The phone then does arm / approve / manage as above. The box needs the `openworker` binary (`curl -fsSL https://openworker.com/install.sh | sh`, `remote-machines.md:33`).
Machine state (sessions, keys, conversations) lives on the box; the server stores the registry in the same SQLite DB as its sessions (`MachinesRegistry(manager.session_store.db_path)`), a remote audit log `remote-audit.jsonl`, and caches of the last rollup, session list and viewed transcripts.
Limits: single org (no tenants), no per-user approval trail (`actor` empty), key push cannot be disabled by org policy on a standalone server.

### Screen: Help and About
- **Content:** server version/mode, link to docs, "Why does the app need my server's token?", the setup checklist from FEATURE_MAP §9. `components/Help.tsx` is just a tooltip primitive, so mobile uses inline captions and an info sheet instead; copy the help strings from `en.json` (`settings.*_help`).

## 3. Route disposition (EVERY route in scope, no omissions)

| Method | Path | Mobile use (screen → action) or "Not on mobile: <reason>" | Phase |
|---|---|---|---|
| GET | `/v1/settings` (`app.py:2677`) | Settings home, Models, Behavior, Context, Auto-Approve → single source for default model, model list/labels/windows, readiness, toggles, per-model config. Ignore `secrets_path` | P0 (model readiness) / P1 |
| POST | `/v1/settings/model-key` | Not on mobile: legacy OpenAI-only key; use `POST /v1/providers {name:"openai"}` | X (superseded) |
| POST | `/v1/settings/default-model` | Models → change default `{model}` | P1 |
| POST | `/v1/settings/models/add` | Pick a model → add `{model, anyway?}` | P1 |
| POST | `/v1/settings/models/remove` | Pick a model / Models → remove `{model}` | P1 |
| GET | `/v1/settings/model-config` | Per-model settings → load `?model=` | P2 |
| POST | `/v1/settings/model-config` | Per-model settings → save `{model, values}` | P2 |
| POST | `/v1/settings/model-config/remove` | Per-model settings → reset `{model}` | P2 |
| POST | `/v1/settings/onboarded` | Mobile first-run → write `true` only; never `false` | P1 |
| POST | `/v1/settings/experimental-connectors` | Advanced toggle `{value}` (cross-ref 06) | P2 |
| POST | `/v1/settings/surfaces` | Behavior → Chat/Code surface toggles `{chat,code}` | P1 |
| POST | `/v1/settings/scratch-base` | Behavior → typed server path `{path}`; no picker | P2 |
| POST | `/v1/settings/worktrees` | Behavior → worktree defaults | P2 |
| POST | `/v1/settings/worktrees/repo` | Behavior → per-repo override `{path, settings}` | P2 |
| POST | `/v1/settings/nav-layout` | Not on mobile: sidebar-only preference; mobile keeps layout on device | X (n/a, UI-only) |
| POST | `/v1/settings/sessions-peek` | Not on mobile: sidebar-only; device-local page size | X (n/a, UI-only) |
| POST | `/v1/settings/context-bar` | Behavior → optional "apply to all devices"; device-local by default | P1 |
| POST | `/v1/settings/hide-reasoning` | Behavior → optional "apply to all devices"; device-local by default | P1 |
| POST | `/v1/settings/auto-approve` | Auto-Approve → enable | P2 |
| POST | `/v1/settings/auto-approve-shadow` | Auto-Approve → shadow evaluation | P2 |
| POST | `/v1/settings/auto-approve-reviewer` | Auto-Approve → reviewer choice | P2 |
| POST | `/v1/settings/auto-approve-reviewer-key` | Auto-Approve → reviewer key (write-only) | P2 |
| GET | `/v1/settings/auto-approve-shadow-summary` | Auto-Approve → 30-day shadow results card | P1 (RO) |
| POST | `/v1/settings/auto-approve-shadow-export` | Not on mobile: writes a CSV on the server's disk and no download route exists; show path only | X (no download endpoint) |
| POST | `/v1/settings/pdf` | Context → PDF thresholds | P1 |
| POST | `/v1/settings/compaction` | Context → compaction | P1 |
| GET | `/v1/settings/sandbox` | Sandbox → status, profile, grants, toolchains | P1 (RO) |
| POST | `/v1/settings/sandbox` | Sandbox → guarded edits (allow-list first); reconnect `rebuilt_sessions` | P2 |
| GET | `/v1/settings/sandbox/readiness` | Sandbox → OpenShell checklist | P1 (RO) |
| GET | `/v1/settings/sandbox/setup` | Sandbox → poll setup job | P2 |
| POST | `/v1/settings/sandbox/setup` | Sandbox → start OpenShell setup job; show host commands | P2 |
| POST | `/v1/settings/sandbox/setup/cancel` | Sandbox → cancel job | P2 |
| POST | `/v1/settings/sandbox/windows/setup` | Not on mobile: UAC prompt on the host screen, blocks until Windows answers | X (host) |
| POST | `/v1/settings/sandbox/windows/remove` | Not on mobile: elevated removal on a Windows host | X (host) |
| GET | `/v1/providers` | Models → gallery (data-driven descriptors + status) | P1 |
| POST | `/v1/providers` | Provider form → save `{name, fields}` | P1 |
| POST | `/v1/providers/custom` | Custom provider → create | P2 |
| DELETE | `/v1/providers/{name}` | Provider form → remove key; custom → delete | P1 |
| GET | `/v1/providers/{name}/models` | Pick a model / custom "Fetch models" / local table | P1 |
| GET | `/v1/providers/{name}/catalog` | Pick a model → provider's own list (`?refresh=`) | P1 |
| POST | `/v1/providers/verify` | Provider form → Test / Detect `{name, fields}` | P1 |
| POST | `/v1/providers/openai-codex/signin` | Codex sign-in → start (needs `COWORKER_OAUTH_CALLBACK_HOST` + port 1455 reachable + redirect replay) | P2 (conditional) |
| GET | `/v1/providers/openai-codex/status` | Codex sign-in → poll, read `authorize_url` | P2 (conditional) |
| POST | `/v1/providers/openai-codex/signout` | Codex → sign out | P2 |
| GET | `/v1/providers/openrouter-account/status` | OpenRouter → poll | P2 |
| POST | `/v1/providers/openrouter-account/signin` | OpenRouter → start with `{manual:true}` | P2 |
| POST | `/v1/providers/openrouter-account/complete` | OpenRouter → submit pasted code `{code, attempt_id}` | P2 |
| POST | `/v1/providers/openrouter-account/cancel` | OpenRouter → cancel | P2 |
| POST | `/v1/providers/openrouter-account/disconnect` | OpenRouter → disconnect | P2 |
| GET | `/v1/system` | Local models → "Your system" card (read-only) | P1 (RO) |
| GET | `/v1/llamacpp/setup` | llama.cpp page → poll phase (only if `setup_here`) | P2 |
| POST | `/v1/llamacpp/install` | llama.cpp page → install (host download, confirm) | P2 |
| POST | `/v1/llamacpp/start` | llama.cpp page → start `{choice}` (loads a model into host memory) | P2 |
| POST | `/v1/llamacpp/stop` | llama.cpp page → stop | P2 |
| POST | `/v1/llamacpp/cancel` | llama.cpp page → cancel install | P2 |
| POST | `/v1/llamacpp/autostart` | llama.cpp page → autostart `{on}` | P2 |
| POST | `/v1/llamacpp/pick-file` | Not on mobile: native file dialog on the server's screen | X (host dialog) |
| GET | `/v1/observability/settings` | Observability → load (secrets masked) | P2 |
| PUT | `/v1/observability/settings` | Observability → save (400 / 409 managed) | P2 |
| POST | `/v1/observability/test` | Observability → "Send test" | P2 |
| GET | `/v1/observability/status` | Observability → status card (`day_start_ms`) | P1 (RO) |
| GET | `/v1/observability/rollup` | Usage → tiles, per-day, by-coworker, by-machine (per base) | P1 |
| GET | `/v1/observability/turns` | Usage → heaviest turns | P1 |
| GET | `/v1/observability/approver` | Usage → approver strip / reviewer stats | P2 |
| GET | `/v1/observability/ratings` | Usage → ratings card | P2 |
| GET | `/v1/audit` | Activity → event list with filters | P1 |
| GET | `/j/{token}` (`acceptor.py:286`) | Not called by the app: a human-readable hint page for the box; the app only builds this URL (rebuild from the configured server URL) | P2 (URL only) |
| POST | `/v1/remote/arm` | Machines → Add a machine (mint join URL, 10 min) | P2 |
| DELETE | `/v1/remote/arm` | Machines → close/expire the Add card | P2 |
| POST | `/v1/remote/device/start` (tokenless) | Not on mobile: called by the box's `openworker auth join` | X (machine-facing) |
| POST | `/v1/remote/device/poll` (tokenless) | Not on mobile: called by the box | X (machine-facing) |
| GET | `/v1/remote/device` | Machines → pending approval requests (single-org servers) | P2 |
| GET | `/v1/remote/device/{user_code}` | Machines → look up a typed code (name, fingerprint) | P2 |
| POST | `/v1/remote/device/{user_code}/approve` | Machines → approve | P2 |
| POST | `/v1/remote/device/{user_code}/deny` | Machines → deny | P2 |
| GET | `/v1/machines` | Machines list, scope chip, Usage by-machine, Inbox fan-out | P1 |
| PATCH | `/v1/machines/{machine_id}` | Machines → rename `{name}` | P1 |
| DELETE | `/v1/machines/{machine_id}` | Machines → remove (409 while connected) | P1 |
| GET | `/v1/wallet` | Machines → provision picker (names and types only) | P2 |
| GET | `/v1/machines/{id}/secrets` | Machine Keys → deployed ledger with `stale` / `missing_from_wallet` | P2 |
| POST | `/v1/machines/{id}/secrets` | Machine Keys → deploy `{profiles}` (server seals) or `{sealed_b64, profiles, hashes}` (client seals) | P2 |
| POST | `/v1/machines/{id}/connectors/{name}/connect-sealed` | Client-sealed connector push; cross-ref 06 (needs seal.ts port) | P2 (optional) |
| POST | `/v1/machines/{id}/connectors/{name}/managed-grant-sealed` | Not on mobile: relays a broker OAuth result sealed in the browser; connector OAuth is host-bound (06) | X (needs managed OAuth, cloud) |
| DELETE | `/v1/machines/{id}/secrets` | Machine Keys → revoke `{profiles}` (503 offline) | P2 |
| ANY | `/v1/machines/{machine_id}/p/{path:path}` (`acceptor.py:831`) | The machine's whole API: every scoped settings page, sessions, inbox, automations, usage | P1 |
| GET | `/v1/machines/{id}/sessions/{sid}/messages` | Machine session transcript (live or cached read-only) | P1 |
| GET | `/v1/machines/{id}/sessions` | Machine session list (live or snapshot) | P1 |
| WS | `/ws/machine` | Not on mobile: the boxes' own socket (hello, challenge, auth). Browser origins are refused | X (machine-facing) |
| WS | `/ws/machines/{id}/p/{path:path}` | Session socket to a machine: `…/p/ws/session/{sid}` | P1 |
| ANY | `/v1/cloud/machines/{id}/p/{path:path}` (`cloudproxy.py:221`) | Not in this section: cloud union view, needs sidecar cloud sign-in; see section 06 | P2 (06) |
| GET | `/v1/settings` in `remote/service.py:50` | Not on a standalone server: the hosted acceptor-only cloud service's own handler | X (cloud only) |
| GET/POST/PUT/DELETE | `/v1/web-search`, `/v1/web-search/keys/{name}`, `/v1/web-search/fetch-via-provider` (`app.py:2520-2550`) | Customization tab (in this section's UI scope) | P2 |
| GET/POST | `/v1/workspaces/trusted`, `/v1/workspaces/trust` (`app.py:818,822`) | Behavior → trusted workspaces list/revoke (owned by 01) | P1 |

## 4. Desktop-only / excluded items

| Item | Why | Mobile alternative |
|---|---|---|
| Open at login, keep awake, update check/install (`SettingsView.tsx:1089-1111`, `UpdateInline`) | Tauri commands on the desktop host | App-store updates; server updates are the operator's job |
| "Run setup again" (`setOnboarded(false)` + `coworker:open-onboarding`) | Would flip a **server-wide** flag and re-onboard desktop users | Mobile first-run lives on the device |
| Voice tab (Whisper download, mic test, `isTauri()`) | Local Tauri STT crate; server has no STT | On-device dictation (iOS Speech, Android SpeechRecognizer) |
| Browse buttons on scratch folder, worktree dir | `POST /v1/workspaces/pick` opens a dialog on the server | Type the path or choose from `GET /v1/workspaces/recent` |
| `POST /v1/llamacpp/pick-file` | Native file dialog on the server's screen | Pick from the recommended-model list the setup overview returns |
| Windows sandbox setup/remove | UAC elevation on the host | Done on the host; mobile shows `windows_setup` status |
| Shadow CSV export retrieval | Server writes the file; there is no download endpoint | Show path and row count only |
| Sidebar layout and sessions-peek | Pure sidebar UI | Device-local grouping |
| `secrets_path`, `sandbox.config_path` | Host filesystem paths | Do not display |
| Machine-facing endpoints (`/ws/machine`, `/v1/remote/device/start|poll`) | Called by boxes | None |
| Cloud sign-in, orgs, managed sandboxes (`provenance:"fly"`), `cloud:` machine ids, `*-sealed` managed grant | Cloud-only (Auth0), section 06 | None |
| Codex sign-in on a default install | Redirect is `localhost:1455` and the callback listener is loopback-only | Needs `COWORKER_OAUTH_CALLBACK_HOST` and the replay trick, or sign in on the host once |

## 5. Open questions / risks

1. **Token blast radius.** The one token already allows shell and file tools via sessions. Provider keys, reviewer keys, sandbox edits and machine key deploys add secret-handling on top. Recommend device biometric gating for the Models, Auto-Approve, Sandbox, Observability and Machines-keys screens and a visible "server-wide" caption on all [S] controls.
2. **Shared server state.** Settings are global. A phone toggling `auto_approve`, `surfaces`, `onboarded` or `hide_reasoning` changes the desktop's behaviour too. The app writes only what the user explicitly changes and never resets desktop-facing flags.
3. **`join_url` scheme behind TLS proxies.** The server derives the join URL from `request.base_url` and uvicorn is started without `--proxy-headers` options (`run.py:253`); default trusted proxy is `127.0.0.1`. A Docker or remote Caddy yields `http://`. The client must rebuild the URL (§2 Machines). Confirm with a real Caddy deployment.
4. **Bridged socket semantics.** Confirm on a joined box that (a) the box's 4403 refusal and `ready` frame arrive unchanged through `/ws/machines/{id}/p/ws/session/{sid}`, (b) a 30-frame/10 s rate limit still applies per hop, (c) subprotocol token auth works with the iOS/Android WebSocket clients (the bridge answers `openworker` only when it is offered, `acceptor.py:1250-1256`).
5. **Machine discovery of the phone's role.** `actor` is `""` on a standalone controller; the box cannot tell phone from desktop in its audit trail.
6. **Codex redirect replay** is the least certain item: (a) whether OpenAI's login works in the system browser opened from the app and the final `localhost:1455` navigation exposes the URL to copy; (b) whether the server host can safely publish 1455. Test with a Docker deployment and Tailscale before promising it.
7. **Provider list size and drift.** 41 built-ins today; the registry changes upstream. Generate nothing statically; render from `GET /v1/providers`. Brand logos: ship the 30 SVGs in `providers/logos` and fall back to initials.
8. **Machine-scoped read of old servers.** `GET /v1/settings` fields differ by version (the GUI guards `s.surfaces`, `any_model_ready ?? true` at `App.tsx:859`). Treat every field as optional.
9. **Usage day boundaries.** Rollups expect the client's local-day boundaries (`days` param). Implement `localDays(period, now)` from `obs3.ts`; a phone in another time zone than the server must still send its own.
10. **Rollup cache vs live.** For offline machines the controller returns cached rollups only when the query string is byte-identical to a past one; keep the query-building deterministic (same param order) so the cache hits.
11. **Sandbox write policy** is a product decision for the owner: read-only only, allow-list only, or full. Recommended: allow-list plus provider status, nothing that weakens isolation without a second confirm.
12. **Local STT / wallet / managed flags.** `hasWallet()` is true for a standalone server; if the mobile client is later pointed at `machines.openworker.com`, it will be false and the client-sealed deploy path (port of `seal.ts`) becomes mandatory.
