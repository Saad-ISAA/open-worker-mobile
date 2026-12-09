# Open Worker Mobile: overview

> This is the first-pass overview. The detailed A-to-Z map is in [map/00-INDEX.md](map/00-INDEX.md); where the two disagree, the map wins.

Source studied: `../openworker` (the upstream OpenWorker repo, cloned 2026-12-08).
Method: a read-only review of the server API, desktop GUI, remote connectivity, backend domain
and hosted deployment code. Claims checked directly against the code are marked ✔. Everything else is cited to a file and should be
re-checked before you build on it.

---

## 1. The finding that shapes everything

**The desktop app has no "connect to a remote OpenWorker URL" setting.** ✔
"Remote URL" in the GUI is a tab for adding custom **MCP connectors**
(`surfaces/gui/src/locales/en.json:2082`, `docs/desktop/guides/connectors.md`).
The desktop shell always spawns its own Python sidecar on `127.0.0.1` and injects the
URL and token itself (`surfaces/gui/src-tauri/src/lib.rs:783-833`).

What does exist:

| Path | What it is | Usable by a phone? |
|---|---|---|
| **A. Hosted Python server** | `python -m coworker.server.run --host 0.0.0.0` (or `openworker-server`). It serves the full API the desktop uses (272 routes). Auth is one shared token (`COWORKER_API_TOKEN`). | **Yes.** This is the target for v1. It needs TLS in front of it (a reverse proxy) because the server has no TLS. |
| **B. Controller + joined machines** | Linux boxes run `openworker join` / `up` and dial **out** to a controller: the desktop, or the hosted `machines.openworker.com`. The controller tunnels every `/v1/*` route and session socket at `/v1/machines/{id}/p/...` and `/ws/machines/{id}/p/...`. | Only against the hosted cloud controller. That controller's multi-tenant service (Auth0, orgs) is **not in this repo**. A phone cannot itself be the controller. |
| **C. Harness "OpenWorker Service"** | The Rust runtime with REST + SSE, scoped bearer keys, Helm/K8s deployment (`harness/server-reference`, `deploy/service`). | It works, but it is a **different product**. It does not run the desktop app's coworkers, connectors, inbox or automations. Not the target. |

The same React SPA already runs remotely. When it is served over https it talks to its own origin
(`surfaces/gui/src/api.ts:17-35`) ✔, which is how `machines.openworker.com` works.
So A and B use **the same wire protocol**, and B only adds a path prefix plus a different auth header.
**Design the client for A, and put the base path behind an abstraction so B can be added later.**

---

## 2. Wire protocol (what the mobile client implements)

### Auth and transport
- REST: header `X-OpenWorker-Token: <token>` (`coworker/server/app.py:238-293`) ✔.
- WebSocket: the token goes in `Sec-WebSocket-Protocol` as `["openworker", <token>]`, and the server
  answers with the subprotocol `openworker`. The GUI's `ow.b64.` envelope (`api.ts:84-101`) is unwrapped
  only by the hosted cloud service. **This server compares the raw token** (`app.py:258-266`) ✔, so
  the token must be RFC-6455-token-safe. Recommend `openssl rand -hex 32`.
- If `COWORKER_API_TOKEN` is unset, the server generates a new token on **every start** and deletes the
  token file when it exits (`run.py:134-143, 245`) ✔. A fixed `COWORKER_API_TOKEN` is effectively required.
- Origin gate (`app.py:36-48`) ✔:
  - Requests with **no Origin header pass**, so native HTTP and WS stacks are fine.
  - A WebView app (`capacitor://…`, `https://…`) is **rejected** on WebSockets (close code 1008) unless the server regex is extended.
- `GET /v1/health` works without a token, so the client can use it as a reachability probe.
- Hosted multi-tenant (B) uses `Authorization: Bearer <Auth0 JWT>` and `X-OCW-Org` (or `?org=` on WS).
- Limits:
  - 30 inbound WS frames per 10 s.
  - 16 MiB per frame.
  - 200k characters of text.
  - Up to 8 attachments, 15 MB in total.
- `ws_guard.py` drops a socket whose sends block for more than 15 s. A backgrounded app **will** be dropped, so it must reconnect and resync.
- `/openapi.json`: FastAPI default docs are not disabled (`app.py:237`) ✔. This is usable for REST codegen, but bodies are untyped `dict`s, so the generated types will be weak.

