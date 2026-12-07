# 02 Sessions, transcript and composer

> Scope: `GET /v1/sessions`, `PATCH`/`DELETE /v1/sessions/{id}`, `/messages`, `/model-settings`, `/skills` (session), `/turns*`, `/usage`, `/footers`, `/feedback`, `/save-as-project`, `/project-menu`, `/bindings`, `/project-name`, `/v1/workspaces/*`, `POST /v1/attachments/inspect-pdf`, and `WS /ws/session/{id}`.
> Desktop components: `Sidebar.tsx`, `SearchModal.tsx`, `SessionIntro.tsx`, `SessionSetupRow.tsx`, `Transcript.tsx`, `Markdown.tsx`, `TurnFooter.tsx`, `TurnPicker.tsx`, `Composer.tsx`, `composerDraft.ts`, `attach.ts`, `modelSwitch.ts`, `itemsFromMessages.ts`, `streamGate.ts`, and the event switch in `App.tsx:1010-1300`.
> Status: draft; verify before implementing.
> Paths below are relative to `openworker/` (server: `coworker/server/`, GUI: `surfaces/gui/src/`) unless noted.

Prompt and card frames (`permission_required`, `question_requested`, `plan_proposed`, `team_proposed`, `items_proposed`, `directory_requested`, `tool_requested`, `connector_requested`) and their client replies are owned by section 03. This file lists them by name only.

---

## 0. Findings that change the plan (read first)

1. **There is no mid-turn steering over the session socket.** The master map (`FEATURE_MAP.md` §3.2) lists "Follow-up while the agent works (steering)" as P0 via `user_message` mid-turn. The server does the opposite. `claim_turn` calls `manager.try_mark_running`; if the session is already running it answers `input_rejected` "This session is already running a turn. Wait for it to finish or stop it." (`app.py:3494-3500`). The desktop composer enforces the same: while `running` it shows Stop instead of Send and `submit()` returns early (`Composer.tsx:468-482`, `:946`). `engine.queue_steering` is only reached from `deliver_to_session` (`manager.py:9059-9089`), which serves channel messages (Slack and similar), self-wake and subagent reports, never the GUI socket. **On mobile: Stop, then send; or type the follow-up into the draft while the turn runs and send it when `turn_done` arrives.** Steering cannot be added without a server change (X).
2. **WS token envelope is client-only.** `api.ts:84-101` wraps tokens that are not RFC 6455 safe as `ow.b64.<base64url>`, but the server compares the raw subprotocol entry to `COWORKER_API_TOKEN` (`app.py:258-267`) and nothing in `coworker/` unwraps `ow.b64.` (grep is empty). A token containing `@ = / + space` therefore **can never authenticate a WebSocket**, and RN would throw on an illegal subprotocol anyway. The connect screen must validate the token against `^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$` and tell the user to use a hex/base64url token (REST accepts anything, the WS does not).
3. **React Native sends an `Origin` header on WebSockets; the server rejects most origins.** `_origin_allowed` accepts only `tauri://localhost`, `localhost`, `127.0.0.1`, `tauri.localhost` and a missing Origin (`app.py:36-48`, checked at `:2962`). `FEATURE_MAP.md` §2 assumes native stacks send no Origin. As far as I recall, RN's Android `WebSocketModule` adds a default `origin` of `http(s)://host[:port]`, and iOS SocketRocket does likewise, but I could not verify this from source in this repo. **Spike on day 1.** If true, the workaround needs no server change: RN's non-standard third constructor argument `{ headers: { Origin: "http://localhost" } }` overrides it. The Origin check is a browser defence; the token is the real gate (auth runs first, `:2955-2958`).
4. **Failed WS auth is not a clean 1008 on the client.** The server calls `ws.close(1008)` before `accept` (`app.py:2956-2964`), which Starlette turns into an HTTP 403 on the upgrade. A client sees a failed handshake (typically code 1006), so the desktop's "retry forever" loop (`api.ts:3733-3749`) would spin on a wrong token. Mobile must disambiguate: after 2 consecutive handshake failures, call `GET /v1/sessions`; a 401 there means "token wrong", a 200 means "Origin or network", and stop retrying.
5. **`ready` is sent only after the engine is built**, and the build can fail. The server may send `error` then close with 4403 (refused sandbox or failed build, final), or `error` then close with 1000 ("no valid workspace", `app.py:3306-3316`). So the client must not open a code-family session socket before a workspace is chosen (`gatesWorkspace`, `App.tsx:637`, `:978`).
6. **`session_title` and `task_done` frames are not handled by the desktop event switch** (it relies on the 5 s list poll). Both exist (`manager.py:10304`, `:9739`). Mobile can use them to update the header title and the automation-run banner instantly.
7. **`/ws/events` is useless for the session list** (it emits only `automation_run_started`), so list liveness is polled: the desktop calls `GET /v1/sessions` every 5 s (`App.tsx:881`) and `GET /v1/inbox?session_id=` every 4 s while a session is open (`App.tsx:1508`). Mobile does the same in the foreground only.

---

## 1. What this is (user terms)

