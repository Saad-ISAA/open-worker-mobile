# 05 Automations, Coworkers (personas), Skills, Memory

> Scope: `/v1/automations*`, `/v1/personas*`, `/v1/cloud/gallery*`, `/v1/skills*`, `/v1/memory*`, plus the `/ws/events` event `automation_run_started` and the session-socket event `memory_saved`.
> Desktop components: `ScheduledView.tsx`, `AutomationQuickstart.tsx`, `PersonasTab.tsx`, `PersonaView.tsx`, `PersonaDoing.tsx`, `GalleryModal.tsx`, `SkillsTab.tsx`, `MemorySection.tsx` (all under `surfaces/gui/src/components/`), API wrappers in `surfaces/gui/src/api.ts`.
> Status: draft; verify before implementing.
> Paths below are relative to the upstream repo `openworker/` unless noted. Server = `coworker/server/app.py` ("app.py") and `coworker/server/manager.py` ("manager.py").
> The server is used as-is. Auth is the one shared token; there are no accounts.

## 1. What this is (user terms)

- **Automations** are scheduled tasks ("every weekday at 09:00, summarise my inbox"). In the desktop app they live on a Scheduled page and as a band in the sidebar (`ScheduledView.tsx`, e2e `sidebar-automations.spec.ts`). Each run is a normal, reopenable conversation with the id `__run__<run_id>` (`automation/models.py:249-251`). The **scheduler runs on the server** (`manager.py:9657` `_run_scheduled_task`), so the phone needs no keep-awake and no background work for a run to happen. The server hint says it plainly: "Runs only while openworker-server is up — a missed schedule catches up once when it next starts." (`en.json` `automations.server_hint`).
- **Coworkers (personas)** are the named agents in the agent picker (Cowork, Chat, Code, plus installed ones). Users enable or disable them, choose a default, read a detail page, set which connectors each one starts with, and install new ones from Git, a zip or the cloud Gallery.
- **Skills** are reusable instruction folders (`SKILL.md`) the agent can follow, global or per project. Users create, edit, enable, delete, move and upload them.
- **Memory** is the list of lasting facts the agents saved about the user, plus a free-text "Your instructions" box and an on/off switch. After a save the transcript shows "I'll remember that" with Undo.

Phone-first fit: Automations and Memory are small, list-and-form screens that suit a phone well. Coworkers and Skills are mostly read and toggle on mobile, with authoring as a later phase.

## 2. Mobile screens

### Screen: Automations list
- **Entry points & navigation:** a bottom-tab entry or a section in the Sessions/Inbox hub (the shell is decided in another section). A numeric badge on the entry = sum of `unseen_runs`. Tapping the `automation_run_started` toast also lands in the run's session (see Screen: Run-started toast). Deep link: `openworker://automation/{id}`.
- **Layout (mobile, top to bottom):**
  - Header "Automations" with subtitle "Recurring tasks OpenWorker runs on a schedule." (`automations.title`, `automations.sub`) and a "New" button.
  - A one-line info banner with `automations.server_hint`. Dismissible, shown once per server.
  - A "Start from a template" grid or horizontal carousel (see Screen: Template quickstart). Shown above the list when the list is empty, collapsed below it otherwise.
  - Rows, one per automation, as cards:
    - Title.
    - Human schedule (`schedule`), or "Paused" when `enabled` is false.
    - "Next: <local time>" from `next_run` (epoch seconds, `ScheduledView.tsx:fmt`).
    - A last-status dot from `last_status` (ok / error / skipped / running) and the run count.
    - An unseen pill with the count of `unseen_runs`, tinted danger when `unseen_failed`.
  - Swipe actions: left = Delete (with confirm), right = Pause or Resume. Long-press = Run now, Edit, Delete. A trailing switch on the row is the enable toggle.
  - Pull to refresh.
- **Data loaded:** `GET /v1/automations` (`app.py:2921` → `manager.list_automations`, `manager.py:9768`) → `{tasks:[...]}`. Each task is `ScheduledTask.public()` (`automation/models.py:208`) plus `unseen_runs` and `unseen_failed`:
  - `id`, `title`, `instructions`.
  - `schedule` (human string) and `schedule_raw {kind, cron, fire_at, timezone}`.
  - `workspace`, `agent`, `enabled`.
  - `next_run`, `last_run`, `last_status`, `run_count`.
  - `notify_on_completion`, `seen_runs_at`.
  - `always_allowed[{entry, tool, target}]`.
  - The desktop re-polls every 5 s (`ScheduledView.tsx:86-91`). On mobile, poll every 5 s while the screen is focused, and once on app foreground. WS: `/ws/events` for `automation_run_started` (refresh on receipt).
- **Actions:**
  - Open a row → Screen: Automation detail.
  - Enable / disable → `PATCH /v1/automations/{id}` body `{enabled}`; refresh the list.
  - Delete → `DELETE /v1/automations/{id}` → `{ok, id}`.
  - New → Screen: Automation form, or a template.
- **States:**
  - Loading: skeleton rows.
  - Empty: the template grid and a "New automation" button. The desktop e2e `automations-manage.spec.ts` ("deleting the last one shows the empty state") confirms the empty state.
  - Error: the desktop swallows list errors into an empty list (`.catch(() => setTasks([]))`). Mobile should instead show "Can't reach server" with Retry, to tell it apart from "none".
  - Offline: show the cached list greyed with a "last updated" stamp.
  - 401: go to the connect screen.
- **Desktop parity:** `ScheduledView.tsx:73-215`. Desktop also lists a "joined machine's" automations (`machine_id`, `getAutomations()` in `api.ts:3259`); that is topology B, not applicable to a standalone server, so ignore `machine_id` and `machine_name`.
- **Copy:** `automations.title`, `.sub`, `.new_btn`, `.paused`, `.next`, `.run_count`, `.last`, `.delete_title`, `.delete_aria`, `.server_hint`, `p3.runs.on_machine` (skip).

### Screen: Template quickstart (sheet)
- **Entry points & navigation:** the template grid on the list or empty state; a card tap opens a bottom sheet.
- **Layout:** six built-in templates (`AutomationQuickstart.tsx:TEMPLATES`, line 66 onward):
  - GitHub weekly digest (`github`): weekly on Mon 09:00. Needs Slack and GitHub connectors, a repo, a channel. Write-consent line.
  - Pipeline digest (`pipeline`): weekly on Mon 09:00. Needs Slack and HubSpot, a channel. Write-consent line.
  - Morning brief (`brief`): daily 08:00. Needs Google Calendar and Gmail. A "deliver to" choice, app or Slack.
  - News (`news`): daily 08:00. No connectors.
  - Inbox digest (`inboxdigest`): weekdays 09:00. Needs Gmail.
  - Weekly cleanup (`cleanup`): Fri 17:30. No connectors.

  The sheet has, from top to bottom:
  - The template blurb and a connector checklist ("Connect X to continue" gate, `automations.gate_connect`).
  - Inputs for repo and channel where the template needs them.
  - A day picker (Mon..Sun, weekdays, daily; `DAYS` map, line 28 onward) and a time picker.
  - A consent line for write templates.
  - A Create button.