### Session socket `/ws/session/{id}?workspace=&agent=`
- **The client invents the session id** (`^[A-Za-z0-9_.-]{1,64}$`). There is no create call.
  The session row persists at the first `turn_start`.
- The first frame is `ready`. Its fields are `running`, `agent`, `model`, `mode`, `sandbox`, `workspace`, `temp_workspace`, `command_trust`, `context`, `branch` and `worktree`.
- Server → client events:
  - Turn lifecycle: `turn_start`, `turn_end`, `turn_done` (always the last frame of a turn), `iteration_end`, `turn_summary`, `continuation`, `interrupted`, `error`.
  - Streaming and tools: `assistant_delta`, `reasoning_delta`, `assistant_message`, `tool_proposed`, `tool_started`, `tool_finished`.
  - Prompts that need an answer (cards): `permission_required`, `directory_requested`, `tool_requested`, `connector_requested`, `question_requested`, `plan_proposed`, `team_proposed`, `items_proposed`.
  - Session state and notices: `compacting`, `compacted`, `sandbox_preparing`, `sandbox_ready`, `model_changed`, `mode_notice`, `export_notice`, `input_rejected`, `session_title`, `workspace_changed`, `task_done`, `agent_task`, `memory_saved`.
- Client → server frames:
  - `user_message {text, attachments[], model?, skill?}`
  - `approval {decision}`
  - `question_response {answer}`
  - `directory_response`, `tool_response`, `plan_response`, `team_response`, `items_response`, `connector_response`
  - `allow_anyway`, `interrupt`, `retry`, `set_mode`, `set_model`
- Close code **4403** means the session was refused. The client must not reconnect.
- Approval decisions:
  - Values: `once | deny | always_tool | always_command | always_domain | always_site | readonly_session | always_trust | this_run | always_task`.
  - The server downgrades any broad grant the card did not offer to `once`, so a buggy client cannot escalate.
- **There is no replay or cursor.** On reconnect the client takes `ready`, then `GET /v1/sessions/{id}/messages` and `GET /v1/inbox?session_id=`. Tokens streamed while the client was disconnected are lost, and the persisted messages are the truth.

### App socket `/ws/events`
- It is read-only. **It emits only `automation_run_started`** (`manager.py:9668`) ✔.
- It sends nothing for inbox changes, turn completion or new sessions, so today the client has to poll.

### Approvals without a socket: the key mobile primitive ✔
`POST /v1/inbox/{item_id}/resolve {resolution}` (`app.py:384`):
- It returns `{ok}`. Resolution is idempotent, and the first response wins, so the desktop and phone can answer at the same time safely.
- A pending prompt survives a dropped socket. When the last viewer disconnects it is promoted to the Inbox,
  and after a server restart it resumes durably.
- This is what lets a push notification action work.

---

## 3. Feature map

Priority: **P0** (MVP), **P1** (next), **P2** (later), **RO** (read-only on mobile), **✗** (desktop/host only, keep it off mobile).

### 3.1 Connect and identity
| Feature | Desktop | API | Mobile |
|---|---|---|---|
| Add a server (URL + token) | n/a: injected by Tauri | `GET /v1/health`, `GET /v1/capabilities` (`mode: desktop\|cloud`) | **P0**: connect screen, URL + token, QR scan, Keychain/Keystore storage, several servers |
| 401 → signed-out state | `API_UNAUTHORIZED` event | 401 from any route | **P0** |
| Cloud sign-in (Auth0, orgs) | `cloudAuth.ts`, Settings › Account | `/v1/cloud/*`; Bearer + `X-OCW-Org` | **P2**: only if targeting `machines.openworker.com` |

