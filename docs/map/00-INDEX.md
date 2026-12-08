# OpenWorker Mobile: A-to-Z feature map (index)

The complete map of what an iOS/Android client can offer against an **unmodified** OpenWorker server.
Every screen is traced to the desktop app (`surfaces/gui/src`), and every action to a server route or
WebSocket frame (`coworker/server/app.py`).

- **Stack:** React Native (Expo) + TypeScript.
- **Upstream source studied:** `../../../openworker`, cloned 2026-12-08.
- **Verification:** load-bearing claims were re-checked against the code (marked ✔ below). Everything else is a
  cited draft: re-read the cited lines before building on it.

## Sections

| # | File | Covers |
|---|---|---|
| 01 | [01-connect-shell-navigation.md](01-connect-shell-navigation.md) | Connect flow, token, secure storage, transport, tab bar and stacks, deep links, badges, search, onboarding, design tokens, polling and local notifications |
| 02 | [02-sessions-transcript-composer.md](02-sessions-transcript-composer.md) | Session list, new session, transcript and streaming, the full session WS protocol, composer, workspaces |
| 03 | [03-approvals-cards-inbox.md](03-approvals-cards-inbox.md) | Every card kind with buttons and wire formats, Inbox, attendance, standing approvals, routing and channels, notifications |
| 04 | [04-session-panels-artifacts-teams.md](04-session-panels-artifacts-teams.md) | Session Info sheet (the desktop right rail): artifacts and viewers, files, access, trace, subagents, board, team, chat, journal |
| 05 | [05-automations-coworkers-skills-memory.md](05-automations-coworkers-skills-memory.md) | Automations (list, form, run now, history), coworkers and gallery, skills, memory |
| 06 | [06-connectors-mcp-cloud.md](06-connectors-mcp-cloud.md) | Connectors per service, MCP servers, the server's cloud sign-in, web search, agent browser viewer |
| 07 | [07-settings-models-machines.md](07-settings-models-machines.md) | All settings, models and providers, reviewer, usage and audit, sandbox, local models, **machines** |
| — | [LATER.md](LATER.md) | Parked work: team board token API, OAuth MCP sign-in, cloud/managed sign-in experiment, upstream security report |
| — | [_inventory/](_inventory/) | Generated lists: 308 routes, 287 `api.ts` exports, 110 GUI components, 106 e2e specs, 20 Tauri commands |
| — | [../FEATURE_MAP.md](../FEATURE_MAP.md) | First-pass overview and the stack rationale. Where it disagrees with this map, this map is right. |

**Coverage:** every one of the 306 decorated server routes appears in a section's route table, and so do the
2 catch-all proxy routes (`acceptor.py:831`, `cloudproxy.py:221`). This was checked with a script against `_inventory/routes.txt`.

## 1. How it works for a user

1. **Someone deploys an OpenWorker server** outside this repo (manually, in Docker or on a VM). They start it with
   `python -m coworker.server.run --host 0.0.0.0 --port 8765` and a **fixed** token:
   `COWORKER_API_TOKEN=$(openssl rand -hex 32)`.
   Model keys go in env vars, or the app sets them later through the API.
2. **There are no accounts.** The token is the server's single password. Whoever holds it has full control,
   including shell tools on the server. The app keeps it in the Keychain/Keystore. To revoke it: change the env var and restart.
   - If it is left unset, the server generates a new token on every start and deletes the file when it exits ✔ (`run.py:134-143, 245`).
   - The WS token is compared raw ✔ (`app.py:258-266`), so it must be RFC 6455 token-safe. Hex is.
3. **The phone reaches the server:** same Wi-Fi (http, for development) or Tailscale/HTTPS (normal use).
   The user types the URL and token in the app.
4. **Optional: the server as a machine hub.** A self-hosted server always mounts the machines acceptor ✔
   (`app.py:3816`). From the phone the user can arm "Add a machine", and a Linux box runs
   `openworker join https://<server>/j/<token>`. The phone then runs sessions on that box through
   `/v1/machines/{id}/p/…` and `/ws/machines/{id}/p/…`. See 07.