- **Data loaded:** the connector connected-state, from `GET /v1/connectors` (owned by another section; read only). Templates are client constants, so copy them from `AutomationQuickstart.tsx` and the `automations.tmpl_*` locale keys.
- **Actions:** Create → `POST /v1/automations` body `{title, instructions, cron, permissions}`. `permissions` is `[{tool:"send_message", target:<channel>, access:"write"}]` only when the template is a write recipe, the consent box is ticked and a channel is set (`AutomationQuickstart.tsx:283-293`). The server keeps only target-bound `write` entries and drops the rest, fail-closed (`automation/models.py:39-61` `grant_entries`).
- **Connector gate on mobile:** the desktop's "Connect" button opens OAuth on the host (`connectManaged`, `AutomationQuickstart.tsx:270-277`). That cannot work from a phone (see FEATURE_MAP §3.9). On mobile, a template whose connector is not already connected shows "Connect X on the server first" and the Create button is disabled. Templates with `conns: []` (news, cleanup) always work. Phase accordingly.
- **States:** server error `{ok:false,error}` is shown inline under Create.
- **Desktop parity:** `automations-quickstart.spec.ts`. Same templates and the same cron building. Mobile drops the in-sheet connect flow.
- **Copy:** `automations.tmpl_*_title|blurb|instructions`, `automations.cadence_*`, `automations.day_*`, `automations.freq_*`, `automations.why_*`, `automations.gate_connect`, `automations.gate_join`.

### Screen: Automation form (create and edit)
- **Entry points & navigation:** "New" on the list; "Edit" on the detail. Full-screen modal on phone.
- **Layout (top to bottom):**
  - Title (single line) and Instructions (multi-line), required.
  - **When**, using the desktop's simple UI:
    - Time picker (native).
    - Repeat segmented control: Every day / Weekdays / Weekends (`ScheduledView.tsx:261-267`). The mapping to cron is `"{m} {h} * * {dow}"` with `dow` = `*`, `1-5` or `0,6` (`toCron`, lines 41-46). `fromCron` (lines 27-37) parses it back, falling back to 09:00 daily for anything it does not recognise.
    - Mobile superset (the server accepts any valid 5-field cron):
      - Individual weekdays, via the Quickstart `DAYS` map (`mon`..`sun` = dow 1..6,0).
      - Day of month (`monthly`).
      - "Once at <date and time>" → send `fire_at` (an ISO datetime) instead of `cron`.
      - "Custom cron" under an Advanced disclosure, validated server-side (`croniter.is_valid`).
  - **Timezone**: a picker defaulting to "Server's local time" (value `local`, the server default; `manager.py:9818`), with an option "This phone (<IANA name>)". The scheduler resolves any IANA name via `ZoneInfo` (`automation/store.py:58-66`). Show the "Next run" preview computed from the phone's clock and the chosen zone, and warn when `local` is the server's zone and may differ from the phone's.
  - **Permissions ("Allowed without asking")**, on create only. A list of write-only standing grants `{tool, target}`. In practice these come from templates (a Slack channel). A free-form builder is P2: the user must know a tool name and a target, and the server accepts only `rule_eligible` tools.
- **Data loaded:** edit prefills from `GET /v1/automations/{id}` (`app.py:2929` → `manager.get_automation`, `manager.py:9793`) → `{task, runs, failed_in_a_row}`.
- **Actions:**
  - Create → `POST /v1/automations` body `{title, instructions, cron | fire_at, timezone, permissions}` → `{ok, task}` or `{ok:false, error}` (messages: "title is required", "instructions are required", "provide a cron (recurring) or a fire_at ISO datetime (one-time)", "invalid cron expression: …"; `manager.py:9810-9835`).
  - Edit → `PATCH /v1/automations/{id}` body `{title?, instructions?, cron?, enabled?, revoke?}` (`manager.py:9858-9887`). That is **the whole edit surface**. See §5 for the consequences.
- **Fields the task model has but REST cannot set (do not build UI for them):**
  - `notify_on_completion` (default true), `notify_target`, `max_runs`, `model`, `workspace`, `agent`. The create route hard-codes `workspace` to a fresh scratch folder (`_provision_scratch`), `agent="cowork"` and `origin_surface="cowork"` (`manager.py:9836-9856`), and ignores any such keys in the body. `update_automation` ignores them too. Today they are only settable by the agent's own `create_scheduled_task` tool (`automation/tools.py:158`).
  - `fire_at` and `timezone` cannot be changed on edit. Sending `cron` on an existing one-time task flips it to `kind:"cron"` (`manager.py:9874`).
  - Mobile therefore **displays** `notify_on_completion`, `max_runs` (not even in `public()`, so hidden) and `agent` read-only where available, and does not offer them as inputs. The user can still create such automations by asking the agent in a chat ("every Monday, remind me to…"), which uses the agent tool. That is the supported route for notify targets, a max run count, a model or a project folder.
- **States:** validation errors inline; a network error keeps the form open with the draft kept in local storage.
- **Desktop parity:** the desktop inline "new automation" form (`ScheduledView.tsx:218-290`) supports exactly title, instructions, time, and daily/weekdays/weekends; edit (`ScheduledView.tsx:360-380`) supports title, instructions and time/frequency. The mobile superset above (one-time, monthly, custom cron, timezone) is still valid against the same routes.
- **Copy:** `automations.new_automation`, `.title_placeholder`, `.instructions_placeholder`, `.at`, `.repeat`, `.freq_daily|weekdays|weekends`, `.create_btn`, `.creating`, `.save`, `.saving`, `.cancel`.

### Screen: Automation detail
- **Entry points & navigation:** a row tap on the list, the `automation_run_started` toast's "View run" (opens the run session instead), or a deep link. Opening it counts as reading it (see "Mark seen").
- **Layout:**
  - Back; title; Enable switch.
  - Buttons: "Run now", "Edit", "Delete".
  - A schedule line: `Active, next <time> · <human schedule>` or `Paused` (`automations.active_next`, `automations.paused`).
  - **Instructions** (read-only text; `automations.instructions_label`).
  - **Allowed without asking** (`always_allowed[]`, `automations.allowed_without_asking`, `.allowed_desc`): each rule as "tool → target" with a Revoke action.
  - A **failed N runs in a row** banner (`failed_in_a_row {count, last_error}`, `p3.runs.failed_in_a_row`, `p3.runs.last_error`).
  - **Runs** list (`automations.runs_label`, `.runs_desc`): each run shows:
    - Start time, a status chip (ok / error / skipped / running).
    - A "new" pill when `started_at > seen_runs_at` at the time of opening (`automations.new_pill`).
    - A trigger label (schedule / manual / catchup).
    - File count (`artifacts.length`), duration, tokens (`total`, `at_least`), the "run said ok but failed" hint (`health === "failed" && status === "ok"`), and an error badge.
  - A row tap opens the run's session (see below).