### 3.2 Sessions (conversations)
| Feature | API | Mobile |
|---|---|---|
| List: title, agent, model, `liveness` (working/sleeping/idle), `attention` (pending prompts), `sleeping_until`, origin (Slack…), pinned/archived | `GET /v1/sessions` | **P0**: home screen |
| Open, stream and send | `/ws/session/{id}` + `GET /v1/sessions/{id}/messages` | **P0** |
| Follow-up while the agent works: **not supported by the server**. A mid-turn `user_message` gets `input_rejected` (`app.py:3497`) ✔. The app queues the draft on the client and sends it after `turn_done`, or the user chooses Stop and then sends | client-side queue | **P0** |
| Stop / retry | `interrupt`, `retry` | **P0** |
| Rename, pin, archive, delete | `PATCH`/`DELETE /v1/sessions/{id}` | **P0** |
| Agent / coworker picker (cowork, chat, code, personas) | `GET /v1/agents`, `GET /v1/personas`; `?agent=` | **P0** |
| Model picker | `GET /v1/settings`, `set_model`, `/model-settings` | **P0** |
| Permission mode (discuss, interactive, auto-approve, bypass-approvals). Never expose `dangerously-*` | `set_mode` | **P0** |
| Attendance: attended / inbox / auto. "I'm leaving, park it to the Inbox" | `GET`/`POST /v1/sessions/{id}/unattended` | **P0**: a key mobile flow |
| Reasoning display, hide toggle | `reasoning_delta`, `/settings/hide-reasoning` | P1 |
| Plan dock / todo, turn summary ("what ran while away") | `plan_proposed`, `turn_summary`, todo events | P1 |
| Turn feedback (thumbs) | `PUT …/turns/{t}/feedback` | P1 |
| Subagents (spawn_agent tasks) | `GET …/tasks`, `/tasks/{id}/transcript` | P1 (RO) |
| Context ring, compaction notices | `ready.context`, `compacting/compacted` | P1 |
| Search | GUI only, title filter over the in-memory list | P1: client-side filter |
| Observability: turns, steps, issues, recording | `/turns`, `/steps`, `/issues`, `/recording` | P2 (RO) |

### 3.3 Composer
| Feature | Mobile |
|---|---|
| Text, plus attachments: image / PDF (data URL), text files (inline). Only these kinds; 8 at most, 15 MB | **P0**: camera, photos, files |
| Voice input | **P1**: the desktop uses the local `stt/` crate and the **server has no STT**. Use on-device STT (iOS Speech / Android SpeechRecognizer) and send text |
| Force-run a skill | P1: `user_message.skill` + `GET /v1/sessions/{id}/skills` |
| Draft persistence | P1 |
| @mentions | Team chat only (`TeamChatView`) → P2 |

### 3.4 Approvals, questions and Inbox (the main mobile value)
| Feature | API | Mobile |
|---|---|---|
| Approval card: tool, args, reason, `escalation` (human_required / reviewer_unsure / reviewer_unavailable), `site_wall`, `network_request`, `provenance`; Approve once / Deny / "Always …" only when offered | `permission_required` / `approval` or REST resolve | **P0** |
| Ask-user questions: options with label, description, recommended and preview; multi; free text; up to 4 grouped questions as a stepper; Skip | `question_requested` / `question_response` | **P0** |
| Plan / team / work-items proposals | `plan_proposed`, `team_proposed`, `items_proposed` | **P0** plan, P1 team/items |
| Directory request (a **server** path) | `directory_requested` | **P1**: approve the suggested path or decline; there is no phone file picker |
| Tool-install and connector requests | `tool_requested`, `connector_requested` | P1 |
| Inbox: every pending item across sessions, with session title, agent and workspace | `GET /v1/inbox?state=pending` | **P0**: tab with a badge |
| Resolve from the Inbox or a notification | `POST /v1/inbox/{id}/resolve` | **P0** |
| Inbox routing to Slack / Telegram, unrouted list, DM route | `/v1/inbox/routing*`, `/v1/unrouted`, `/v1/messaging/dm-route` | P2 |

### 3.5 Automations (scheduled tasks)
| Feature | API | Mobile |
|---|---|---|
| List with next run, last status, unseen runs and failures | `GET /v1/automations` | **P0** |
| Run now | `POST /{id}/run` → connect the WS to the returned session → `POST …/runs/{run}/finalize` | P1 |
| Create / edit: title, instructions, cron or `fire_at`, timezone, standing permissions | `POST`/`PATCH /v1/automations` | P1 |
| Enable / disable, delete, mark seen | `PATCH`/`DELETE`, `/seen` | P1 |
| Run-started toast | `/ws/events` `automation_run_started` | **P0** (already pushed) |
| Run results open as normal sessions (`__run__<id>`) | sessions | **P0** |