5. **What is not possible:**
   - Connecting the phone to someone's **desktop app**. Its server listens only on loopback and its token changes per launch and is hidden.
   - Logging in with an OpenWorker Cloud account. A self-hosted server never checks one.

## 2. App structure

**Tabs:** Sessions · Inbox · Automations · More. Each tab has its own stack, built with Expo Router (01 §2.4).

| Area | Screens | Section | Phase |
|---|---|---|---|
| Connect | Server list, Add/edit server, Signed-out gate, Connection banner, About | 01 | P0 |
| Shell | Tab bar, Global search, Onboarding / first run, deep links `openworker://` | 01 | P0 (search P1) |
| Sessions | Session list, New session + intro, Session (transcript), Composer | 02 | P0 |
| Cards | Approval, Question (+ stepper), Plan, Team, Work items, Directory, Tool install, Connector, Worker decision | 03 | P0 (approval/question/plan), P1 (the rest) |
| Inbox | Inbox tab, item detail, attendance control, standing approvals, routing and channels | 03 | P0 (routing P2) |
| Session Info sheet | Environment, Context / Progress / Plan, Subagents, Trace, **Artifacts + viewer**, Files, Access, Board, Team, Team chat, Journal | 04 | Artifacts P0; Board/Access/Files P1; Team/Chat/Journal/Trace P2 |
| Automations | List, Templates, Create/edit form, Detail + run history, Run-started banner | 05 | List P0, the rest P1 |
| More › Coworkers | List, Detail, Install, Gallery | 05 | P1 (gallery P2) |
| More › Skills / Memory | Skills list, Editor, Upload; Memory | 05 | P1 |
| More › Connectors | List, Add (field-based), Detail per service (Slack, GitHub, Gmail, Calendar, HubSpot, Telegram), Tools, People / owners / parked senders | 06 | P1 |
| More › MCP servers | List + detail, **Add / edit (HTTP + headers, stdio)**, Tool trust | 06 | **P1** (raised from P2: requested) |
| More › Cloud | Server's cloud account status, broker views | 06 | P2 |
| More › Models | Provider gallery (built from `GET /v1/providers`: 41 providers, not 13), Provider form, Custom provider, Pick model, Per-model settings, OpenRouter sign-in | 07 | P1 |
| More › Settings | Appearance (device), Behaviour (server), Context, Auto-approve, Web search, Sandbox (read-only), Observability, Voice | 07 | P1/P2 |
| More › Activity | Usage, Audit log | 07 | P1 |
| More › Machines | Fleet list, Add a machine (arm), Approve device code, Rename/remove, Deploy keys, per-machine sessions | 07 | P2 |
| New (no desktop equivalent) | Agent browser viewer (`/v1/browser/*`) | 06 | P2 |

**Route phases** (from the §3 tables; some routes are counted in two sections):

| Section | P0 | P1 | P2 | X |
|---|---|---|---|---|
| 01 | 10 | 3 | 6 | 9 |
| 02 | 9 | 15 | 6 | 1 |
| 03 | 4 | 3 | 8 | 1 |
| 04 | 2 | 14 | 22 | 6 |
| 05 | 5 | 24 | 9 | 2 |
| 06 | 0 | 41 | 39 | 5 |
| 07 | 1 | 31 | 49 | 12 |

**X** = cannot work remotely on an unmodified server. Typical reasons: it opens a dialog or browser on the server's own screen,
it writes a file to the server with no download route, or its OAuth redirect is fixed to `127.0.0.1`.

## 3. Client rules that apply everywhere (verified unless noted)

1. **Token:** send it raw in `X-OpenWorker-Token`, and on the WS as subprotocols `["openworker", token]`. Never use the
   GUI's `ow.b64.` envelope ✔. Reject tokens that are not token-safe when the user saves the server.
2. **Health check:** `GET /v1/health` never returns 401 ✔. A wrong token only shows up as `model` missing from the reply.
   Validate with an authenticated call, `GET /v1/sessions`.