The home of the product. On the desktop it is the left sidebar (a list of conversations), the centre pane (the conversation: your messages, the agent's answers, collapsed "N steps" groups, notices), and the composer at the bottom (text box, "+", mode, model, send/stop). A user starts a conversation by typing, leaves, comes back later and sees what the agent did, stops it, retries after an error, renames/pins/archives/deletes it, and picks which coworker (agent persona) and which server folder it works in.

Mobile maps this to: a **Sessions tab** (list), a **Session screen** (transcript + composer, full height), bottom sheets for pickers and menus, and swipe/long-press row actions.

---

## 2. Mobile screens

### Screen: Sessions list (home tab)

- **Entry points & navigation:** the first tab after connecting; back from a session; cold start (open the last session only if the user set that preference). Tapping a row pushes the Session screen. A floating "+" and a header "+" start a new session. Pull-to-refresh forces a list fetch.
- **Layout (mobile, top to bottom):**
  - Header: server name (tap to switch server), search icon, "+" new session, overflow (group/filter).
  - Search field (collapsed behind the icon; see Search below).
  - Optional sleeping/attention summary chip: "N waiting for you" (sum of `attention`, jumps to Inbox tab). Not a desktop element; derived from the same field the desktop rolls up to its footer Inbox chip (`Sidebar.tsx:402-420`).
  - Section "Pinned" (rows with `pinned && !archived`), then "Recent" (everything else non-archived, newest first), then a collapsible "Archived (N)". Desktop sections: Pinned `Sidebar.tsx:375`, Recent `:469-476`, Archived `:1056`.
  - Row: title (one line), right slot with relative age (`compactAge`, `:183`), then indicators in this order: origin icon, liveness dot, issues ring, attention dot (`:575-650`). A pin glyph before the title when pinned.
  - Empty state: the `SessionIntro` greeting (see below) with "New session".
- **Data loaded:**
  - `GET /v1/sessions[?workspace=]` → `{sessions: [...]}` (`app.py:850`, `manager.list_sessions` `manager.py:10757-10810`). Row fields: `session_id`, `title` (server substitutes "New session" when empty), `workspace`, `agent`, `model`, `mode`, `updated_at` (ISO string), `messages` (count), `pinned`, `archived`, `origin` (`"slack"` or empty), `origin_label`, `actor`, `attention` (count of pending Inbox items for that session), `issues_unseen` (count of unseen warnings), `liveness` (`working` | `sleeping` | `idle`), `sleeping_until` (ISO or null), `subscriptions` (channel names), `team` (`{}` or `{role, team_id, lead_session, actor, current_item, status, chat_enabled, chat_unread}`), `usage` (per-model totals), `lead` (bool).
  - Rows whose id starts with `__` are internal (automation runs `__run__<id>`, etc.) and are already excluded by the server (`manager.py:10806`); the desktop also filters them defensively (`App.tsx:717`).
  - Poll every 5 s while the tab is focused and the app is foregrounded (`App.tsx:881`); one fetch on app foreground; no background polling (OS will not allow it; see section 07 for background fetch).
- **Actions:**
  - Tap row → open session (see Session screen, "Opening an existing session").
  - Swipe left or long-press → action sheet: Rename, Pin/Unpin, Archive/Unarchive, Delete. Desktop equivalent is the row kebab (`Sidebar.tsx:480-570`).
    - Rename → `PATCH /v1/sessions/{id}` `{title}` (`app.py:989-998`). Response `{ok, session_id, title}`; HTTP 200 even on failure with `{ok:false, error}` (duplicate title: "another session on this machine is already named '...'", `manager.py:10638-10652`; `__` ids refused). Title is whitespace-collapsed and truncated to 120 chars. Note: if the same body also contains `pinned` or `archived`, the title is ignored (`app.py:991-997`), so send them as separate calls.
    - Pin/Unpin → `PATCH` `{pinned: bool}` → `{ok, session_id}`.
    - Archive/Unarchive → `PATCH` `{archived: bool}`. Archiving also removes the session's spawned and feature worktrees on the server (`manager.py:10654-10667`), which is destructive for unmerged worktree work: the sheet's Archive confirmation should say so for sessions with a worktree (the list row has no worktree field; `ready.worktree` does).
    - Delete → two-step (first tap arms "Delete?", second confirms, matching `sidebar.delete_confirm`) → `DELETE /v1/sessions/{id}` → `{ok, session_id}`. The server interrupts a running turn, removes the record, recordings, subscriptions, connector/skill overrides, pending Inbox items, subagent history and the scratch folder if it is inside the scratch base (`manager.py:10669-10755`). Irreversible. For the open session, the app navigates to a fresh draft (`App.tsx:1990-2002`).
  - "+" → New session (below).
  - Optimistic updates are not used by the desktop; it calls `refreshSessions()` after each mutation. Do the same, but flip the row immediately and roll back on `ok:false`.
- **States:**
  - Loading: skeleton rows. Empty: intro/greeting. Error: banner "Can't reach the server" with Retry; keep the last list greyed (stale-while-error).
  - 401 from any call → signed-out state (section 01).
  - Offline row styling (opacity) exists on the desktop only for machine snapshots (`machine_offline`, topology B); not applicable here.
- **Desktop parity:**
  - **Grouping.** `layout` is `flat` (default: Pinned + Recent chronological, `Sidebar.tsx:316`), `grouped` (per-coworker accordions with per-project sub-groups for project-scoped personas, `:430-445`, `:950-1050`) or `machine` (topology B, excluded). The choice is stored on the server (`POST /v1/settings/nav-layout`, `api.ts:1548`), so **mobile keeps its own device-local grouping preference and never writes `nav_layout`**, otherwise it would flip the user's desktop sidebar.
  - **Filter by coworker** (`Sidebar.tsx:820-857`): multi-select over `agent` values; empty = all. P1.
  - **Projects grouping** (project-scoped personas group by `workspace` basename; `isProjectScoped(persona)`, `personaScope.ts`): P1, needs `GET /v1/personas` (section 05) for `requires_folder`/scope. Fallback without personas: group by `baseName(workspace)` when `workspace` is not a scratch path.
  - **Peek cap**: Recent shows 4 then "Show N more" (`RECENT_PEEK`, `:341`); per-group cap is the server setting `sessions_peek` (`api.ts:1225`). On a phone, virtualise the list instead; no cap.
  - **Team workers** (`team.role === "worker"`) never appear top-level; they nest under their lead's row (`Sidebar.tsx:471`). Mobile: hide them from the main list and show them in the lead's session (section 08 owns teams); P1.
  - **Indicators** (`Sidebar.tsx:54-130`):
    - Liveness: `working` = accent pulsing dot (`sidebar.status_working` "Working now"), `sleeping` = faint dot ("Sleeping (will wake itself)"), `idle` = none. Never bubbles.
    - Attention: amber dot if `attention > 0` (a count was replaced by a dot, `:60-64`); `sidebar.waiting_for_you`.
    - "Unseen": amber ring if `issues_unseen > 0` (`steps.issues.unseen`). Clearing it needs `POST /v1/sessions/{id}/issues/seen` after the user opens the Issues view; if mobile does not ship the Steps inspector (P2), hide the ring rather than show one that can never clear.
    - Origin: `origin === "slack"` shows the Slack logo with `origin_label` as tooltip; other origin keys have no icon on the desktop. Mobile shows a generic "from <origin_label>" subtitle for unknown origins.
    - `subscriptions` non-empty: a neutral "listening on a channel" dot (`ConnectorDot`, `:130`); optional P2.
  - **Sleeping strip** inside the session: `liveness === "sleeping" && !running` shows "sleeping until <time>" from `sleeping_until` and an "Ask status" button that sends `app.sleep.status_prompt` (`App.tsx:2655-2675`). P1.
  - e2e: `sidebar-sessions.spec.ts` (peek cap, archive reversible, pin band, two-step delete, Slack origin in Recent), `sidebar-rows.spec.ts`, `unattended.spec.ts`.
- **Copy:** `sidebar.new_session`, `sidebar.pinned`, `sidebar.recent`, `sidebar.archived_n`, `sidebar.rename`, `sidebar.pin`, `sidebar.unpin`, `sidebar.archive`, `sidebar.unarchive`, `sidebar.delete`, `sidebar.delete_confirm`, `sidebar.status_working`, `sidebar.status_sleeping`, `sidebar.age_now|m|h|d|w|mo|y`, `sidebar.group_by`, `sidebar.group_persona`, `sidebar.group_chrono`, `sidebar.filter_coworker`, `sidebar.show_more_n`, `steps.issues.unseen` (`locales/en.json`).

#### Search (sub-feature of the list)

- The desktop "search" is a command-palette modal (`SearchModal.tsx`): a case-insensitive **client-side** substring match over the in-memory session list, on `title` (or id) and the tag (project basename or persona name); archived sessions are excluded; Pinned first, then Recent, both newest first (`SearchModal.tsx:36-60`). There is no search endpoint and no full-text search over message content.
- Mobile: a search field on the list screen doing the same filter, plus a toggle "include archived" (the desktop excludes them; including them is a harmless improvement). Content search is not possible without fetching every transcript; do not promise it. P1. Copy: `search.placeholder` ("Search chats"), `search.no_results`, `search.pinned`, `search.recent`.

---

### Screen: New session (draft) and SessionIntro

- **Entry points & navigation:** "+" on the list; "New session" in the session overflow; archive/delete of the open session (the desktop drops you into a draft, `App.tsx:1987`, `:2000`).
- **Client-generated id rules (there is no create call):**
  - The client invents the id. The desktop uses `crypto.randomUUID().slice(0,12)` (`App.tsx:133`).
  - The server pattern is `^[A-Za-z0-9_.-]{1,64}$`, excluding `.` and `..` (`manager.py:764`, `:783`). The WS handler itself does not validate the path segment (`app.py:2954`), but the id becomes a scratch folder name and a record key, so stay inside the pattern.
  - **Never start an id with `__`**: those are internal sessions that the list hides and PATCH/DELETE refuse (`manager.py:10640`, `:10659`, `:10671`).
  - Mobile: generate with `expo-crypto` `randomUUID()` and take 12 hex chars (matches desktop). Collisions are astronomically unlikely, but opening an existing id silently resumes that session, so never reuse an id from the list for a "new" draft.
  - **The row does not exist until the first `turn_start`** (`app.py:3380-3384` comment, checkpoint save at `:3427`). An unused draft never appears in the list, and a socket opened for a draft creates nothing durable. Do not show drafts in the list; keep them as local state.
- **Layout (mobile):**
  - Top: a setup row of chips ("Setup row", next section) and the `SessionIntro`: greeting `intro.greeting` ("What should we produce?"), lede `intro.lede`, and up to three task cards (shared-folder task, HubSpot task, GitHub+Slack task). The cards prefill the composer; two are "gated" (`Configure` instead of `Start`) unless the connectors are live (`SessionIntro.tsx:30-134`). They need `GET /v1/sessions/{id}/connections` and `GET /v1/connectors` (section 06). Mobile P1: ship a simpler intro with the three prefills and drop the connector dots; P2: full parity.
  - Bottom: composer.
- **Data loaded:** `GET /v1/personas` / `GET /v1/agents` for the coworker chip (section 05); `GET /v1/workspaces/recent` for the folder chip; `GET /v1/settings` for models/labels/context windows/pdf limits (section 09); WS `/ws/session/{newId}?workspace=&agent=` once the folder gate is satisfied.
- **Actions:** pick coworker, pick folder, type and send. The first send binds the model: `user_message.model` on the first message binds the session (`app.py:3755-3760`, comment `api.ts:3758-3763`).
- **States:** a draft whose coworker requires a folder has no socket until a folder exists (`App.tsx:978`); on send with no folder the desktop opens a dialog "where should it work?" with Recent / Choose / Temporary folder (`SendFolderDialog.tsx`, `App.tsx:1516`, `:1738-1760`). Mobile does the same as a bottom sheet.
- **Desktop parity:** `SessionIntro.tsx`, `session-intro.spec.ts`, `family-gate.spec.ts`.

#### Setup row: coworker chip, folder chip

- **Coworker (agent) picker** (`SessionSetupRow.tsx:84-160`): lists enabled personas (`GET /v1/personas`, `p.enabled`), grouped (`personaGroups`: general first, then `engineering`, `security`, then other groups), each with name and `tagline`; footer links "Import coworker" and "Manage coworkers" (these belong to section 05). The chosen id is the WS `?agent=` query value and is sent when the draft's socket opens. Default when absent: `code` (`app.py:2966`). Picking a different coworker on a draft **generates a fresh session id** so per-conversation scratch folders stay clean (`App.tsx:1671-1686`). Mobile: bottom sheet. P0 (a minimal list of enabled personas; the rest is section 05).
- **Workspace chip** (`SessionSetupRow.tsx:163-215`). Workspaces are **paths on the server**, so there is no photo-library-style picker. Options:
  - **Recent folders** → `GET /v1/workspaces/recent` → `{workspaces: [{path, name, exists}]}` (`app.py:808`, `manager.recent_workspaces` `manager.py:719-731`; scratch folders are excluded). Show only `exists === true`, five at most (the desktop does the same, `:178`).
  - **Type a server path** → `POST /v1/workspaces/open` `{path, create?: bool}` → `{path, ok, git_branch?, command_trust?, error?}` (`app.py:812`, `manager.open_workspace` `manager.py:626-654`). Errors: "folder does not exist" (offer a "Create it" retry with `create:true`), "not a directory", or an `OutsideBaseDir` message when the server runs with `OPENWORKER_BASE_DIR` confinement. On success the server also records the folder as a recent. The browse button on the desktop (`chooseFolder`) calls `POST /v1/workspaces/pick`, which opens an OS dialog **on the server** and blocks (`app.py:844-848`, `manager.py:4715`): **excluded**.
  - **Temporary folder** → `POST /v1/workspaces/temp` `{session_id, git: true}` → `{ok, path, git}` (`app.py:829-836`, `manager.py:779-797`). The id is validated against the session-id pattern (`{ok:false, error:"invalid session id"}`). The folder is created under the server's scratch base (`~/OpenWorker/<session_id>` by default, or `workspaces/` under `OPENWORKER_BASE_DIR`), `git init` is run if available, and the call is idempotent. The desktop calls it at **send** time, then sets the new path as the workspace and sends the stashed first message once the socket is open (`App.tsx:1738-1760`, pending-prompt replay `:1334-1349`). The transcript gets a one-line notice, `app.temp_folder_created` or `app.temp_folder_created_git`.
  - After picking, the desktop **re-keys the draft to a new session id** so the engine binds to the folder (`App.tsx:1687-1700`). Mobile: same.
  - The `ready` frame tells the truth afterwards (`workspace`, `temp_workspace`, `branch`), so show "Temporary folder" (not the raw path) when `temp_workspace` is true.
- **Command trust** (`ready.command_trust`: `{workspace, requested_commands[], trusted, required}`, `app.py:3363-3366`): when `required` is true the desktop shows `WorkspaceTrustPrompt` listing the commands the repo's config wants to auto-allow. Mobile shows a sheet: "This folder asks to auto-allow: <commands>. Trust it?" → `POST /v1/workspaces/trust` `{path, trusted}` → `{ok, workspace, requested_commands, trusted, required}` (`app.py:822`, `manager.set_workspace_trust` `manager.py:684-708`; applies live to running engines). `GET /v1/workspaces/trusted` → list of trusted folders with `exists` (for a "Trusted folders" settings list; revoke = `trusted:false`). Trusting is a security grant that lets repository config pre-approve shell commands, so the sheet must name the commands and default to "Not now". P1.
- **Save as project** (temp-folder sessions): `POST /v1/sessions/{id}/save-as-project` `{path}` → `{ok, path?, error?}` (`app.py:838`, `manager.save_temp_as_project` `manager.py:799-830`). It moves the scratch folder to a **server** path that must be new or empty, refuses while a turn runs ("wait for the current task to finish first"), and drops the cached engine, so the client **must reconnect the socket afterwards** (`api.ts:233-236`). Mobile: overflow item "Save as project…" (visible only when `ready.temp_workspace`), a text field for the destination path (suggest `<parent of recent project>/<name>`), then reconnect. P1.
- **Copy:** `setup.choose_folder`, `setup.choose_a_folder`, `setup.choose_another_folder`, `setup.group_engineering`, `setup.group_security`, `setup.import_coworker`, `setup.manage_coworkers`, `folder_gate.open_error`, `app.temp_folder_created`, `app.temp_folder_created_git`, `app.temp_folder_failed`, `app.save_as_project`, `app.save_project_failed`.

---

### Screen: Session (transcript + streaming)

- **Entry points & navigation:** row tap, new session, Inbox item "open session" (section 03), automation "view run" (`__run__<id>` ids; opened like any session), deep link `openworker://session/<id>` (the app's own scheme; the server has no deep-link concept). Back returns to the list. The screen owns one WebSocket for as long as it is mounted and foregrounded.
- **Layout (mobile, top to bottom):**
  - Header: back, title (tap = rename), state chip (working / sleeping / waiting for you), overflow (Rename, Pin, Archive, Delete, Save as project, Session settings sheet, Copy session id).
  - Subheader chips: coworker name; folder (or "Temporary folder"); branch (`ready.branch`) and worktree (`ready.worktree`); sandbox chip (`ready.sandbox`: `state` `off` | `sandboxed`, `provider`, `sites[]`, `session_sites[]`; tap lists them; detail is section 07); mode chip.
  - Reconnect strip under the header when disconnected: `misc.app.reconnecting` "Reconnecting…" + `misc.app.reconnecting_sub` "The connection to the coworker dropped; retrying." (`App.tsx:2639-2648`, e2e `session-reconnect.spec.ts`).
  - Transcript (inverted FlatList, newest at the bottom, "jump to latest" pill when scrolled up).
  - Pending-card slot above the composer (cards belong to section 03).
  - Sleep strip (statusSlot) and plan dock (`PlanDock`, from `todo_write` tool args; section 03 or 08).
  - Composer (next screen).
- **Data loaded, in order, when opening:**
  1. If the session exists (row known): `GET /v1/sessions/{id}/messages` → `{messages: [...]}` (`app.py:854`, `manager.session_messages` `manager.py:10628-10636`). **A live engine's in-memory thread is returned if one exists (ahead of disk), else the persisted record; an unknown id returns `[]`.** Render through `itemsFromMessages` (port of `itemsFromMessages.ts`).
  2. Open `WS /ws/session/{id}?workspace=<row.workspace>&agent=<row.agent>` (always pass the row's own workspace and agent; the engine binds to them). The first frame is `ready`.
  3. `GET /v1/inbox?session_id={id}&state=pending` (section 03) for parked cards; repeat every 4 s while open (`App.tsx:1508`) and after every reconnect.
  4. `GET /v1/sessions/{id}/footers` after each `turn_done` for the per-answer footers and thumbs (`App.tsx` `footKey`).
  5. `GET /v1/settings` (cached app-wide) for model list, labels, `model_context_windows`, `hide_reasoning_running`, `pdf_max_*`, `auto_approve`.
- **Message shape** (from `GET .../messages`; permissive, `api.ts:344-359`, `itemsFromMessages.ts`): `role` = `user | assistant | tool | notice | system`. Fields used: `content` (string or OpenAI-style parts: `text`, `image_url`, `file`), `tool_calls[{id, function:{name, arguments(JSON string)}}]`, `tool_call_id`, `reasoning`, `ts` (unix seconds), `mid` (message id), `usage` ({model,input,output,cache_read,cache_write}), `_display` (string for a force-run user line; object on tool messages: `hidden_by_filters`, `approval_origin`, `approval_note`, `approval_grant`, `approval_effect`, `approval_tier`, `status`, `exit_code`, `timed_out`, `background`, `team_created`), `source` (structured connector message sidecar, section 06), notices with `kind` (`interrupted`, `model_switch`, `compacted`, `mcp_error`, `project_presence`, `export_notice`, `reviewer_paused`, `mode_notice`, `mode_switch`, `truncated`, `agent_task`, `dangerous_mode`, error otherwise). `system` messages are not shown; tool-result messages are folded into the tool row.
  - Port note: `userItemFromContent` shows only `image_url` data URLs as attachments (PDFs and inlined text files come back as plain text parts, "[Attached file: name]" prefix, `attachments.py:24`). Render PDFs as a "PDF attached" chip when a `file` part is seen; the desktop does not.
- **Rendering rules** (port from `Transcript.tsx`, `streamGate.ts`):
  - **User bubble**: right-aligned, long text clamped at 1200 chars with "more…/less…" (`USER_CLAMP_CHARS`, `Transcript.tsx:18`; `transcript.user_more|user_less`). Attachments as chips/thumbnails. Long-press: Copy.
  - **Assistant bubble**: left, Markdown (below). Long-press: Copy; timestamp from `ts`.
  - **Turn group ("N steps")**: all tool calls and intermediate narration between a user message and the final answer collapse into one disclosure, `transcript.turn.steps_label` "{{count}} steps"; while running the header reads `transcript.turn.running` and starts **collapsed** (`Transcript.tsx:375-470`, `streamGate.ts` header comment). Inside: one humanized line per tool (`humanize.ts` `humanizeTool(name, args)`, port it), with a "raw" toggle revealing the args and the result preview. Tapping a step is read-only; approvals fold into their tool row as a chip (approved / declined / auto-approved / bypassed, `Transcript.tsx:150-260`).
  - **Tool step data**: `tool_proposed {name, arguments, tool_call_id}` creates a row with status "…"; `tool_started {name, tool_call_id}` is **not handled by the desktop** (no spinner state change; you may mark the row "running"); `tool_finished` finalises it. `tool_finished` payload (`engine.py:3339-3356`, `:1956-1960`, `:2060-2082`): `name`, `tool_call_id`, `status` (`ok | error | denied | interrupted | ...`), `result_preview` (**clipped to 300 chars**, `_preview`, `engine.py:4396`) or `reason`, optional `display` (`hidden_by_filters`, `team_created`), `standing_rule`, approval provenance (`approval_origin`, `approval_note`, `approval_effect`, `approval_tier`, `reviewer_reason`, `allow_anyway`), `exit_code`, `timed_out`, `background`, `sandbox` (header chip refresh), `superseded_worker_call`, `reviewer_paused`. The full result is only in `GET .../messages` (`role:"tool"` content) after the fact; the raw view should refetch messages when the user expands a long result, or show "preview only".
  - **Streaming**: `assistant_delta {text}` appends to a buffer; `streamMode(streaming, items, running)` (`streamGate.ts:23-41`) decides how to show it: `hold` (turn start, under 40 words: show only the spinner), `quiet` (mid-turn narration: show on the collapsed group header), `answer` (40 words or more with no tool call yet: show the streaming bubble). `STREAM_PROMOTE_WORDS = 40`. `assistant_message` finalises: appends the item (`text`, `reasoning`), applies `usage` and `context`, clears the buffer. Keep a 30 to 60 ms coalescing buffer before `setState` so a fast stream does not re-render a long Markdown tree per token.
  - **Reasoning ("thinking")**: `reasoning_delta {text}` accumulates in a separate buffer; shown as a quiet collapsed `ThinkingBlock` ("Thinking…" live, `transcript.thinking_live`; "Thought process" after, `transcript.thinking_process`) with the trace behind a tap. **Hide-reasoning**: the server setting `hide_reasoning_running` (`GET /v1/settings`; set with `POST /v1/settings/hide-reasoning {hide_reasoning_running}`, `api.ts:1396-1405`) collapses the live trace to a "Thinking…" waiting row while running (`app.thinking_hidden`, `App.tsx:2546-2558`); finished reasoning always appears with the answer. It is a shared server preference like `nav_layout`; mobile reads it as the default and offers a **device-local override** instead of writing it (P1, e2e `hide-reasoning.spec.ts`, `reasoning.spec.ts`).
  - **Waiting row** while `running` with nothing streaming (`WaitingForAgent`), and specific labels: sandbox (`app.preparing_sandbox*`), compaction (`app.compacting_context`), reasoning hidden.
  - **Partial on interrupt/error**: `interrupted` and `error` flush whatever was streaming into a **durable assistant item** (`flushPartialStream`, `App.tsx:985-1006`); the server also persisted that text. e2e `interrupt-partial.spec.ts` is a regression for this.
  - **Notices** (inline, quiet, info or warn tone): `interrupted` "Interrupted." (`app.notice.interrupted`), `error` "Error: ..." with Retry (below), `input_rejected` (warn, not retriable), `mode_notice`, `model_changed`, `continuation` (`app.notice.continuation`), `compacted` (`app.notice.context_compacted`), `turn_end` with `status` `max_iterations_exceeded` (`app.notice.max_iterations`) or `truncated` (`d.text` or `app.notice.truncated`), `export_notice`, `mcp_error` (one line plus disclosure), `reviewer_paused`, `memory_saved` (card with Undo, section 07).
  - **Error and retry**: `error {error, error_type, raw?}` → warn notice `app.notice.error` + message, `retriable:true`. A **Retry** button is shown only on the last notice of the transcript, i.e. when `retryAnchor(items)` equals its index, skipping info notices after it so "switch model, then retry" works (`Transcript.tsx:506-540`, `:562-566`; e2e `error-retry.spec.ts`). Retry sends `{type:"retry"}`; the server guards on the history tail so a stray frame is a harmless no-op that still ends with `turn_done` (`app.py:3595-3598`, `claim_turn(retry=True)`).
  - **Compaction**: `compacting {}` shows a transient label until the next event of any other type (`App.tsx:1000-1004`); `compacted {text, compaction}` adds the divider notice; ready/`assistant_message` carry `context`. e2e `compaction.spec.ts`.
  - **Continuation**: `continuation {text}` notice only.
  - **Sandbox**: `sandbox_preparing {provider}` shows "Preparing the <provider> sandbox…" (no transcript item, so an empty session keeps its intro); `sandbox_ready {provider, enforcement, reason, sandbox}` clears it. Both come at the start of the first turn.
  - **Model/mode toasts**: `model_changed {model, text}` updates the header and appends a notice, except when it is our own automatic switch (`autoSwitchedRef`, `App.tsx:1229-1238`, `modelSwitch.ts`). `mode_notice {title?, text, mode}` updates the mode chip when `mode` is one of `interactive | auto-approve | bypass-approvals | plan | discuss | custom`. `workspace_changed {workspace, branch, worktree}` updates the folder chip and branch (the agent started a feature worktree). `session_title {session_id, title}` (not handled by desktop) updates the header and list row. `task_done {task, id, text, run_id}` arrives only on automation-run sessions (not handled by desktop): show a "run finished" banner. `agent_task` (subagent started/finished/waiting) → refresh the subagent list (section 04, P1 RO). `step {events:[...]}` (top-level `events`, not `data`) are 100 ms batched recording events for the desktop Steps panel; **ignore** on mobile.
  - **Turn footer** under an answer that ends its turn (and is not the live one): duration, tokens ("≥" prefix when `at_least`), issues (warn count), auto-approved count, "asked" count, then thumbs. Built from `GET /v1/sessions/{id}/footers` → `{turns: [{turn_id, seq, status, started_at, first_message_id, last_message_id, duration_ms, active_ms, total, at_least, warn, auto_approved, asked, live_checks, wake, feedback}], recording, where}` (`app.py:976`, `manager.session_footers` `manager.py:8042-8068`). Join answer to turn with `turnForAnswer(footers, item.ts, answerIndex, item.mid)`: match `last_message_id == mid`, else by time, else by position (`obs3.ts:185-197`). If `recording === false` show "recording is off" instead of numbers (`p3.foot.recording_off`). P1.
  - **Thumbs**: Up → `PUT /v1/sessions/{id}/turns/{turn_id}/feedback` `{rating:"up"}`; again → `{rating:null}` removes. Down opens a card: reasons (zero or more of `wrong_answer | too_slow | did_unasked | did_not_finish | other`, labels `p3.fb.reason.*`), optional note (max 4000 chars), Send or Skip → `{rating:"down", reasons, note}`. Responses: `{feedback, where}` where `where` says where the rating goes (local only, company, Langfuse/OTLP, with or without the note; `whereKey`, `obs3.ts:202-208`) and **must be shown** (the card's last line, `p3.fb.will_*` before send, `p3.fb.where_*` after). Errors: 404 `{error:"no such turn"}`, 400 for a bad rating or reasons (`manager.put_turn_feedback` `manager.py:7999-8025`). `GET .../turns/{turn_id}/feedback` → `{feedback, where}` (only to prefill). P1.
  - **Context ring**: `ready.context` and every `assistant_message.context` → `{window|null, used, estimated, breakdown:{system,tools,messages}, compaction?}`. Ring percentage = `used / window` (window from `context.window`, falling back to `settings.model_context_windows[model]`); amber at 80% and above; null window = empty ring with "context unknown". Tooltip becomes a bottom sheet: `onmachine.composer.context_line`. Session token totals can be derived client-side from message `usage` (`usage.ts` `usageFromMessages`) or fetched from `GET /v1/sessions/{id}/usage` (section below). P1.
  - **Markdown** (`Markdown.tsx`, react-markdown + remark-gfm): GFM (tables, task lists, strikethrough, autolinks), code blocks with copy, inline code, links. **Two custom link schemes**: `[Title](artifact:relative/path)` renders a file chip that opens the artifact viewer (`OPEN_ARTIFACT_EVENT`, `Markdown.tsx:12-60`; section 05/artifacts owns the viewer; the path is URL-encoded) and `[Board · 5 items](board:)` renders a board chip. Mobile: use `react-native-markdown-display` or `@ronradtke/react-native-markdown-display` with custom link rules; an unknown scheme must never open a browser (see `defaultUrlTransform` use at `:1`); `http(s)` links open in the in-app browser after the standard confirmation. Syntax highlighting is optional; monospace plus horizontal scroll is the baseline.
- **Actions:**
  - Send, Stop, Retry, set mode, set model: see the WS protocol and the composer.
  - Pull-down at the top of the transcript: refetch `GET /messages` (manual resync).
  - Long-press a message: Copy; Share.
  - Overflow → Rename/Pin/Archive/Delete (as the list), Save as project, Project memory/board binding (below), Session settings.
- **States:**
  - Connecting: composer disabled, reconnect strip only after the first attempt fails (the desktop hides it while `booting`).
  - Refused (`4403`): banner with the `error` frame's text ("session refused"); no auto-retry; offer "Try again" (manual reconnect) and "Change model/folder". The desktop sets `sessionRefused` and hides the reconnect strip (`App.tsx:1358`, `:2639`).
  - Read-only: none on a standalone server (the "machine offline" read-only mode is topology B).
  - 401 on REST → signed-out; WS failures see Finding 4.
  - Running: Stop replaces Send; the transcript streams; `ready.running` restores this after a reconnect (e2e `turn-state.spec.ts`, regression #506).
- **Desktop parity:** `Transcript.tsx`, `App.tsx`, `TurnFooter.tsx`, `Markdown.tsx`; mobile differences: collapsed groups open as bottom sheets for raw args/results instead of inline `<pre>`, no hover affordances (long-press instead), no right rail (artifacts, board, subagents, context, roots live behind sheets from other sections).
- **Copy:** `transcript.retry`, `transcript.user_more`, `transcript.user_less`, `transcript.copy_message`, `transcript.copied`, `transcript.turn.steps_label`, `transcript.turn.running`, `transcript.turn.declined`, `transcript.step.raw`, `transcript.step.hidden_count_label`, `transcript.approval.*`, `transcript.thinking_live`, `transcript.thinking_process`, `app.notice.*`, `app.thinking_hidden`, `app.compacting_context`, `app.preparing_sandbox*`, `misc.app.reconnecting`, `misc.app.reconnecting_sub`, `app.sleep.*`, `p3.foot.*`, `p3.fb.*`.

#### TurnPicker and recorded turns (inspector; P2, read-only)

- `TurnPicker.tsx` is part of the desktop Steps panel ("Turn N of M", a searchable list and a bar strip whose bar height is the turn's tokens; amber when it has issues). It reads `GET /v1/sessions/{id}/turns` → `{turns:[{turn_id, started_at, status, seq, usage:{pill, at_least,...}, issues:{warn,info}, issue_checks[], workers?[], ...}]}` (`app.py:859`, `manager.recording_turns` `manager.py:7576-7592`), then `GET .../turns/{turn_id}/steps`, `GET .../steps/{step_id}`, `GET .../turns/{turn_id}/issues`, and `POST .../issues/seen` to clear the amber ring. `GET .../recording` downloads the whole session recording as a JSON attachment (`app.py:885`, `Content-Disposition: attachment`).
- Mobile: P2, a read-only "Turns" screen from the session overflow (list with tokens and issues, tap for steps). The recording download goes to the share sheet. The steps and issues payload details belong with section 07/observability if that section exists; this file only fixes the routes' phase.

#### Project memory and board binding ("This session" menu)

- Desktop: composer "+" menu → "This session" → Project memory / Project board submenus (`Composer.tsx:765-806`, `ProjectBindMenu.tsx`).
- `GET /v1/sessions/{id}/project-menu?kind=memory|board` → `{kind, bound, derived:{kind:"git"|"folder", label, full, key}|null, named:[{name,key}]}` (`app.py:1458`, `manager.project_menu` `manager.py:11129-11148`). `bound` is the named project the session is bound to, or null = the folder's own derived project.
- `PUT /v1/sessions/{id}/bindings` `{kind, name|null}` → `{ok, bindings}` or `{ok:false, error}`; refused while a turn runs ("wait for the current task to finish first"), refused for an unknown session or unknown name; **drops the cached engine** so the next turn rebuilds (messages persist) (`app.py:1462`, `manager.set_binding` `manager.py:11150-11174`). The session record must exist, so this is unavailable on a draft that has never sent (`unknown session`).
- `POST /v1/sessions/{id}/project-name` `{kind, name}` → `{ok, ...entry}` names the derived project (UX-044 "Name current…") (`app.py:1470`, `manager.name_current_project` `manager.py:11176-11192`); errors: "session has no workspace" or the store's `ValueError` text.
- Mobile P1 as a "Project" sheet with two segmented lists. e2e `project-bindings.spec.ts`.

---

### Screen: Composer (bottom of the Session screen)

- **Entry points & navigation:** part of the Session screen; keyboard-avoiding; one per session; also reused by draft sessions.
- **Layout (mobile):**
  - Pending-card slot, sleep strip, plan dock (above the box).
  - Attachment chips strip (photos show thumbnails).
  - A "/" skill popup above the box when the draft is a bare `/query` (below).
  - Multiline text input (grows to about 6 lines, `Composer.tsx:259-274`).
  - Control row: "+" (attachments and session items), mode chip, spacer, model chip, effort and thinking controls (when the model supports them), mic, Send or Stop.
- **Data loaded:** `GET /v1/settings` for `models`, `model_labels`, `model_config`, `model_context_windows`, `model_ready`/`any_model_ready`, `model_picked_anyway`, `pdf_max_pages`, `pdf_max_mb`, `auto_approve`; `GET /v1/sessions/{id}/skills[?workspace=]` for the "/" menu; `GET /v1/sessions/{id}/model-settings[?model=]`; WS `ready` fields.
- **Actions:**
  - **Send** → WS `{type:"user_message", text, attachments?:[...], model?, skill?}`. Rules the client must enforce (server limits, each with the exact server message if violated, all as `input_rejected`):
    - `text` must be a string; it is trimmed; max **200,000 chars** (`_MAX_MESSAGE_TEXT_CHARS`, `app.py:60`; "Message too long (N chars; limit 200000).").
    - `attachments` a list of **at most 8** objects ("Too many attachments"), each `kind` in `image | pdf | text` ("Invalid attachment kind."), `name` string up to 1024 chars, `mime` string up to 255 chars.
    - Total attachment JSON size **at most 15,000,000 bytes** ("Attachments too large (limit 15 MB per message)", `app.py:61`, `:3696`); the whole frame is capped at **16 MiB** by uvicorn (`ws_max_size`, `run.py:238`; larger frames close the socket).
    - `image`: `data_url` starts `data:image/` and contains `;base64,`, length at most **12,000,000** chars (`MAX_IMAGE_CHARS`).
    - `pdf`: `data_url` starts `data:application/pdf;base64,`, length at most **15,000,000** chars (`MAX_PDF_CHARS`); the server also copies the PDF into the session's scratch folder (`materialize_pdf_attachments`, `app.py:3396-3413`) and rejects with "Could not save PDF attachment" on failure.
    - `text`: `text` string up to **200,000** chars each (`MAX_TEXT_CHARS`), inlined as `[Attached file: <name>]\n<body>` in the user turn (`attachments.py:76`).
    - Empty text with no attachments (and no skill) is silently ignored by the server (no frame back); the client must not send it.
    - Rate limit: **30 inbound frames per 10 s per connection**; the 31st gets "Too many WebSocket messages; reconnect and try again." and the server **closes with 1008** (`app.py:3510-3521`). Never send per-keystroke or heartbeat frames; the protocol has no ping, so use WS-library pings only if the library sends them at the protocol level.
    - `model` is optional and must be a string if present. The desktop sends the composer's visible model **with every message**; the first message binds the session, later ones may switch it (a persisted notice and a `model_changed` frame follow); a switch is silently skipped if a turn is already running (`app.py:3755-3764`, `_apply_model` `:3240-3262`). The server also **overrides the model** with the coworker's first runnable `models:` entry when the requested one is outside that list (`manager.resolve_persona_model`, called at `app.py:3227`), so always render the model from `ready.model` / `model_changed`, not from your local pick.
    - `skill` is optional: a non-empty string naming a skill in this session's effective menu, else `input_rejected` "Skill '<name>' is not available in this session." The server frames the model-facing text and keeps the user's literal `/name text` as the display line (`app.py:3767-3779`).
  - **Local echo**: the desktop appends the user bubble immediately and dedupes against `turn_start.input` (or `turn_start.display` for force-run) when it arrives (`App.tsx:1048-1080`); look past trailing notices when deduping.
  - **Stop** → `{type:"interrupt"}` (no payload). `manager.stop_session` also cancels any pending sleep and marks the session "stopped" so wakes do not restart it (`manager.py:3932-3939`). The engine emits `interrupted`, then `turn_done`. Stop also works on a session another client started.
  - **Mode menu** (see below) → `{type:"set_mode", mode}`.
  - **Model picker** → `{type:"set_model", model}` (only effective when idle; the desktop also carries the model on `user_message`). Sessions on a model the machine can no longer run auto-switch to the machine default, with a notice (`modelSwitch.ts`, OPE-260; `Composer.tsx:455-466` for the "mustPick"/"needsModel" blocked states).
- **Mode menu** (`Composer.tsx:39-58`, `ModeMenu` `:1018`): options, in order, with the exact wire values:
  - `discuss` "Discuss" (read-only conversation),
  - `interactive` "Ask for approval" (default),
  - `auto-approve` "Auto-approve" (a reviewer model judges each would-be card; **shown only when `settings.auto_approve === true`**, or when the session is already in it),
  - `bypass-approvals` "Bypass approvals" (full access minus hard floors; marked with a warning triangle; legacy saved value `"auto"` is folded onto it by `canonicalMode`).
  - **Never offered**: `plan` and `custom` (the server still honours sessions already in them), and **`dangerously-bypass-approvals`**: the server refuses it unless started with `--allow-dangerous-mode` ("... start the server with --allow-dangerous-mode, and only on a disposable machine or container", `app.py:3607-3617`). Mobile must not list it, ever; if `ready.mode` or a `mode_notice.mode` carries it, show a read-only chip "Dangerous bypass (set elsewhere)" and offer only switching away.
  - `set_mode` has **no acknowledgement frame on rejection**: an unknown value is dropped silently (`app.py:3599-3606`), the dangerous one gets `input_rejected`; a real change broadcasts `mode_notice {title?, text, mode}` to every viewer, and also persists a `mode_notice` (first Auto-approve entry, a long explainer) or `mode_switch` notice in the transcript. The client updates its chip only on `mode_notice.mode` (server truth), not optimistically.
  - Menu footer (when the session supports it): "Send approvals to the Inbox" toggle (attendance `attended` vs `inbox`) and the "auto" answer toggle: `GET/POST /v1/sessions/{id}/unattended` (section 03). The first switch to inbox sets the sticky Inbox unlock locally.
  - Team workers have no mode of their own (`followsLead`): a read-only "follows lead" chip.
- **Skill force-run** ("/" menu; P1): typing `/` as the first character with no whitespace after opens a popup listing `GET /v1/sessions/{id}/skills[?workspace=]` → `{skills:[{name, description, scope: global|project|coworker, enabled}]}` filtered to `enabled` (`app.py:535-538`, `manager.session_skills_view` `manager.py:10960-11000`). Picking inserts `/name ` inline; the client strips the prefix on send and passes `skill` separately; editing the prefix away un-picks the skill (`Composer.tsx:190-230`, `:468-480`). A pinned skill alone (no text) is sendable. On mobile, expose it through a "Skills" row in the "+" menu in addition to the "/" shortcut, since the soft keyboard makes `/` awkward. Muting a skill for the session: `POST /v1/sessions/{id}/skills {skill, enabled}` or `{skill, clear:true}` to inherit again, optional `workspace`; returns the updated list (`app.py:540-556`); this is the "Skills" group in the desktop right rail and the session-settings sheet. e2e `skills-forcerun.spec.ts`, `skills-session.spec.ts`.
- **Model picker** (`Composer.tsx:602-640`, P0): a bottom sheet. Source: `settings.models[]` (full ids like `provider:model`), `settings.model_labels` ("Name · Provider"), grouped "Local" (`ollama:`, `llamacpp:`, `vllm:` prefixes) and "Cloud", each with notes (context size and thinking for local models, provider and "Your pick · untested" for cloud), a search box when more than 6 entries (`searchFrom={6}`), the unavailable ones marked `onmachine.composer.model_unavailable` ("model unavailable") but not hidden. Footer link "Pick or configure a model…" goes to the model settings (section 09). When the list is empty the chip becomes "Connect a model" (`composer.model.connect`) and sending is blocked (`composer.connect_to_send`); when the current model cannot run but others can, sending is blocked with `composer.pick_to_send`. While `settings.models` is not loaded, a disabled "Loading models…" chip (`composer.model.loading`); never ship a baked-in model list. A coworker with its own `models:` list restricts the picker (section 05).
- **Per-session model settings** (`SessionModelControls`, `Composer.tsx:1189-1390`, P1):
  - `GET /v1/sessions/{id}/model-settings[?model=<full id>]` → `{thinking: bool|null, reasoning_effort: string|null, controls:{thinking:{support:"supported"|"not_supported", default}, reasoning:{support, levels[], default}}}` (`app.py:527`, `manager.session_model_settings` `manager.py:8654-8680`). `null` means "the model's own default". `model` is passed for a session with no engine yet.
  - `POST /v1/sessions/{id}/model-settings` `{thinking?: bool|null, reasoning_effort?: string|null}` → `{ok, session_id, ...same shape}` (`app.py:531`, `manager.set_session_model_settings` `manager.py:8612-8651`). **Requires a live engine**: for a session that has no engine the server answers `{ok:false, error:"session not running"}`. So the order on a draft is: open the socket, wait for `ready`, then POST. A value the model does not take is refused with a specific error. Sending `null` resets to the default.
  - UI: an effort pill (opens a slider over `levels`, labels `composer.model.effort_<level>`, "Faster ... Smarter", default marked, Reset) and a brain toggle for thinking; each appears only when the model has it; a small dot marks "differs from default". Re-fetch whenever the model changes. e2e `session-model-settings.spec.ts`, `composer-model-loading.spec.ts`.
- **Permission to attach / "+" menu** (`Composer.tsx:730-800`): "Attach to this message": Photo or image (`composer.attach_image`), PDF, Other file (text/code). "This session" group: Project memory, Project board (above). Mobile "+" sheet: Camera, Photo library, Files (PDF and text/code), then Skills, Project, and the session items. Drag-and-drop and paste (`onPaste`, images only) become: paste from clipboard (RN clipboard image) and the share extension ("Share to OpenWorker", P2).
- **Attachments on mobile** (`attach.ts`, `Composer.tsx:79-90`, `:403-455`):
  - Kinds the server accepts: image, pdf, text. Everything else (docx, xlsx, video, zip) is **not attachable**; show "Only images, PDFs and text files can be attached" rather than failing at the server.
  - Text recognised by extension (`TEXT_RE` in `attach.ts:4-5`: txt md markdown csv tsv json yaml yml log ini toml py js ts tsx jsx rs go java c h cpp sh html css sql xml) or `text/*` MIME. Read as UTF-8 text.
  - The desktop caps **each file at 10 MB** before reading (`attach.ts:3`); then the server's 15 MB aggregate cap applies to base64 data-URL sizes (+33%), so a 10 MB PDF is about 13.3 MB encoded. A sum check on the client is mandatory before send.
  - **Photos from a phone camera are 3 to 12 MB**: re-encode (resize longest edge to about 2048 px, JPEG quality 0.8, `expo-image-manipulator`) so a message with several photos stays under 15 MB; HEIC must be converted to JPEG (the server only checks the `data:image/` prefix, but providers reject HEIC).
  - Dedup chips by name plus payload size (`attKey`), cap at 8 (`mergeAttachments`).
  - **PDF limits** (Settings → Token savings): `settings.pdf_max_mb` (default 10, 1 to 10) and `settings.pdf_max_pages` (default 20, 1 to 100). Over-size is rejected locally with `composer.pdf_too_big`; pages are checked with `POST /v1/attachments/inspect-pdf` `{data_url}` → `{ok, pages?, bytes?, error?}` (`app.py:2876-2881`; errors "PDF is password-protected", "could not read PDF: <Class>", "not a PDF data URL"); over-page rejects with `composer.pdf_too_many_pages`; unreadable with `composer.pdf_unreadable`. The probe uploads the whole PDF a second time; on mobile, only call it when the file is under the size limit, and treat a network failure as "unknown, allow" like the desktop (`:411-419`, `catch` falls back to defaults). Rejection notices stay up about 8 s (`:228`).
  - Attachments on a send that fails server-side validation come back as `input_rejected`; keep the draft and attachments in the composer in that case (the desktop already cleared them locally; improve on it: clear only after `turn_start`).
- **Draft persistence** (`composerDraft.ts`, P1, easy): the draft `{text, attachments[], skill}` is saved per session under `coworker:composer-draft:v1:<sessionId>` on session switch, on unmount and on `pagehide`, restored when the session opens, and cleared when the message is sent; an empty draft is pruned. Mobile: same keys in MMKV/AsyncStorage (attachments as file URIs rather than data URLs so the store does not balloon); save on `AppState` change to background. e2e `draft-reload.spec.ts`, `Composer.draft.test.tsx`.
- **Voice input** (`Composer.voice.test.tsx`; P1): the desktop mic is **Tauri-only** (`isTauri()`, `Composer.tsx:339`, `:545`, `:920`) and uses the local `stt/` crate; the browser build and the **server have no speech-to-text**. Mobile uses on-device STT (iOS Speech framework, Android `SpeechRecognizer`, via `expo-speech-recognition`), appends the transcript to the draft, and sends text only; no audio ever goes to the server. Behaviours to copy: a recording state with waveform and elapsed time, Cancel (Esc on desktop), Send disabled while recording or transcribing (`!dictation?.recording`, `!dictationBusy`), transcript appended with a single space, errors under the box. Permissions (microphone and speech recognition) are requested on first use with an explanatory string.
- **Send-blocked states** (all disable Send or reroute the tap, desktop in `Composer.tsx:468-482` and `:946-970`):
  - Not connected (`!connected`).
  - Empty (no text, no attachments, no pinned skill).
  - A turn is running without an open gate: Send becomes **Stop**.
  - A proposal gate or question is open (`gateOpen`): Send stays enabled and **the typed text is the answer** (decline with feedback for team/items proposals; the answer for `ask_user`), not a new turn (`App.tsx:1520-1555`). Placeholder switches to `composer.placeholder_gate` or `composer.placeholder_question`. Section 03 owns the gate logic; the composer must expose `gateOpen` and `gateKind`.
  - Dictation recording or transcribing.
  - No model can run (`needsModel`: connect-a-model chip; `composer.connect_to_send`) or the chosen one cannot (`mustPick`: `composer.pick_to_send`).
  - A coworker that requires a folder and the draft has none: not blocked; the send opens the folder dialog (above).
- **States:** loading models (disabled chip); empty list (connect chip); error on settings fetch (retry, keep composer usable with the session's own model from `ready.model`); keyboard open (hide the setup row and plan dock); offline (Send disabled, draft kept).
- **Desktop parity:** `Composer.tsx`; e2e `composer.spec.ts`, `composer-overflow.spec.ts`, `composer-platform.spec.ts`, `composer-model-loading.spec.ts`, `model-switch.spec.ts`, `question-composer.spec.ts`, `usage-chip.spec.ts`.
- **Copy:** `composer.placeholder`, `composer.placeholder_gate`, `composer.placeholder_question`, `composer.stop`, `common.send`, `composer.attach`, `composer.attach_image`, `composer.attach_other`, `composer.attach_this_message`, `composer.attach_this_session`, `composer.pdf_too_big`, `composer.pdf_too_many_pages`, `composer.pdf_unreadable`, `composer.mode_label`, `composer.mode.discuss|interactive|auto_approve|auto` and `*_desc`, `composer.reviewer_paused_tip`, `composer.approvals_to_inbox`, `composer.approvals_to_inbox_help`, `composer.model.search`, `composer.model.group_local`, `composer.model.group_cloud`, `composer.model.connect`, `composer.model.loading`, `composer.model.effort_label`, `composer.model.effort_<level>`, `composer.model.faster`, `composer.model.smarter`, `composer.model.thinking_label`, `composer.model.thinking_on|off`, `composer.model.reset_to`, `composer.voice.*`, `composer.listening_sr`, `composer.starting_mic`, `composer.starting_transcribe`, `composer.err_*`.

---

## 2b. The session WebSocket protocol (`/ws/session/{id}`), complete

Everything the Session screen and Composer depend on. Handler: `app.py:2954-3790`.

### Connection

- URL: `ws(s)://<host>/ws/session/<id>?workspace=<server path>&agent=<persona id>`. `workspace` may be empty (the server then provisions a scratch folder for knowledge-family agents, or closes for code-family: Finding 5). `agent` defaults to `code` (`app.py:2966`). Query values must be URL-encoded.
- Auth: subprotocols `["openworker", <token>]`; the server accepts if any listed protocol equals the token (`app.py:258-267`) and answers `openworker` (`:2965`). If the server runs with **no** `COWORKER_API_TOKEN`, auth is skipped and no subprotocol is negotiated (`:2965`); a client that offers a subprotocol list to a server that selects none will fail on some stacks. Connect without protocols when the user's profile has no token.
- Origin gate: Finding 3.
- Optional header `X-OpenWorker-Actor` (controller-injected, topology B): not used by mobile.
- The handler builds the engine off the event loop before it sends anything, then sends `ready`; a connect to a cold session can take seconds (sandbox, MCP tools). Show "Connecting…" and allow cancel.

### Server to client frames (all JSON `{type, data}` unless noted)

| Type | When / payload (cite) | Mobile handling |
|---|---|---|
| `ready` | First frame after engine build. `{session_id, running, agent, model, mode, sandbox, workspace, temp_workspace, command_trust, context, branch, worktree}` (`app.py:3343-3381`). `agent` falls back to `"code"`; `mode` is the enum value (may be legacy `"auto"`); `workspace` is the executor cwd or null; `branch`, `worktree` from `manager.session_branch/worktree`. | Set header facts; `running` seeds Stop vs Send; `context` seeds the ring; adopt `workspace` if the draft had none; `temp_workspace` selects the label; `command_trust.required` opens the trust sheet; clear "sandbox preparing". On every open, run the resync (below). |
| `turn_start` | `{input, source?, display?}` (`engine.py:1078-1100`). `source` is the connector sidecar for channel-delivered turns. Also fires for background turns (self-wake, channel delivery, resume), which have no local send. | `running=true`; clear buffers; if `source.connector` add a connector card; else add the user line if not already echoed (use `display` over `input`). |
| `assistant_delta` | `{text}` token chunk. | Append to the stream buffer (coalesce). |
| `reasoning_delta` | `{text}` model thinking chunk (display only, never replayed). | Append to the reasoning buffer; hide per setting. |
| `assistant_message` | `{text, tool_calls:[names], reasoning?, usage?, finish_reason?, max_output_tokens?, reasoning_effort?, served_by?, context}` (`engine.py:1455-1484`). | Finalise the assistant item; add usage; update context; clear buffers. |
| `tool_proposed` | `{name, arguments, tool_call_id}`. | Add a tool row ("..."); `todo_write` with `todos|items` updates the plan dock. |
| `tool_started` | `{name, tool_call_id}` (`engine.py:2021`, `:2033`). **Desktop ignores.** | Optional "running" badge. |
| `tool_finished` | See "Tool step data" above. | Finalise the row; retire the matching gate card and the polled Inbox copy by `tool_call_id`; `sandbox` refreshes the chip; `reviewer_paused` adds a notice. |
| `iteration_end` | `{iteration}` after each model response plus tool results (also a persistence checkpoint). **Desktop ignores.** | No UI; use as a "safe to persist local cache" tick. |
| `turn_summary` | `{count, failed, reads, actions[]}` of actions auto-approve let run without a card (`engine.py:342-354`, emitted just before the turn ends). **Desktop's switch has no case**; the transcript's `UnaskedSummary` is built from tool provenance instead (`Transcript.tsx` `unaskedTools`). | P1: render "N changes ran without asking" from this frame (cheaper than recomputing). |
| `turn_end` | `{status: "completed"|"sleeping"|"truncated"|"max_iterations_exceeded", iterations, continuations?, text?}`. | `truncated` and `max_iterations_exceeded` add warn notices. `sleeping` means the agent scheduled itself: the list row becomes `liveness: sleeping`. |
| `turn_done` | `{}` **always the last frame of a turn**, sent from the `finally` of `run_turn` (`app.py:3441-3449`) whether the turn ended, errored, was interrupted or crashed. | `running=false`; refresh list; refetch footers; refetch artifacts (section 05); finalise a manual automation run if this was its first turn. |
| `error` | `{error, error_type, raw?}`; also sent before an immediate close on engine-build failure (4403) and when no workspace. | Warn notice with Retry (except for 4403/no-workspace). Flush partial text. |
| `input_rejected` | `{error}` validation or busy rejection. Not a provider failure: **no Retry**, does not flush the stream. | Warn notice; restore the draft. |
| `interrupted` | `{iterations}` after Stop. | Flush partial; "Interrupted." notice. |
| `compacting` | `{}`. | Transient "compacting context" until the next other event. |
| `compacted` | `{text, compaction}`. | Divider notice. |
| `continuation` | `{text}` reply cut at the output limit; engine nudges the model. | Info notice. |
| `sandbox_preparing` / `sandbox_ready` | `{provider}` / `{provider, enforcement, reason, sandbox}`. | Waiting row; chip. |
| `model_changed` | `{model, text}` after a real model switch. | Header; notice. |
| `mode_notice` | `{title?, text, mode}` (broadcast adds `mode`, `manager.py:8190-8192`); also sent directly after `ready` for a session already in Auto-approve with no prior notice (`app.py:3457-3475`). | Chip; notice. |
| `export_notice` | `{text}` (company observability policy), sent right after `ready` on an empty session, once. | Notice. |
| `session_title` | `{session_id, title}` after auto-titling (`manager.py:10304`). Desktop ignores. | Update header and row. |
| `workspace_changed` | `{workspace, branch, worktree}`. | Folder and branch chips. |
| `memory_saved` | `{id, scope, summary, content, previous}`. | Inline card with Undo (section 07). |
| `agent_task` | subagent state payload (`manager.py:1136`, `agent_tasks.py`). | Refresh the subagent list. |
| `task_done` | `{task, id, text (280 chars), run_id}`, automation-run sessions only. Desktop ignores. | Run-finished banner. |
| `step` | `{type:"step", events:[...]}` (top-level `events`; 100 ms batches). | Ignore. |
| Prompt and card frames | `permission_required`, `directory_requested`, `tool_requested`, `connector_requested`, `question_requested`, `plan_proposed`, `team_proposed`, `items_proposed` | **Section 03.** Note: when the session is unattended (inbox attendance) the desktop suppresses these cards because they are parked in the Inbox (`App.tsx:1115-1153`). |

Types that exist in `types.ts:1-45` but have no server emitter found: `inbound`. Treat unknown `type` values as ignorable, never as errors (the desktop does: unknown cases fall through the switch).

### Client to server frames

| Type | Payload | Behaviour |
|---|---|---|
| `user_message` | `{text, attachments?, model?, skill?}` | Above. Starts a turn through `claim_turn`; rejected if running. |
| `interrupt` | none | `manager.stop_session`. |
| `retry` | none | `claim_turn(retry=True)`; only meaningful after an error notice. |
| `set_mode` | `{mode}` | Above. |
| `set_model` | `{model}` | Applied only when idle; a non-string is `input_rejected` "Invalid model: expected a string." |
| `allow_anyway` | `{name, arguments}` | Section 03 (reviewer-denied tool override); validated with specific `input_rejected` messages. |
| `approval`, `directory_response`, `tool_response`, `plan_response`, `team_response`, `items_response`, `connector_response`, `question_response` | see section 03 | They resolve **the session's single pending prompt** (`_resolve_pending`, `app.py:3263-3270`), by whichever socket sends first; REST `POST /v1/inbox/{id}/resolve` is the idempotent alternative. |
| anything else | | `input_rejected` "Unknown WebSocket message type: <kind>." A non-object, a missing/non-string `type`, or non-JSON text is also `input_rejected` (`app.py:3500-3528`). |

### Limits and close codes

- Per connection: 30 inbound frames per 10 s (then 1008); 16 MiB per frame; 200,000-char text; 8 attachments; 15 MB attachments; see the send rules above. Outbound frames are not size-capped; a single `ready.context` or `tool_finished` is small, but `assistant_message` can carry long text.
- Close codes: **4403** session refused (final, do not reconnect; an `error` frame precedes it); **1008** rate limit exceeded after accept, or auth/origin failure before accept (Finding 4); **1000** after the "no valid workspace" error; any other code or an abnormal close (1006) is a drop: reconnect. Server shutdown aborts sockets (`ws_guard.abort_open_websockets`).
- **Slow-reader drop:** `WebsocketGuard` aborts the TCP transport of a guarded socket if a server send cannot finish within **15 s** (`ws_guard.py:SEND_TIMEOUT_SECONDS`, `GUARDED_PATHS = ("/ws/session/", "/ws/events")`; override with env `COWORKER_WS_SEND_TIMEOUT`). A backgrounded phone that stops reading while the server keeps streaming will be dropped, usually without a close frame. Do not rely on the app staying connected in the background (section 07).
- **There is no heartbeat in the protocol.** Idle sockets are kept alive only by TCP; mobile networks and reverse proxies may idle-timeout (nginx default 60 s `proxy_read_timeout`). Document in setup (section 01) that the proxy must allow long-lived idle WebSockets, or enable WS-level pings in the RN WebSocket library (not exposed by RN's built-in `WebSocket`).

### Reconnect and resync algorithm

The server has **no replay and no cursor**. Tokens streamed while disconnected are lost; persisted messages are the truth.

1. **Backoff**: on any close that is not 4403 and not user-initiated, retry at **1 s, 2 s, 4 s, 8 s, then every 15 s** (`SESSION_RECONNECT_MS`, `api.ts:3681-3683`; reset to 0 on a successful open, `:3727`). Add 0 to 25% jitter. Pause the loop while the app is backgrounded and restart immediately (attempt 0) on foreground; also restart when the network comes back (NetInfo).
2. **On open**: wait for `ready`. If `reconnected` (attempts > 0 or a foreground resume): (a) `GET /v1/sessions/{id}/messages` and **replace** the items and usage wholesale (`itemsFromMessages`), (b) `GET /v1/inbox?session_id={id}&state=pending` to restore parked cards (`App.tsx:1323-1345`). Do both even if the socket never closed visibly, since NAT or proxy drops can be silent for minutes.
3. **`ready.running`** is authoritative: set `running` from it (the reconnect missed `turn_start`); if true, show Stop and the waiting row; a following `turn_done` ends it. If `running` is true the streamed text so far is **not** replayed; the persisted tail (up to the last `iteration_end` or `permission_required` checkpoint) arrives via `/messages`, and new deltas continue from "now". Accept a short visual gap: start the next streaming bubble from the first delta after resync.
4. Discard local streaming buffers on reconnect (they are stale). Keep the user's unsent draft. If a `user_message` was sent in the last second before a drop, check `/messages` for it before offering "resend" (the desktop's outbox only covers the CONNECTING window, `api.ts:3689-3699`: a payload sent while the socket is connecting is queued and flushed on `open`; one sent while closed is dropped).
5. After 4403: stop, show the error text, and let the user change model or folder, then call "Try again" (a new `Session`).
6. **Stale-socket protocol on view change**: when leaving the Session screen, close the socket and null its handlers first (`api.ts:3844-3852`), because a late `close` from the old socket must not mark the new session disconnected. Keep one session socket at a time; navigating list to session to another session must tear down the first.
7. **Background**: iOS suspends the app shortly after backgrounding and Android may kill the socket; on `AppState` "active" run the reconnect path. Do not try to hold a socket open with background audio or location hacks.

### Multi-viewer behaviour

- Every connected socket for a session is registered (`register_session_client`, `app.py:3457`; `manager.py:7503-7510`) and receives every broadcast event, **including the socket that sent the message**. Desktop and phone can watch the same session at once.
- Either viewer can send Stop or answer a prompt; the first prompt answer wins (the inbox resolution is idempotent). Only one `user_message` can start a turn; the second gets `input_rejected` "already running".
- Prompts parked while attended are shown inline; **when the last viewer disconnects they are promoted to the Inbox** (`promote_pending_prompts`, `app.py:3785-3790`, `manager.py:8154`), which is the hook a future push relay would use.
- A viewer that connects mid-turn receives no earlier frames; use the resync above.
- Another client's user message arrives on this client as `turn_start {input}` with no local echo, which the dedupe logic turns into a user line.

---

## 3. Route disposition (every route in scope)

| Method | Path | Mobile use (screen → action) or "Not on mobile: reason" | Phase |
|---|---|---|---|
| GET | `/v1/sessions` | Sessions list → load and 5 s poll; `?workspace=` filter optional (`app.py:850`) | P0 |
| PATCH | `/v1/sessions/{id}` `{title}` | List/Session → Rename (`app.py:989`; HTTP 200 with `{ok:false,error}` on duplicates) | P0 |
| PATCH | `/v1/sessions/{id}` `{pinned}` / `{archived}` | List/Session → Pin, Archive (separate calls; title ignored if combined) | P0 |
| DELETE | `/v1/sessions/{id}` | List/Session → Delete (two-step confirm) (`app.py:1000`) | P0 |
| GET | `/v1/sessions/{id}/messages` | Session → open and every resync (`app.py:854`) | P0 |
| WS | `/ws/session/{id}` | Session → live stream; protocol in section 2b (`app.py:2954`) | P0 |
| GET | `/v1/workspaces/recent` | New session → folder chip (`app.py:808`) | P0 |
| POST | `/v1/workspaces/open` | New session → type a server path, optional create (`app.py:812`) | P0 |
| POST | `/v1/workspaces/temp` | New session → "Temporary folder" at send (`app.py:829`) | P0 |
| POST | `/v1/workspaces/pick` | Not on mobile: opens a native folder dialog on the server's screen and blocks (`manager.pick_native_folder`, `manager.py:4715`); use recent, typed path or temporary folder | Excluded |
| GET | `/v1/workspaces/trusted` | Settings or folder sheet → list trusted folders (`app.py:818`) | P1 |
| POST | `/v1/workspaces/trust` | Trust prompt sheet → grant or revoke (`app.py:822`) | P1 |
| POST | `/v1/sessions/{id}/save-as-project` | Session overflow → Save as project, then reconnect (`app.py:838`) | P1 |
| GET | `/v1/sessions/{id}/model-settings` | Composer → effort/thinking controls (`app.py:527`) | P1 |
| POST | `/v1/sessions/{id}/model-settings` | Composer → set effort/thinking; needs a live engine (`app.py:531`) | P1 |
| GET | `/v1/sessions/{id}/skills` | Composer "/" menu and session skills sheet (`app.py:535`) | P1 |
| POST | `/v1/sessions/{id}/skills` | Session skills sheet → mute or inherit a skill (`app.py:540`) | P1 |
| GET | `/v1/sessions/{id}/footers` | Transcript → per-answer footer and rating state (`app.py:976`) | P1 |
| GET | `/v1/sessions/{id}/turns/{turn_id}/feedback` | Transcript → prefill the rating card (`app.py:980`) | P1 |
| PUT | `/v1/sessions/{id}/turns/{turn_id}/feedback` | Transcript → thumbs up/down with reasons and note (`app.py:984`) | P1 |
| GET | `/v1/sessions/{id}/usage` | Session sheet → recorded token usage (`app.py:871`); P1 can derive totals from message `usage` instead | P1 (optional) |
| GET | `/v1/sessions/{id}/turns` | Turns screen → list recorded turns (`app.py:859`) | P2 |
| GET | `/v1/sessions/{id}/turns/{turn_id}/steps` | Turns screen → a turn's steps (`app.py:863`) | P2 |
| GET | `/v1/sessions/{id}/steps/{step_id}` | Turns screen → one step in detail (`app.py:867`) | P2 |
| GET | `/v1/sessions/{id}/turns/{turn_id}/issues` | Turns screen → a turn's issues (`app.py:876`) | P2 |
| POST | `/v1/sessions/{id}/issues/seen` | Turns screen → clear the amber unseen ring (`app.py:880`) | P2 |
| GET | `/v1/sessions/{id}/recording` | Turns screen → export JSON to the share sheet (`app.py:885`) | P2 |
| GET | `/v1/sessions/{id}/project-menu` | Session → Project memory/board sheet (`app.py:1458`) | P1 |
| PUT | `/v1/sessions/{id}/bindings` | Session → bind or unbind a named project (`app.py:1462`) | P1 |
| POST | `/v1/sessions/{id}/project-name` | Session → "Name current…" (`app.py:1470`) | P1 |
| POST | `/v1/attachments/inspect-pdf` | Composer → PDF page-count check before attach (`app.py:2876`) | P1 |
| (dependency) GET | `/v1/settings`, `/v1/agents`, `/v1/personas`, `GET /v1/inbox?session_id=`, `GET/POST /v1/sessions/{id}/unattended` | Read by this screen; owned by sections 09, 05 and 03 | n/a here |
| (dependency) POST | `/v1/settings/hide-reasoning`, `/v1/settings/nav-layout`, `/v1/settings/sessions-peek` | Not on mobile as writes: server-shared UI preferences that would change the desktop; mobile keeps device-local equivalents | X (by design) |

Phase X for client-to-server capabilities that the server does not offer: mid-turn user steering over the session socket (no server path; see Finding 1) and a message-content search (no endpoint).

---

## 4. Desktop-only / excluded items

- **`POST /v1/workspaces/pick`** and the Tauri `chooseFolder` command: native folder dialog on the server host. Alternative: recents, typed path, temporary folder, `create:true`.
- **Reveal in Finder / open in default app, window drag, tray, keep-awake, updater**: Tauri; not a mobile concern.
- **Local dictation** (`getDictationStatus`, `startDictation`, `stopDictation`, `getDictationLevel`, `cancelDictation` in `tauri.ts`; the `stt/` crate and its model download): replaced by on-device STT.
- **Drag-and-drop of files onto the composer** and **window paste of images**: replaced by the "+" sheet, clipboard paste and (P2) a share extension.
- **Machine grouping, "runs on" chip, machine-offline snapshots, `machine_offline`/`machine_name`** (topology B, `getAllSessions` machine fan-out, `api.ts:300`): not applicable to a standalone server. Keep a `basePath` seam (FEATURE_MAP §1) so they can return later.
- **Cloud mode** (`isCloudMode()`, hosted dashboard sign-in gate, `machine` draft gate): topology B.
- **Hover-only affordances** (copy and timestamp strip, row kebab visible on hover, tooltips): long-press, swipe and bottom sheets.
- **Right rail** (Context, Artifacts, Board, Subagents, Steps, Roots, Sites, Connectors): not one screen on mobile; each piece is owned by its section and opened from sheets.
- **`TurnPicker` bar strip with 200+ bars** (UX shaped for a wide pane): P2 inspector uses a plain list.
- **Settings preferences stored server-side but about the desktop sidebar** (`nav_layout`, `sessions_peek`, `hide_reasoning_running`): read-only defaults; mobile owns its own.
- **`dangerously-bypass-approvals`**: never exposed (and the server refuses it without `--allow-dangerous-mode`).
- **`plan` and `custom` modes**: hidden on the desktop picker since 2026-07-22 (`Composer.tsx:21-26`); mobile mirrors that.

---

## 5. Open questions / risks

1. **RN WebSocket Origin header** (Finding 3): unverified; a day-1 spike with a throwaway Expo app against a real server decides whether `headers: {Origin: "http://localhost"}` is needed, and whether `expo` on both platforms honours it. If one platform cannot override Origin, WebSockets are impossible on that platform without a server change or a reverse-proxy rewrite (a proxy rule that strips or rewrites `Origin` is deployment configuration, not a server code change, and is the fallback for the setup guide).
2. **Token charset** (Finding 2): the setup guide (section 01 and FEATURE_MAP §9) must tell users to generate a hex or base64url `COWORKER_API_TOKEN`, and the connect screen must refuse a token that cannot work over WS.
3. **Steering** (Finding 1) is not available. If product wants it, it needs a server change (`queue_steering` from the socket); until then the UX is Stop-then-send and a queued draft ("send when the agent finishes" toggle that auto-sends on `turn_done`, a client-side convenience we can offer in P1).
4. **No stream replay**: a long assistant answer interrupted by a drop loses its live tail; the persisted copy appears only at the next checkpoint (`iteration_end` or `permission_required`) or turn end. During a very long single-iteration answer the user may see a gap after reconnect. Acceptable but should be documented in the app's reconnect strip ("catching up…").
5. **Token budget on mobile for `/messages`**: the endpoint returns the whole thread on every resync (no pagination, `FEATURE_MAP.md` §5). Large tool results and base64 images inside the thread can reach tens of MB. Mitigations on the client only: cache by `session_id`, fetch with gzip (confirm the server proxy compresses), render the last N items first, and consider that images inside `content` parts are data URLs (memory). Measure early with a 500-message session.
6. **`result_preview` is 300 chars**: users will expect to read full tool output; only `/messages` has it. Decide whether the raw view refetches the thread or just shows the preview.
7. **Session list scale**: `GET /v1/sessions` returns every session with a per-row `usage` map and no paging; at a few thousand sessions the 5 s poll gets heavy on cellular. Poll at 5 s only on the list screen in the foreground; 15 s elsewhere; stop when backgrounded.
8. **`archived` side effect**: archiving removes worktrees (`manager.py:10654-10667`); the app should warn before archiving a session known to have a worktree.
9. **Duplicate titles are refused** on rename (`manager.py:10645`); surface the server's error text verbatim.
10. **Attachment size UX**: a phone user attaching a few camera photos will hit 15 MB quickly; the downscale policy (2048 px, quality 0.8) is a product decision. A PDF near 10 MB is uploaded up to twice (inspect plus send). Consider skipping `inspect-pdf` for files under about 1 MB (page limit cannot realistically be exceeded).
11. **`GET /v1/sessions/{id}/model-settings` on a never-opened session** returns controls for `?model=` but `POST` fails ("session not running") until a socket has built the engine; the composer must order its calls accordingly (section 2, model settings).
12. **Unseen ring without an inspector**: if `/turns*` stays P2, hide `issues_unseen` rather than show an unclearable indicator.
13. **Draft persistence key scheme** should include the server profile id, since a user can have several servers and session ids are only unique per server.