### 3.6 Artifacts and files
| Feature | API | Mobile |
|---|---|---|
| Session deliverables list (up to 80, whitelisted types) | `GET /v1/sessions/{id}/artifacts` | **P0** |
| Preview: md, text, code, image, PDF, sheet (data URL, ≤25 MiB); office files have no preview | `…/artifacts/read?path=` | **P0**: native viewers + Share sheet |
| Folder browsing in a root | `artifacts/read` returns `kind: folder` | P1 |
| Reveal in Finder / open in the default app | `…/artifacts/reveal` (acts on the **server's** screen) | ✗ |
| Raw download of large files | **no endpoint** | needs a server change (§5) |

### 3.7 Coworkers (personas), skills, memory
| Feature | API | Mobile |
|---|---|---|
| Coworker list, detail, enable, default, "what it's doing" | `/v1/personas*`, `/{id}/doing`, `/media/{name}` | P1 |
| Install from the gallery | `/v1/cloud/gallery`, `POST /v1/personas/install {gallery_slug}` | P2 |
| Skills list, per-session toggle | `GET /v1/skills`, `/v1/sessions/{id}/skills` | P1 |
| Skill create / edit / upload (zip as base64) | `/v1/skills*`, `/upload` | P2 |
| Memory list, edit, delete; user rules; on/off | `/v1/memory*`, `/v1/memory/settings` | P1 |
| "Memory saved" toast with Undo | `memory_saved` event | P1 |

### 3.8 Teams and board
| Feature | API | Mobile |
|---|---|---|
| Board view (states open → in_progress ⇄ blocked → review → done), item detail, needs-attention first | `GET /v1/sessions/{id}/board`, `/board/item` | P1 |
| Comment, transition | `POST …/board/comment`, `/board/transition` | P1 |
| Team chat (posting wakes members; @mention wakes one) | `GET`/`POST /v1/teams/{id}/chat` | P2 |
| Team summary, journal | `/v1/teams/{id}/summary`, `/v1/teams/journal` | P2 (RO) |

### 3.9 Connectors and MCP
| Feature | Mobile |
|---|---|
| Status list (connected, accounts, per-session mute) | **RO, P1** (`GET /v1/connectors`, `/v1/sessions/{id}/connections`) |
| Per-session connector on/off | P1 |
| Connect / OAuth flows (Slack, GitHub, Gmail, Calendar, HubSpot, MCP OAuth, managed connect) | **✗ for now**: the server calls `webbrowser.open` **on the host**, and the callbacks are loopback pages there. This needs a redesign before it can work from a phone (§5) |
| Key-based connectors and MCP server config | P2 (admin) |

### 3.10 Settings
| Area | Mobile |
|---|---|
| Theme (light / dark / auto), text size, language (en, zh) | **P0**, stored on the device |
| Models / providers: view default, switch default | P1 (RO + default switch) |
| Add provider keys, custom providers, OpenRouter / Codex sign-in | P2: keys are sensitive, and sign-ins open a browser on the host |
| Auto-approve reviewer settings, shadow mode | P2 |
| Sandbox, llama.cpp, local models, worktrees, scratch base, observability export | ✗ (host administration) |
| Machines (topology B): list, rename, approve a device code | P2 |
| Usage (tokens today / 7 / 30 days), audit log | P1 (RO) |

### 3.11 Desktop-only, deliberately left out
Native folder picker (`/v1/workspaces/pick` opens a dialog **on the server**), reveal / open in the OS,
tray, autostart, keep-awake, the updater, window drag, the local STT model download, llama.cpp,
sandbox setup, and Windows sandbox.

Workspaces are **server filesystem paths**. On mobile, pick from `GET /v1/workspaces/recent`,
or create a temporary workspace with `POST /v1/workspaces/temp`.

---

## 4. Notifications

The server has **no push infrastructure** (APNs, FCM, web-push) ✔.
These are the existing signals push could be built on:

| Event | Current hook | Push idea |
|---|---|---|
| Approval / question / plan pending | `InboxStore.add_*` → `on_change` (today it feeds observability and the Slack/Telegram mirror) | "Agent needs approval": with inline Approve / Deny actions → `POST /v1/inbox/{id}/resolve` |
| Turn finished | `turn_done` on the session socket only | "Task done in <session>" |
| Automation started | `/ws/events` | optional |
| Automation finished / failed | `TaskRun.status`; `notify_target` to Slack/Telegram | "Daily brief ready" / "Run failed" |
| Self-wake fired, worker blocked on lead | `liveness`, board event | P2 |

The Inbox only fills for sessions with attendance `inbox` or `auto`, or when no viewer is connected.
An attended prompt with no viewer is promoted to the Inbox once the last socket closes, which is the trigger to push on.

---

## 5. Server gaps, and how the app works around them

> **Decided 2026-12-08: the server is used as-is, with no code changes.** This project only adds a
> mobile client. Each gap below is handled on the client or with deployment configuration.
> The original list of server changes is kept for reference and as possible future upstream proposals.

| Gap | Workaround (no server change) |
|---|---|
| No push | While the app is in the foreground: `/ws/events`, plus polling `GET /v1/inbox` and `GET /v1/sessions` every few seconds. In the background: OS background fetch (iOS and Android at roughly 15 min, best effort) raises **local** notifications. Real-time background push would need a separate companion process. Optional and later, and it does not touch OpenWorker. |
| No resume / cursor | On every reconnect or foreground: `ready` → `GET /messages` → `GET /inbox?session_id=` |
| Single shared token | Store it in the Keychain/Keystore. Reach the server only over Tailscale or HTTPS. |
| No TLS | Tailscale (`tailscale serve` gives HTTPS) or a Caddy reverse proxy. This is configuration only. |
| OAuth opens a browser on the host | Connector setup stays off mobile (it is done on the server host). |
| Preview cap of 25 MiB, no raw download | Show the "too large" state. |
| Workspaces are server paths | Recent workspaces + temporary workspace. In Docker, mount a volume. |

### Original list of server changes (not planned)

1. **Push notifications.** Add a device-registration endpoint, plus a notifier on `InboxStore.on_change`, turn completion and automation completion.
   Send through FCM (Android) and APNs (iOS), or a relay. Without this the app polls while it is in the foreground and stays silent in the background.
2. **Richer `/ws/events`.** Broadcast `inbox_changed`, `session_changed` (liveness, attention) and `turn_done` app-wide.
   That makes the list and badges live instead of polled.
3. **Resume and pagination.** Add `?after=`/`?limit=` on `/v1/sessions/{id}/messages`, and ideally a per-session event sequence number.
   Today every reconnect reloads the whole thread.
4. **Per-device tokens.** Today there is one shared secret that never expires, and it guards shell and file tools.
   Add issue, list and revoke for device tokens, plus a QR pairing flow. The device-code flow in `/v1/remote/device/*` is a model to copy.
5. **TLS and deployment recipe.** Put Caddy or nginx in front of `--host 127.0.0.1`, fix `COWORKER_API_TOKEN`, and restrict paths with `OPENWORKER_BASE_DIR`.
   Watch for proxies that log the `Sec-WebSocket-Protocol` header (it carries the token).
6. **File download endpoint.** Add a raw-bytes route for artifacts over 25 MiB and for office files.
7. **Remote-friendly OAuth.** Return `authorize_url` to the client, and use a hosted or redirect callback instead of `webbrowser.open` on the host.

**Decision needed: patch upstream, or keep a fork.**
These changes could go upstream as PRs (the project welcomes issues), or live in a small mobile-gateway sidecar so the core stays untouched.

---

## 6. Recommended technology

**Recommendation: React Native (Expo) + TypeScript**, rather than Flutter.

| | React Native / Expo | Flutter | Capacitor (wrap the existing SPA) |
|---|---|---|---|
| Reuse existing client code | **High**: `api.ts` (5k lines, ~440 exports), `types.ts`, `cardPayloads.ts`, `itemsFromMessages.ts`, `streamGate.ts`, i18n JSON are plain TS | None: the whole protocol, card logic and event reducer get rewritten in Dart | Highest: the whole UI |
| Protocol fit | Native `fetch` / `WebSocket` (no Origin header → passes the gate) | Same | **Blocked**: WebView origin fails the WS origin gate, so it needs a server change |
| Native feel, push, share sheet, STT, secure storage | Good (expo-notifications, expo-secure-store, expo-speech-recognition) | Excellent | Plugin-dependent; desktop 3-pane layout |
| Keeping up with upstream protocol changes | Copy/sync the TS protocol modules | Manual port every time | Automatic |

The protocol is large: 30+ event types, 10 card kinds and the approval vocabulary.
It changes with each upstream release, and sharing TypeScript with `surfaces/gui/src` is the main way to avoid drift.
Flutter is the better choice only if pixel-perfect custom UI matters more than staying in sync with upstream.

Suggested shape:
- `packages/protocol`: TS types, frame and card builders, and a reconnecting session client, adapted from `api.ts` and `types.ts`.
- `app/`: Expo Router app.
- Screens: Connect → Sessions (tabs: Sessions, Inbox, Automations, Settings) → Session view (transcript, cards, composer) → Artifacts.
- Design tokens are ported from `surfaces/gui/src/styles.css` (light/dark; cobalt accent `#2563eb`/`#4c8dff`; Inter / JetBrains Mono).

---

## 7. Proposed MVP (P0)

1. A connect screen with URL + token, a health check, and secure storage of several servers.
2. A session list with liveness, attention badges, and pin, archive and rename.
3. A session view with streaming, tool steps (collapsed), reasoning, stop / retry, and reconnect with resync.
4. A composer: text + photo, PDF and file attachments; agent, model and mode pickers.
5. Cards: approval, question, plan, all of which can also be answered from the Inbox.
6. An Inbox tab: pending items across sessions, resolved over REST.
7. An attendance toggle: "hand off to Inbox" before leaving.
8. An automations list (read-only) with a run-started toast.
9. An artifacts list + preview + Share.
10. Theme and text size.

Push notifications (§5.1) are the first server change to make after the MVP. They turn the app from a
remote viewer into a way to approve the agent's work from your phone.

---

## 8. Decisions

Decided 2026-12-08:
- **Framework:** React Native (Expo) + TypeScript.
- **Server:** used as-is, with no code changes. The app is a client contribution only.
- **Target:** a standalone OpenWorker server (topology A). For development it runs in Docker on this machine.

Still open:
- `machines.openworker.com` (B) as a later target?
- The scope of the admin settings on mobile (provider keys, connectors).

## 9. How a user sets it up

1. **Run an OpenWorker server** on a home machine, VPS or Docker host. Bind it to `0.0.0.0`, set a fixed
   `COWORKER_API_TOKEN`, and supply model keys through env vars (for example `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) or the Settings API.
   Upstream ships **no Docker image for this server**: `deploy/containers/Dockerfile` builds the separate Rust Harness.
   Deployment happens manually, outside this repo. This repo contains **no packaging**, only the app.
2. **Make it reachable from the phone:**
   - On the same Wi-Fi, use plain `http://<lan-ip>:8765` (development only).
   - Away from home, use Tailscale (recommended: private, encrypted, no open ports) or HTTPS through a reverse proxy.
3. **In the app:** enter the URL and the token. The app checks `/v1/health` and then `/v1/sessions`.

Not supported:
- **Pointing the phone at the desktop app.** Its server listens only on `127.0.0.1`, and its token is regenerated on every launch and never shown.
- **The "register a machine" flow.** Machines dial *into* the desktop, which acts as the hub, and the phone cannot reach that hub.

A standalone server has **its own** conversations, separate from any desktop app.

## Appendix: key files
- Client protocol reference: `surfaces/gui/src/api.ts`, `types.ts`, `cardPayloads.ts`, `itemsFromMessages.ts`, `App.tsx` (event switch around line 1010)
- Server: `coworker/server/app.py` (routes, auth, WS handlers), `server/manager.py`, `server/run.py`, `server/ws_guard.py`
- Domain: `coworker/inbox.py`, `unattended.py`, `permissions.py`, `engine.py`, `events.py`, `automation/`, `teams/`
- Remote: `coworker/remote/{acceptor,channel,cloudproxy,service,joiner,identity}.py`, `docs/remote-machines.md`
- Design: `surfaces/gui/tailwind.config.js`, `src/styles.css`, `src/theme.ts`, `src/locales/*.json`