3. **No steering:** a `user_message` sent mid-turn is rejected with `input_rejected` ✔ (`app.py:3497`).
   Queue the draft on the client and send it after `turn_done`, or offer Stop and then send.
4. **Resync on every (re)connect:** `ready` → `GET /v1/sessions/{id}/messages` → `GET /v1/inbox?session_id=`.
   There is no event replay. `ws_guard` drops a socket that stops reading for 15 s, which happens whenever the app is backgrounded.
5. **Failed WS auth** closes before the handshake is accepted. The client sees a 403 or 1006, not 1008. Treat repeated pre-accept
   failures as "token rejected" and show the signed-out gate instead of retrying forever (02).
6. **Plan approval mode:** only ever send `"interactive"` or `"auto"` ✔. The server does not validate this field
   (`engine.py:3616-3622`), see LATER L4. Never offer `dangerously-bypass-approvals` anywhere.
7. **Attention badge:** a prompt raised while nobody is viewing an attended session is never promoted to the Inbox.
   The badge = pending Inbox items + the sum of `attention` over all sessions (03 §2.3).
8. **First answer wins:** `POST /v1/inbox/{id}/resolve` returns `ok:false` if another device answered first.
   Refresh the card and say who answered.
9. **Do not write desktop-shared UI prefs** (`nav_layout`, `sessions_peek`, `context_bar`, `hide_reasoning_running`)
   from the phone. They would change the user's desktop. Keep these preferences on the device.
10. **Timezones:** automations default to `"local"`, which means the server's clock (usually UTC in Docker).
    Send the phone's IANA zone explicitly (05).
11. **Machine-aware URLs from day one:** every call goes through `engineBase(machineId)` / `wsBase(machineId)`, so the
    machines hub (07) needs no rewrite later.
12. **`join_url` from `/v1/remote/arm`** is built from the server's view of the request, so behind a proxy it can come back as `http://`.
    Rebuild it from the URL the app already uses (07).
13. **Do not display host paths** such as `secrets_path` from `GET /v1/settings`. Workspaces are server paths: offer
    the recent list plus a temporary workspace, and never a phone file picker for them.
14. **Automations REST is partial:** create and edit only accept title, instructions, schedule, on/off and permissions.
    The notify target, model, workspace and max runs can only be set by asking the agent (05).

## 4. Things to test on day one (assumptions not yet tested on a device)

1. **`Origin` on WebSockets from React Native (iOS and Android).** *Resolved: confirmed on both platforms, fixed with the localhost Origin header; see [../spike.md](../spike.md).* If RN adds an Origin, the server closes the socket with 1008
   unless the origin is localhost. Fallback with no server change: set `headers: {Origin: "http://localhost"}`
   on the WebSocket, or use a small native WS module (01, 02).
2. **Close codes through the machine proxy:** does 4403 ("session refused") survive `/ws/machines/{id}/p/…`? (07)
3. **Codex (ChatGPT) sign-in:** it only works if the server runs with `COWORKER_OAUTH_CALLBACK_HOST=0.0.0.0` and port 1455
   is reachable. Otherwise mark it X (07).
4. **Rebuilding the todo/plan state from `/messages`** when a session is reopened. There is no REST source for it (04).
5. **iOS ATS / Android cleartext** for plain-http development servers on the LAN (01).

## 5. Cross-section decisions recorded here

- **Machines:** 01 marked machines and `openworker://approve/{code}` as not supported. 07 later verified that the server is a
  full controller. **Decision: supported, P2.** The deep link `openworker://approve/{code}` opens More › Machines › Approve.
- **MCP add/edit:** 06 had it at P2. **Raised to P1** at the user's request. The phone configures it, and the server stores and runs it.
  OAuth-only MCP servers are excluded (LATER L2).
- **Team board API `/v1/board/*`:** not used now. The session board routes cover the phone's needs (LATER L1).
- **Notifications:** no push. While the app is open: `/ws/events` plus polling. In the background: OS background fetch raises
  local notifications (01 §6, 03 §6). This was accepted by the user.