- **Data loaded:** `GET /v1/automations/{id}` → `{task, runs[], failed_in_a_row}`. Each run (`TaskRun.to_dict`, `automation/models.py:236-254`):
  - `run_id`, `task_id`, `session_id` (`__run__<run_id>`), `started_at`, `finished_at`.
  - `status` (`running|ok|error|skipped`), `result_text`, `artifacts[]`, `error`.
  - `trigger` (`schedule|manual|catchup`).
  - Plus the health fields added by `usage_api.automation_runs`, all optional: `turns`, `total`, `at_least`, `active_ms`, `duration_ms`, `warn`, `checks`, `check_titles`, `health`, `first_turn_id`, `first_turn_seq`. Treat every one as optional; the desktop type marks them "Absent on older engines" (`api.ts:3199`).
- **Actions:**
  - **Mark seen**: `POST /v1/automations/{id}/seen` → `{ok}`. Call it only **after** the first `GET` of the detail has loaded (`ScheduledView.tsx:338-347`, OPE-309); calling it first makes every run look already seen, so the "new" pills disappear. Remember the pre-open `seen_runs_at` locally to draw pills. After it, refresh the list badge.
  - **Open a run**: navigate to the Session view with `session_id = r.session_id`, `workspace = task.workspace`, `agent = task.agent` (`ScheduledView.tsx:510-516`). It is a normal session: `GET /v1/sessions/{id}/messages` and `/ws/session/{id}?workspace=&agent=` (session sections own this). A "Steps" link for `first_turn_id` goes to the turn trace (P2, read-only; observability section).
  - **Revoke a standing rule**: `PATCH /v1/automations/{id}` `{revoke: rule.entry}` (`ScheduledView.tsx:483`; `manager.py:9877-9886`; the server also reseeds any live run engine). Refresh.
  - Enable, Edit and Delete as in the list.
  - **Run now**: see the next section.
- **States:** `{error:"not found"}` (note: `get_automation` returns `{error}` with HTTP 200, no `ok` key, `manager.py:9797`) → show "Automation no longer exists" and go back. A running run row shows a spinner; poll the detail every 5 s while any run is `running`.
- **Desktop parity:** `ScheduledView.tsx:292-563`, `ScheduledView.seen.test.tsx`, `ScheduledView.health.test.tsx`, e2e `automations-manage.spec.ts`.
- **Copy:** `automations.run_now` ("▶ Run now"), `.edit`, `.delete`, `.back_to_automations`, `.loading`, `.no_runs` ("No runs yet."), `.open_run`, `.open_go`, `.file_count`, `.revoke`, `.revoke_title`, `p3.runs.duration|tokens|tokens_none|error|run_said_ok|still_running|not_recorded|unknown_error`.

### Flow: Run now (prepare, connect, send, finalize)
The desktop does this in `App.tsx:2029-2036` (`runTaskNow`) and `App.tsx:1303-1310`. It is the one multi-step flow in this section:

1. `POST /v1/automations/{id}/run` (`app.py:2945` → `manager.prepare_manual_run`, `manager.py:9892`) → `{ok, run_id, session_id, workspace, agent, prompt}`. The server has already created a TaskRun with `status:"running"`, `trigger:"manual"` and created the workspace folder. **Nothing has executed yet.** The returned `prompt` is "⏰ Running automation '<title>' now. Carry out these instructions immediately… <instructions>". If `ok` is false (`not found`), stop.
2. Remember `{taskId, runId, sessionId}` as the **active run** (the desktop's `activeRunRef`), persisted in local storage so it survives the app being killed.
3. Open `/ws/session/{session_id}?workspace=<workspace>&agent=<agent>`. Wait for `ready`.
4. Send `{type:"user_message", text: prompt}` (the desktop sets `pendingPromptRef` and the composer sends it; the user can also follow up afterwards like any session).
5. On `turn_done` for that session, call `POST /v1/automations/{id}/runs/{run_id}/finalize` (`app.py:2950` → `manager.finalize_manual_run`, `manager.py:10052`) → `{ok, run}`. The server copies the last assistant text into `result_text`, lists new files from the workspace into `artifacts`, sets status `ok`, bumps `run_count` and `last_run`. Idempotent: it only changes a run still in `running`.
   - **Quirk to know:** finalize always writes `status:"ok"`, even when the turn errored. There is no failure path on this route, so the History for a manual run that failed will say "ok". The detail's `health` field (if present) is the better signal.
6. **Mobile resilience (the desktop never needs this):** if the app is backgrounded or killed between steps 2 and 5, the run stays "running" forever. On app start and on foreground, for any persisted active run: reconnect, call `GET /v1/sessions/{id}/messages`, and if the last turn is finished call finalize. If the user never returns, the run row stays "running". This is a cosmetic problem only; the session is intact. Use the same reconnect-and-resync rule as everywhere (FEATURE_MAP §2).
- Run now does **not** fire the `automation_run_started` event or toast (`manager.py:9660-9663`: "Manual runs never come through here"), which is why the phone can safely show nothing extra.
- **Copy:** `automations.run_now`.

### Screen: Run-started toast (in-app banner)
- **Entry points:** `/ws/events` while the app is in the foreground. It is a read-only app socket that emits only `automation_run_started` (FEATURE_MAP §2; `manager.py:9668-9680`).
- **Payload (`data`):** `task_id`, `task_title`, `session_id`, `workspace`, `agent`, `trigger`.
- **Behaviour:** a top banner for 5 s: "Automation started" (`toast.automation_started`) with the title (`toast.automation_fallback` = "Automation" when missing), a time, and a "View run" button (`toast.view_run`) that opens that session (`App.tsx:1745-1768`). Also refresh the Automations list and badge (the desktop calls `announceAutomationsChanged`).
- **Background:** the app socket dies when the app is suspended, so no toast arrives. Cover it by polling `GET /v1/automations` on foreground and by the background-fetch plan (FEATURE_MAP §5): a new `unseen_runs` or `last_run` since the last check raises a local notification ("Daily brief finished" / "Run failed", using `unseen_failed`). Because the scheduler fires the event at run **start**, a background-fetch local notification for completion is derived from the list, not from the socket.
- **Desktop parity:** e2e `automation-toast.spec.ts`.

### Screen: Coworkers list
- **Entry points & navigation:** Settings → Coworkers; also the coworker section of the agent picker (owned by the sessions section) links here ("Manage coworkers…", `setup.manage_coworkers`).
- **Layout:** grouped sections General / Engineering / Security (`PersonasTab.tsx:269-271`, `personas.group_*`, based on each row's `group`). Rows show:
  - Icon + name + tagline; a "Default" tag (`personas.default_tag`).
  - An Enabled switch.
  - A "Show in picker" (surfaced) control, and a chevron to the detail.
  - Unshipped rows (`ships === false`) are hidden behind a "Not in this release" disclosure, shown only when the server returned `internal: true` (`PersonasTab.tsx:285-287`). Mobile can skip this group entirely (P2).
  - Footer card "Install a coworker" (see the Install screen).
- **Data loaded:** `GET /v1/personas` (`app.py:338` → `manager.personas_index`, `manager.py:5521`) → `{personas:[...], internal}`; row fields from `personas/registry.py:323-346`: `id`, `name`, `icon`, `tagline`, `requires_folder`, `builtin`, `tools`, `enabled`, `surfaced`, `default`, `ships`, `group`, `version`, `models`, `installed_at`, plus `models_available` (the subset the server can run).
- **Actions:**
  - Enable or disable → `POST /v1/personas/{id}/enable` body `{enabled}` (`app.py:744`) → `{ok, personas}`. Or the same via `POST /v1/personas/{id}` `{enabled}`, which also returns `archived_sessions` (the count archived) and is the one the desktop uses (`app.py:687-704`, `api.ts:1651`). **Prefer the latter** so the confirm dialog's count can be reported afterwards. Disabling **archives all of the coworker's sessions** (`manager.py:1638-1660`). Re-enabling does not unarchive them. Enabling also surfaces it. So before a disable, show the confirm "disable_warning" with the live count from `GET /v1/sessions` filtered by `agent == id` and not archived (`PersonasTab.tsx:229-242`, e2e `persona-surfacing.spec.ts`).
  - Surfaced toggle → `POST /v1/personas/{id}` `{surfaced}`.
  - Make default → `POST /v1/personas/{id}` `{default:true}`. It is a radio: there is no "unset", you pick another.
  - Delete (non-built-in only) → `DELETE /v1/personas/{id}` → `{ok, personas}` or `{ok:false,error:"… is built-in and cannot be deleted"}` (`app.py:706`, `registry.py:373-390`). Live sessions of a deleted coworker fall back to the default persona.
- **States:** loading; empty is impossible (built-ins exist); error `{ok:false, error:"unknown persona: <id>"}` → toast and refresh. HTTP 200 for these errors, so check `ok`.
- **Desktop parity:** `PersonasTab.tsx`, e2e `persona-surfacing.spec.ts`, `persona-models.spec.ts`.
- **Copy:** `personas.default_tag`, `.default_for_new`, `.enable_coworker`, `.disable_coworker`, `.disable_warning`, `.disable`, `.keep_enabled`, `.group_general|engineering|security`, `.install_coworker`, `.open_title`, `.configure_title`.

### Screen: Coworker detail
- **Entry points & navigation:** a row in the list, or the coworker chip in a session header.
- **Layout:** `PersonaHero` (icon, name, tagline); then description (Markdown); Models; Tools / risk summary; Recommended connectors; Screenshots (media); "How it's been doing"; Default connections; Version history. Footer actions: Enable, Make default, Delete, and (excluded) Export.
- **Data loaded:**
  - `GET /v1/personas/{id}` (`app.py:718` → `manager.persona_detail`, `manager.py:1562`) → `{id, name, icon, tagline, description, media[], builtin, group, enabled, surfaced, default, tools[], models[], models_available[], default_permission_mode, requires_folder, recommends[{kind, ref, reason, tier, connected}], default_connections}`. Unknown id → HTTP 200 `{ok:false,error}`.
  - Media: `GET /v1/personas/{id}/media/{name}` (`app.py:726`) returns image bytes. It needs the `X-OpenWorker-Token` header, so use an authenticated download to a cache file and then show it (the desktop does the same with object URLs, `PersonaView.tsx` header comment; React Native `Image` can take `source={{uri, headers}}`). 404 for a bad name.
  - "How it's been doing": `GET /v1/personas/{id}/doing?days=30` (`app.py:966` → `manager.persona_doing`, `manager.py:7981`; `days` is clamped to 1..90; optional `to` = end epoch ms) → rows per version fingerprint; the shape is `usage_api.persona_doing` (`PersonaDoing`/`DoingRow` in `api.ts`; read them before building). Show as a compact table or cards (runs, tokens, failures per version). Failure to load is quiet (it throws on non-OK; `getPersonaDoing`, `api.ts:4976-4980`).
  - Version diff: `GET /v1/personas/{id}/versions/diff?from=<fp>&to=<fp>` (`app.py:970`) → `{files:[{…, diff}]}`, or HTTP **404** with `{error}` (`manager.py`/`app.py:972-973`; the only route in this section that uses a real 404 for a domain error). A tap on a version row opens a read-only diff view, monospace with horizontal scroll.
- **Actions:**
  - **Connection defaults**: toggle a connector → `POST /v1/personas/{id}/connections` body `{connector, enabled}` (`app.py:756` → `manager.set_persona_connection`, `manager.py:1617`) → `{ok, default_connections}`. Re-render from the response; no second GET. Empty `connector` → `{ok:false, error:"connector required"}`. Rows for a connector that is not connected on the server are shown disabled with "Connect it on the server" (OAuth is not available from the phone).
  - Enable, Default, Delete as in the list.
- **States:** a missing `media[]` hides the gallery; `models_available` is a subset of `models`: show unavailable ones dimmed with "Not available on this server" (e2e `persona-models.spec.ts`).
- **Desktop parity:** `PersonaView.tsx`, `PersonaHero.tsx`, `PersonaDoing.tsx` (tests `PersonaView.test.tsx`, `PersonaDoing.test.tsx`). On the desktop, "requires_folder" coworkers prompt a native folder picker (`chooseFolder`, `PersonaView.tsx:26`); mobile uses the recent workspaces list (sessions section).
- **Copy:** `persona.*` keys (`persona.exported_to`, `persona.export_failed` are not needed), `personas.*`.

### Screen: Install a coworker (sheet) and consent
- **Entry points & navigation:** "Install a coworker" card on the Coworkers list.
- **Layout:** a segmented picker of sources:
  - **GitHub / Git URL** (`personas.mode_github`): a text field `personas.placeholder_github` and an Install button.
  - **Zip file** (`personas.mode_zip`): a "Choose zip" button that opens the phone's Files picker (`expo-document-picker`, type `application/zip`).
  - **Gallery**: opens the Gallery screen.
  - "Local folder" (`mode_local`) is **not offered**: the folder would be on the server host (see §4).
  - A trust note under the form: `personas.install_trust_note`.
- **Actions:**
  - Git → `POST /v1/personas/install` `{git_url}`.
  - Zip → read the file as base64 (no `data:` prefix) and `POST /v1/personas/install` `{zip_b64, filename}`. Invalid base64 → `{ok:false, error:"Invalid archive encoding."}`. The 16 MiB WS frame limit does not apply to REST, but keep zips small (bundles are text + images); the HTTP body limit is whatever uvicorn allows (default unlimited), so the real cap is the phone's memory (base64 adds 33%). Warn above ~25 MB.
  - Response: `{ok:true, consent:[...], personas:[...]}` (`app.py:585-648`), or `{ok:false, error}` (clone errors, manifest errors, "provide a `dir`, `git_url`, `zip_b64`, or `gallery_slug`").
  - **Installed coworkers land disabled.** Show the consent review (`PersonasTab.tsx:375-445`, `data-testid="consent-review"`): for each entry of `consent`, a card with the name, a plain-language capability summary built from risk classes (`personas.risk_*`, joined with `personas.risk_join_and`), a "replaces version X, installed <date>, capabilities grew / same" note when upgrading (`personas.consent_replaces`, `.consent_installed_at`, `.consent_caps_grew|same`) and the shield warning (`personas.install_shield_warning`). The "Enable" button on the card calls `POST /v1/personas/{id}` `{enabled:true, surfaced:true}` (the comment at `app.py:586-587` says exactly this).
- **Git URL caveat:** the **server** runs `git clone` against that URL (`reg.install_from_git`); the phone only sends the string. Private repos need credentials on the server host.
- **States:** busy label `personas.installing`; error inline (`personas.install_failed`).
- **Desktop parity:** `PersonasTab.tsx:108-160,300-373`.

### Screen: Gallery (browse and install)
- **Entry points & navigation:** "Gallery" source in the install sheet, or a row on the Coworkers list. Shown only when the server says it can serve it (see "Availability").
- **Layout:** a card grid or list of gallery coworkers, each with a name, tagline and an "Installed" or "View and install" mark (`gallery.installed`, `gallery.view_install`); a detail page per card with the publisher pitch (Markdown), the capability summary, recommended connectors, and an Install button (`gallery.install`, `gallery.installing`, then `gallery.installed_waiting`: "installed, waiting for your approval under Personas").
- **Data loaded:**
  - `GET /v1/cloud/gallery` (`app.py:671`) → `{ok:true, personas:[GalleryPersona]}` or `{ok:false, error:"gallery requires cloud sign-in", personas:[]}` when the **server** is not signed in to OpenWorker Cloud (or the cloud is unreachable).
  - `GET /v1/cloud/gallery/{slug}` (`app.py:659`) → `{ok, card:{…, pitch_markdown}, capabilities:{tools, risk, connectors, mcp, messaging, recommended_mode, recommended_models}, recommends[]}` or `{ok:false, error}`.
- **Actions:** Install → `POST /v1/personas/install` `{gallery_slug}`. The server downloads the manifest markdown from the cloud, verifies its sha256 against `manifest_hash`, and installs it through the same consent path (`app.py:608-646`). Errors: "gallery requires cloud sign-in (or the cloud is unreachable)", "manifest hash mismatch". Then the same consent card as above.
- **Availability (important, and a limitation):** the gallery uses the **server's** cloud login (`cloud.gallery_list(manager.secrets, load_config())`, `app.py:676-677`), not anything the phone has. A standalone server is normally **not** signed in to the cloud, so `ok:false` is the expected state. The cloud sign-in (`POST /v1/cloud/login`, `app.py:2023`, belongs to another section) opens a browser on the **host**, so it cannot be completed from the phone. Mobile therefore:
  - Calls `GET /v1/cloud/gallery` once. If `ok:true`, shows the gallery.
  - If `ok:false`, hides the Gallery entry and shows, on the install sheet, a short line "The Gallery needs the server to be signed in to OpenWorker Cloud (do that on the server's desktop app)". It must not offer a sign-in button.
  - Phase: **P2**, and it only helps users whose server is cloud-signed-in. Git URL and zip install cover the same ground and work with no cloud.
- **Desktop parity:** `GalleryModal.tsx`, e2e `gallery.spec.ts`. The desktop's "Sign in" button (`gallery.sign_in`, `GalleryModal.tsx:102-110`) is dropped.

### Screen: Skills list
- **Entry points & navigation:** Settings → Skills. (The per-session on/off lives in the session view; section 02 owns `/v1/sessions/{id}/skills`.)
- **Layout:** subtitle `skills.subtitle` ("Off here means off everywhere."). Rows (`SkillRow`, `manager.list_skills` → `skill_store.rows`, `skills/store.py:136-174`):
  - Name, a one-line description (`skills.no_description` fallback), a scope chip (Global / Project), a source chip (`source`: "local", or what the frontmatter says), "N bundled files" (`skills.bundled_files` / `skills.file_count`; from `files`).
  - An enabled switch.
  - Swipe: Delete; Edit; Move; no "Show folder".
  - A header "Add skill" (`skills.add_skill`) that opens a three-way chooser (`skills.door_write`, `skills.door_import`, `skills.door_ai`; see below).
- **Data loaded:** `GET /v1/skills?workspace=<path>` (`app.py:767`) → `{skills:[{name, description, instructions, scope:"global"|"project", source, enabled, path, files}]}`. Without `workspace`, only global skills. With a workspace, project skills are merged in and a project skill **shadows** a global one with the same name (`store.py:169-171`). Mobile passes the workspace of the current session or the user-chosen "project" (from recent workspaces). `path` is a server path: do not show it.
- **Actions:**
  - Toggle → `PATCH /v1/skills/{name}` `{enabled}` (`manager.update_skill`, `manager.py:11033`). This is **global**, "off here means off everywhere".
  - Delete → `DELETE /v1/skills/{name}?workspace=<path>` (`app.py:779`). Needs the same `workspace` as the listing to delete a project copy. Confirm with `skills.confirm_delete`, then show `skills.delete_note`.
  - Move → `POST /v1/skills/{name}/move` `{scope:"global"|"project", workspace}` → `{ok, skill}`. Moving into a project is refused when the workspace is a per-conversation scratch folder (`manager.py:11000-11015`): "That folder is a temporary session space — skills saved there would be lost…". Moving out is allowed. P2.
  - Edit → the Skill editor.
- **States:** errors are `{ok:false, error}` (HTTP 200). The default `ValueError` messages come from the store (name rules, `_MAX_NAME = 64`, `skills/store.py:34-44`).
- **Desktop parity:** `SkillsTab.tsx`, e2e `skills-settings.spec.ts`. The desktop's `Show folder` (`skills.show_folder`) is dropped (see §4).

### Screen: Skill editor (create and edit)
- **Layout:** Name (create only; the folder name), Description, Instructions (a monospace multi-line editor, the `SKILL.md` body). A scope picker (Global or "This project <workspace>") on create only (`scope:"global"|"project"`, `workspace`). Save (`skills.save_skill`), Cancel.
- **Actions:**
  - Create → `POST /v1/skills` `{name, description, instructions, scope, workspace}` → `{ok, skill}` (`manager.py:11017`). Refused with the scratch-folder message for a temp workspace. Success notice `skills.confirmation`: "— the worker can now use it in every conversation."
  - Edit → `PATCH /v1/skills/{name}` `{description?, instructions?, workspace?}` → `{ok}` (name is immutable).
- **Door 3 ("Write with AI", `skills.door_ai`)** starts a normal chat session that asks the agent to author the skill (a UI convenience; no endpoint). Optional, P2.
- **States:** inline validation messages from the server; the `skills.error_generic` fallback.
- **Desktop parity:** `SkillsTab.tsx` editor, `skills.editor_new|edit`, `skills.name_label|placeholder`, `skills.desc_label|placeholder`, `skills.instructions_label|placeholder`.

### Screen: Upload a skill (stage, review, confirm)
- **Entry points & navigation:** "Add skill" → "Import" (`skills.door_import`).
- **Flow:**
  1. The phone's Files picker (`expo-document-picker`; accept `application/zip` and `text/markdown`). The server accepts a **`.zip`** (a folder skill) or a **bare `SKILL.md`** with YAML frontmatter (`skills/store.py:280-288`); a `.skill` file is a renamed zip and also unpacks.
  2. Read the bytes and base64-encode them. `POST /v1/skills/upload` `{data_b64, filename}` (`app.py:792`) → `{ok:true, name, description, instructions, files[], token}` (`SkillUploadPreview`, `SkillsTab.tsx:86`). **Nothing is installed.** Errors: "No archive supplied.", "Invalid archive encoding." The staged `token` is the handle.
  3. Show the review card (`skills.review_title`, `skills.review_sub`): name, description, the instructions text, and the list of bundled files.
  4. Install → `POST /v1/skills/upload/confirm` `{token, scope, workspace}` (`app.py:804`) → `{ok, skill}`. Default scope is global (`SkillsTab.tsx:158`); offer a Project scope with the same scratch-folder refusal. Cancel just drops the token (no server call).
- **States:** a stale or consumed token gives `{ok:false, error}`; re-stage. iOS Files can hand back a security-scoped URL, so copy to cache before reading.
- **Desktop parity:** `SkillsTab.tsx:157-163,287-300`, e2e `skills-upload.spec.ts`.
- **Cross-reference:** the **per-session** enable (`GET`/`POST /v1/sessions/{id}/skills`, `app.py:535,540`) and force-run (`user_message.skill`) are owned by section 02 (composer and session). Listed in the §3 table for completeness only. E2e `skills-session.spec.ts`, `skills-forcerun.spec.ts`.

### Screen: Memory
- **Entry points & navigation:** Settings → Memory. The inline "I'll remember that" transcript notice also links here.
- **Layout (top to bottom, `MemorySection.tsx`):**
  - Subtitle `memory.section_sub`.
  - A switch "Remember new things about me" (`memory.toggle_label`, help `memory.toggle_help`). After a toggle show `memory.on_msg` / `memory.off_msg`.
  - **What I've learned about you** (`memory.learned_title`): a list of items, each with:
    - A content line.
    - A scope chip: `global`, `workspace` or `session` (`memory/base.py:16-19`).
    - A created-at date.
    - Row actions: Edit (`memory.fix_tip`) and Delete (`memory.delete_tip`).
    - A "Forget everything…" button (`memory.forget_all`) with a destructive confirm (`memory.wipe_confirm`, then `memory.wiped_msg`). Empty state `memory.empty`.
  - **Your instructions** (`memory.rules_title`): a multi-line box (`memory.rules_placeholder`) and Save; after saving show `memory.rules_saved`.
  - A mobile-only "Add a memory" button (the desktop screen has none, but the API does).
- **Data loaded:** `GET /v1/memory` → `{memory:[{id (int), scope, content, summary, created_at}]}` (`app.py:1420` → `manager.list_memory`, `manager.py:11192`). `GET /v1/memory/settings` → `{enabled, user_rules}` (`app.py:1432`, `memory/settings.py:63`).
- **Actions:**
  - Add → `POST /v1/memory` `{content, scope}` (`app.py:1424`, `manager.add_memory`, `manager.py:11204`). `scope` ∈ `global | workspace | session`; the default is `workspace`, which resolves to the **server's default workspace**: the route does not forward a `workspace` body field (`app.py:1427-1429`), so a phone user cannot pick another project here. Recommend defaulting the mobile "Add" to `global`. `session` makes little sense without a session id, so do not offer it. Response is `{id, scope, content}` (no `ok` key) or `{ok:false, error:"content required"}`.
  - Edit → `PATCH /v1/memory/{id}` `{content}` → `{ok, id, content}`. It clears the stored one-line `summary`.
  - Delete → `DELETE /v1/memory/{id}` → `{ok, id}` or `{ok:false, error:"no memory with id N"}`.
  - Delete all → `DELETE /v1/memory` → `{ok, deleted}`.
  - Enabled toggle → `PUT /v1/memory/settings` `{enabled}`. Rules → `PUT /v1/memory/settings` `{user_rules}`. Either or both keys; an absent key is left unchanged (`app.py:1436-1441`). Returns the new `{enabled, user_rules}`.
  - `{id}` is an integer (`item_id: int`); a non-integer path gives an HTTP 422, not the `ok:false` shape.
- **States:** the settings and the list load separately; show each section's own spinner. Edits "apply to new conversations; ones you already have open keep what they knew" (`memory.learned_help`): reuse this copy.
- **Desktop parity:** `MemorySection.tsx` (326 lines); `announceMemoryChanged` refreshes it when a save lands elsewhere (`api.ts:2655` and `App.tsx:1256`). Mobile should refetch on screen focus instead.

### Component: memory_saved notice with Undo (inside the session transcript)
- **Trigger:** the session-socket event `memory_saved` (`manager.py:11093-11118`) with `data {id, scope, summary, content, previous}`. It is pushed only to the session's own sockets (`broadcast_session`) and is **lost if the phone was not connected** when it fired (no replay, FEATURE_MAP §2). The memory itself persists, so Memory screen refetch is the truth.
- **Rendering:** an inline row in the transcript (the desktop deliberately moved it from a corner toast to the transcript because the toast vanished too fast, `App.tsx:1241-1244`): "I'll remember that" (`memory.saved`) + the `summary` (fall back to `content`), or "I've updated what I remember" (`memory.updated`) when `previous` is non-empty, with an Undo button.
- **Undo (client logic, no dedicated route, `App.tsx:1770-1780`):** if `previous` is set → `PATCH /v1/memory/{id}` `{content: previous}`; otherwise `DELETE /v1/memory/{id}`. Then mark the row "undone". Idempotent enough: a second DELETE returns `{ok:false}` and is ignored.
- **Mobile note:** on a transcript rebuilt from `GET /v1/sessions/{id}/messages` the notice does not exist (it is a live event, not a stored message), so Undo is available only while the socket was connected. Fine.
- **Copy:** `memory.saved`, `memory.updated` (`en.json:291-293`), plus the button label from the same block.

## 3. Route disposition (EVERY route in scope, no omissions)

| Method | Path | Mobile use (screen → action) or "Not on mobile: <reason>" | Phase |
|---|---|---|---|
| GET | `/v1/automations` (`app.py:2921`) | Automations list; badge; background-fetch diff | P0 |
| POST | `/v1/automations` (`app.py:2925`) | Automation form and template quickstart → create | P1 |
| GET | `/v1/automations/{task_id}` (`app.py:2929`) | Automation detail → task, runs, failed-in-a-row banner | P0 |
| PATCH | `/v1/automations/{task_id}` (`app.py:2933`) | Enable/disable (P0 toggle), edit title/instructions/cron (P1), revoke standing rule (P1) | P0 / P1 |
| DELETE | `/v1/automations/{task_id}` (`app.py:2937`) | List swipe or detail → delete | P1 |
| POST | `/v1/automations/{task_id}/seen` (`app.py:2941`) | Detail open → clear unseen badge (after first load) | P0 |
| POST | `/v1/automations/{task_id}/run` (`app.py:2945`) | Run now step 1 (prepare) | P1 |
| POST | `/v1/automations/{task_id}/runs/{run_id}/finalize` (`app.py:2950`) | Run now step 5 (after `turn_done`, and on resume) | P1 |
| WS | `/ws/events` → `automation_run_started` | In-app run-started banner | P0 |
| GET | `/v1/personas` (`app.py:338`) | Coworkers list | P1 |
| POST | `/v1/personas/install` (`app.py:585`) | Install sheet: `git_url` and `zip_b64` (P1), `gallery_slug` (P2). `dir` variant: not on mobile (a server-host path, no phone folder) | P1 / P2 |
| POST | `/v1/personas/{persona_id}/export` (`app.py:651`) | Not on mobile: it writes a zip into a **server-side** folder (`dir` in the body) and returns no bytes, so the phone cannot receive it. See §4 | X |
| GET | `/v1/cloud/gallery/{slug}` (`app.py:659`) | Gallery detail (only when the server is cloud-signed-in) | P2 |
| GET | `/v1/cloud/gallery` (`app.py:671`) | Gallery browse (hidden when `ok:false`) | P2 |
| POST | `/v1/personas/{persona_id}` (`app.py:687`) | Enable/disable (+ archive count), surfaced, set default | P1 |
| DELETE | `/v1/personas/{persona_id}` (`app.py:706`) | Coworker detail → uninstall (non-built-in) | P1 |
| GET | `/v1/personas/{persona_id}` (`app.py:718`) | Coworker detail | P1 |
| GET | `/v1/personas/{persona_id}/media/{name}` (`app.py:726`) | Coworker detail → screenshots (authenticated image fetch) | P1 |
| POST | `/v1/personas/{persona_id}/enable` (`app.py:744`) | Same effect as `POST /v1/personas/{id}` `{enabled}` but returns no `archived_sessions`; use as a fallback only | P1 |
| POST | `/v1/personas/{persona_id}/connections` (`app.py:756`) | Coworker detail → per-coworker connection defaults | P1 |
| GET | `/v1/personas/{persona_id}/doing` (`app.py:966`) | Coworker detail → "How it's been doing" (read-only) | P2 |
| GET | `/v1/personas/{persona_id}/versions/diff` (`app.py:970`) | Coworker detail → version diff viewer (read-only; 404 means no such fingerprints) | P2 |
| GET | `/v1/skills` (`app.py:767`) | Skills list (global + project with `?workspace=`) | P1 |
| POST | `/v1/skills` (`app.py:771`) | Skill editor → create | P2 |
| PATCH | `/v1/skills/{name}` (`app.py:775`) | Enable toggle (P1); edit description/instructions (P2) | P1 / P2 |
| DELETE | `/v1/skills/{name}` (`app.py:779`) | Skills list → delete | P2 |
| POST | `/v1/skills/{name}/move` (`app.py:783`) | Skills list → move between Global and Project | P2 |
| POST | `/v1/skills/{name}/reveal` (`app.py:787`) | Not on mobile: it runs `open`/`xdg-open`/`startfile` **on the server host** (`manager.py:10873-10900`) and returns nothing for a phone to use | X |
| POST | `/v1/skills/upload` (`app.py:792`) | Upload a skill → stage and preview (base64 from Files picker) | P2 |
| POST | `/v1/skills/upload/confirm` (`app.py:804`) | Upload a skill → confirm install | P2 |
| GET | `/v1/sessions/{session_id}/skills` (`app.py:535`) | Owned by section 02 (per-session skills list for the rail and composer). Not built here | P1 (sec. 02) |
| POST | `/v1/sessions/{session_id}/skills` (`app.py:540`) | Owned by section 02 (per-session mute/force). Not built here | P1 (sec. 02) |
| GET | `/v1/memory` (`app.py:1420`) | Memory screen list | P1 |
| POST | `/v1/memory` (`app.py:1424`) | Memory screen → add a memory (new on mobile; default scope `global`) | P1 |
| GET | `/v1/memory/settings` (`app.py:1432`) | Memory screen → on/off and user rules | P1 |
| PUT | `/v1/memory/settings` (`app.py:1436`) | Memory screen → toggle, save rules | P1 |
| PATCH | `/v1/memory/{item_id}` (`app.py:1444`) | Memory screen → edit; also the Undo of an edit | P1 |
| DELETE | `/v1/memory/{item_id}` (`app.py:1448`) | Memory screen → delete; also the Undo of an add | P1 |
| DELETE | `/v1/memory` (`app.py:1452`) | Memory screen → "Forget everything…" | P1 |
| WS event | session socket `memory_saved` | In-transcript notice with Undo | P1 |

Phase rationale versus FEATURE_MAP §3.5 and §3.7: the map marks "Automations list (read-only)" and the run-started toast P0, and edit/create/run P1. The table above keeps that, and additionally puts the enable/disable toggle and mark-seen at P0 since they cost one request each. Skills create/edit/upload stay P2 as in §3.7. Memory is P1 as in §3.7.

## 4. Desktop-only / excluded items

| Item | Why it cannot work remotely as-is | Mobile alternative |
|---|---|---|
| Persona **export** (`POST /v1/personas/{id}/export`, `PersonaView.tsx:120-125`, Tauri `chooseFolder`) | The server writes the zip into `dir` on **its own disk** (`registry.py:457-470`) and responds with a path, not the file. No download route exists (also FEATURE_MAP §3.6). | None through the API. A user who needs the bundle takes it from the server host. Could be revisited if a raw-download route ever exists. |
| Persona install from **local folder** (`dir` body key; `chooseFolder` on `PersonasTab.tsx:122`) | The path is on the server host; a phone has no way to pick it and typing server paths is error-prone. | Zip upload (`zip_b64`) from the phone's Files, or a Git URL. |
| Skill **Show folder** (`POST /v1/skills/{name}/reveal`; `skills.show_folder`) | It launches a file manager on the server's screen. | None. The skill's content is fully editable in the Skill editor, which is the same information. |
| Cloud **sign-in** for the Gallery (`gallery.sign_in`, `POST /v1/cloud/login`) | Opens a browser on the host and a loopback callback there (FEATURE_MAP §3.9). | Gallery shows only when the server is already signed in; otherwise the install sheet explains and offers Git/zip. |
| Connector **connect** buttons inside the automation templates (`connectManaged`, `AutomationQuickstart.tsx:270-277`) and the persona's "recommended connectors" connect actions | OAuth runs on the host. | Show read-only connected state; send the user to set it up on the server first. |
| Native folder pickers for `requires_folder` coworkers (`PersonaView.tsx:26`) | Workspaces are server paths. | Recent workspaces / temporary workspace (FEATURE_MAP §3.11). |
| Automation **workspace / agent / model / notify target / max runs** as inputs | The REST create and update routes ignore them (`manager.py:9810-9887`). | Ask the agent in a chat to create the automation with its `create_scheduled_task` tool (`automation/tools.py:158`). |
| Joined-machine automations and personas (`machine_id`, `useMachineData`, "machine scope" in `PersonasTab`/`SkillsTab`) | Topology B only (FEATURE_MAP §1); this app targets a standalone server. | Ignore the fields. |
| "Not in this release" / internal-build coworker group | A developer affordance (`internal` flag). | Hidden. |
| Keep-awake while scheduled runs are due | The scheduler is server-side; nothing on the phone has to be awake. | None needed. |

## 5. Open questions / risks

1. **Edit is narrower than create (server limitation, cannot be fixed on the client).** `PATCH /v1/automations/{id}` only honours `enabled`, `title`, `instructions`, `cron`, `revoke` (`manager.py:9858-9887`). A one-time automation (`kind:"once"`) cannot have its `fire_at` changed, and sending `cron` converts it to a recurring one without clearing `fire_at` (it sets `kind="cron"` only). Mobile should hide "Edit schedule" for `schedule_raw.kind === "once"` and offer "Delete and recreate" instead. Timezone cannot be changed after creation either.
2. **Create ignores several fields** (`notify_on_completion`, `notify_target`, `max_runs`, `model`, `workspace`, `agent`). All new REST-created automations get a fresh scratch workspace, the `cowork` agent, and `notify_on_completion=true`. Because notify defaults on, a Slack/Telegram mirror may fire if the server has a messaging connector. That is the server's choice; surface it as a read-only note on the detail screen.
3. **`finalize` always sets `ok`** (`manager.py:10052-10078`), including after a failed first turn. Do not trust the status chip for manual runs; prefer `health` when present, or read the session.
4. **Manual-run orphaning.** If the phone dies between `POST …/run` and `turn_done`, the run stays "running" and no prompt was sent if it died before step 4 (the session would then be empty). Mitigations are in the Run now flow: persist the active run, and on resume send the `prompt` only if `GET /v1/sessions/{id}/messages` shows no user message yet. Confirm with a live test.
5. **Time and timezone.** `next_run` is epoch seconds computed on the server. With `timezone:"local"` the schedule follows the **server's** clock (`manager.py:9818`), which in Docker is usually UTC. A user entering "08:00" on a phone in another zone will get 08:00 UTC. The form must default to an explicit IANA zone (the phone's) or make the server-local default very visible. Needs a decision from the user: recommend defaulting to the phone's IANA zone.
6. **Automation badges depend on polling.** `/ws/events` emits only run **start**, nothing for finish or failure. A "run failed" notification can only come from diffing `GET /v1/automations` (foreground poll or best-effort OS background fetch, ~15 min). Set expectations in the UI.
7. **Persona disable archives sessions.** It is a one-request, wide-reaching action (`manager.py:1638-1660`); the confirm dialog must use the real count and the copy `personas.disable_warning`. Enabling does not restore them.
8. **`personas.index` is not the same as `GET /v1/agents`.** The agent picker (sessions section) reads `/v1/agents`; this section reads `/v1/personas`. Confirm how the two relate (same ids?) before wiring the "default coworker" into new-session creation.
9. **Gallery usefulness is uncertain.** It works only on a cloud-signed-in server. Validate with the real deployment before building (P2 stays conditional).
10. **Memory scope and `workspace`.** `POST /v1/memory` cannot target a specific project (the route drops `workspace`), so project-scoped memory can only be added by the agent. Skills `create`/`upload/confirm` and `delete` do accept `workspace`, so project skills need a workspace picker from recent workspaces; scratch workspaces are refused.
11. **Unauthenticated-looking errors.** Almost every route here returns HTTP 200 with `{ok:false,error}`; only `versions/diff` uses 404, bad `item_id` gives 422, and `get_automation` omits `ok`. Wrap each call in one tolerant helper: treat `ok === false`, `typeof error === "string"` (with no payload), and non-2xx as errors.
12. **Large skill/persona zips.** Base64 doubles memory usage on the phone briefly; stream-read from the cache file and cap at ~25 MB with a clear message. The server has no explicit size limit in these routes, so the limit is practical, not enforced.
13. **Verify before building:** the exact shapes of `DoingRow`/`PersonaDoing` (`api.ts` near line 4900), `GalleryPersona`, `PersonaConsent`, `SkillRow`, `SkillUploadPreview`, `MemoryEntry` and `MemorySettings` against `types` in `api.ts`; I read the server side and the call sites but not every field of every client interface.
