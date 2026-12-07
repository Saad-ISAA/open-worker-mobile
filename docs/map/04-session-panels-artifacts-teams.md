# 04 Session panels, artifacts, access, board and teams

> Scope: `/v1/sessions/{id}/artifacts*`, `/tasks*`, `/roots`, `/sites`, `/connections`, `/board*`, `/v1/board/*` (external board API), `/v1/teams/*`. Desktop: `RightRail.tsx`, `RailContext.tsx`, `PlanDock.tsx`, `TodoPanel.tsx`, `TraceIndex.tsx`, `AccessSection.tsx`, `SessionSites.tsx`, `RootRow.tsx`, `AddFolderForm.tsx`, `useRoots.ts`, `BoardPanel.tsx`, `TaskChip.tsx`, `TeamView.tsx`, `TeamRail.tsx`, `TeamChatView.tsx`, `TeamPhase3.tsx`, `teamRoster.ts`, `teamView.ts`.
> Status: draft; verify before implementing.
> All paths below are relative to `/Users/saadmujeeb/Documents/Work/Saad/openworker/openworker` unless noted. `app.py` = `coworker/server/app.py`, `manager.py` = `coworker/server/manager.py`, `gui` = `surfaces/gui/src`.
> Cross-references: `/turns`, `/steps`, `/issues`, `/recording`, feedback routes are owned by section 02 (this file only describes the UI that sits on them). `/subscriptions` (Slack channels inside the Access section) and `/v1/connectors` belong to the connectors section.

## 1. What this is (user terms)

The desktop has a **right rail** (`gui/components/RightRail.tsx:123`) next to every conversation. It is a stack of collapsed sections, each one a glance plus a drill-in. All sections start collapsed (`RightRail.tsx:166-176`). In order:

| Rail block | Shows | Source of data |
|---|---|---|
| Environment | machine, folder + git branch, sandbox chip (`RightRail.tsx:391-428`) | WS `ready` (`workspace`, `branch`, `sandbox`), `GET /sites` |
| Context | window fill %, system / tools / conversation split, per-model tokens, compaction note (`RailContext.tsx:32`) | WS `ready.context`, `assistant_message.context`, session usage |
| Progress | the agent's todo list (`RightRail.tsx:712`), plus the **plan dock** above the composer (`PlanDock.tsx:13`) | WS `tool_proposed` with `name=todo_write` only (`App.tsx:1108`) |
| Trace | one row per user message, with turn duration and issue dot (`TraceIndex.tsx`) | `GET /turns` (section 02) joined with the transcript |
| Subagents | running / waiting / done subagent runs (`RightRail.tsx:477-557`) | `GET /tasks`, refetched on WS `agent_task` |
| Board | work items grouped by state (`BoardPanel.tsx:12`), expand to full detail | `GET /board` |
| Team | roster, # chat entry, Team View entry, token usage (`TeamRail.tsx`) | `/v1/sessions` row `.team`, `GET /teams/{id}/summary` |
| Artifacts | agent deliverables, preview (`RightRail.tsx:576-615`) | `GET /artifacts`, `/artifacts/read` |
| Journal | case list with entry counts (`RightRail.tsx:621-640`) | `GET /v1/teams/journal` |
| Files | explorer over the session roots (`RightRail.tsx:642-683`) | `GET /roots`, `/artifacts/read` |
| Access | sources (connectors mute), folders, allowed sites, Slack channels (`AccessSection.tsx`) | `/connections`, `/roots`, `/sites`, `/subscriptions` |

On mobile the rail becomes a **Session Info sheet** opened from the session header (an "i" or the title). It has segmented sub-screens, not nine accordions. Proposed segments: **Overview** (environment + context + progress + subagents), **Files** (artifacts + roots explorer), **Access** (sources, folders, sites), **Board**, **Team** (only when the session has a team), **Trace** (a list that opens the Steps view owned by section 02).

Two facts shape the whole section and are easy to miss:

1. **The Artifacts list is not "all files the agent made".** `list_artifacts` scans only the session's *scratch* directory (`manager.py:4204-4235`, `_artifact_scan_root`), never the user's repo. Files in other roots are reached through **Files**, which feeds an absolute root path to the same `/artifacts/read` route.
2. **Todo/plan state has no REST endpoint.** The GUI only learns it from live `tool_proposed` frames (`App.tsx:1108`), and clears it on every session switch (`App.tsx:1641`, `1822`, ...). A phone that opens a session after the fact would see an empty Progress. See the workaround in section 2.3.

## 2. Mobile screens

### 2.1 Screen: Session Info sheet (shell)
- **Entry points & navigation:** header button in the session view; swipe-up handle on the composer's plan dock; deep links from transcript chips: `[Title](artifact:path)` opens the Artifact viewer (desktop event `OPEN_ARTIFACT_EVENT`, `RightRail.tsx:290-322`), `[..](board:N)` chips (`TaskChip.tsx:46`) open Board item N. A notification for a blocked item can open Board directly.
- **Layout (top to bottom):** drag handle, title + liveness dot, segmented control (Overview, Files, Access, Board, Team, Trace). Segments hidden by the same rules as desktop: Board only when `board.space != null` (`RightRail.tsx:547`), Team only when the session row has `team` with members (`RightRail.tsx:568`), Journal only inside Board/Team (`RightRail.tsx:621`), Trace only after the first user message and never for `agent === "chat"` (`App.tsx:1788`). Segment badges mirror the desktop header summaries (blocked + review count, subagents waiting, issues).
- **Data loaded:** the sheet owns one `refreshKey` that bumps on `turn_done`, `agent_task`, `workspace_changed` and on sheet open, exactly like desktop (`RightRail.tsx:138-140`, `App.tsx:1018`). Each segment fetches lazily.
- **Actions:** none itself.
- **States:** offline/reconnecting: show cached last payload with a "reconnecting" strip; every call here is plain REST, so it works while the session socket is down. Read-only when the server is unreachable.
- **Desktop parity:** `rail-default.spec.ts`, `rail-glance.spec.ts`. The desktop "stretch" (wide rail, `railStretch.tsx`) is irrelevant; the sheet is full height instead. The resize handle (`RightRail.tsx:363`) is desktop-only.
- **Copy:** `rail.*` (`locales/en.json:335`), `teamview.*` (`:2907`).

### 2.2 Screen: Overview, Environment block
- **Layout:** three rows: machine ("This machine" or a remote machine name), folder name + branch chip (`root.temporary_space` when the scratch is the primary), sandbox row.
- **Data loaded:** WS `ready` fields `workspace`, `temp_workspace`, `branch`, `worktree`, `sandbox` (FEATURE_MAP section 2); `GET /v1/sessions/{id}/sites` when WS is not connected yet (returns `{sandbox: {state: ...}}`, `app.py:1020`). `workspace_changed` updates the row (`App.tsx:1023`).
- **Actions:** tap sandbox row opens the Access segment's Sites group (desktop opens Settings, which is host-side and excluded here).
- **States:** `sandbox.state` is `sandboxed | not_sandboxed | off` (`coworker/sandbox/settings.py:343-383`). `GET /sites` with no live engine returns just `{"state":"off"}` (`manager.py:10422-10432`), so "off" can mean "engine not started yet". Do not show a warning from that response alone; prefer the `ready` frame.
- **Desktop parity:** `RightRail.tsx:391-428`; `rail-glance.spec.ts:7`.
- **Copy:** `rail.env_this_machine`, `rail.env_sandboxed`, `rail.env_not_sandboxed`, `root.temporary_space`.

### 2.3 Screen: Overview, Context, Progress, Plan dock
- **Context card.** Data: `ContextInfo {window|null, used, estimated, breakdown{system,tools,messages}, compaction?{messages,trimmed,created_at}}` (`gui/types.ts:106`) from `ready.context` and each `assistant_message.context`; model rows from per-assistant-message `usage {model,input,output,cache_read,cache_write}` summed client side. Layout: big "68k of 200k" line, free %, a three-segment bar scaled to the reported total (the parts are server *estimates*, so draw proportions, never exact numbers: `RailContext.tsx:5-8`), three rows (System prompt, Tools, Conversation), a Free row, per-model in/out rows, an amber note after compaction (`rail.ctx_compacted`). Collapsed header = percent + micro meter; when `window` is null show the token count only (`RailContext.tsx:17-30`). Warn colour at 80%.
- **Progress card.** Data: the latest `todo_write` call. Live: WS `tool_proposed` where `name==="todo_write"`, items from `arguments.todos ?? arguments.items`, normalised (bare strings become `{content, status:"pending"}`, `App.tsx:154`). Item shape `{content, status: pending|in_progress|done}` (`types.ts:78`). **Cold start (no server support):** scan `GET /v1/sessions/{id}/messages` backwards for the last assistant `tool_calls[]` entry whose function name is `todo_write` and rebuild the list from its arguments. This is a client-only reconstruction; the desktop does not do it, so verify against a real transcript before relying on it (risk 5.2).
- **Plan dock** (above the composer): collapsed pill "PLAN · current step · 2 of 4 · meter"; tap to expand the step list; when all done it reads "Last plan, done" with an X that dismisses until the *content* changes (`PlanDock.tsx:21-47`). `plan-dock.spec.ts`.
- **Idle copy:** `rail.empty_state`, `rail.working_task`, `rail.tool_calls`.
- **Leads:** a session whose persona is a team lead has no Progress card; the board is its progress surface (`RightRail.tsx:446`, `isLead`).
- **States:** never errors (pure client state). Stale after reopening a session is the main risk.
- **Desktop parity:** `RightRail.tsx:712-743`, `PlanDock.tsx`, `TodoPanel.tsx` (an older inline version, `todo.title`).
- **Copy:** `plandock.tag`, `plandock.tag_finished`, `plandock.all_done`, `plandock.count`, `plandock.clear` (`en.json:328`), `rail.ctx_*`.

### 2.4 Screen: Overview, Subagents list and Subagent transcript
- **Entry points & navigation:** Overview card "Subagents" (hidden until at least one exists, `RightRail.tsx:477`). Tap a row opens the transcript screen (a read-only conversation view).
- **Layout:** header summary "1 waiting · 2 running · 3 done" (amber only while one waits for approval: `summaryAttention`). Rows: generated glyph from `icon_seed`, label, status line (waiting / running / error / canceled / relative finish time), status dot. More than 10 tasks: live runs keep full rows, finished history collapses into a glyph grid (owner ruling noted in `RightRail.tsx:492-497`). Row tap target: the transcript.
- **Data loaded:** `GET /v1/sessions/{id}/tasks` → `{agents: [{id,label,task,mode,status,note?,created,finished?,usage?{model:{input,output,cache_read,cache_write,turns}},icon_seed?}]}` (`app.py:491`). With a live engine this is the in-memory registry (`reg.snapshot()`); otherwise rows come from `agent_task_store` sorted newest first with the `report` field stripped (`app.py:497-502`). Refetch on WS `agent_task` (`App.tsx:1018`).
- **Transcript:** `GET /v1/sessions/{id}/tasks/{task_id}/transcript` → `{task_id, messages: [...]}` or **404** `"no transcript for that subagent run"` (`app.py:504-512`). The handler comment says "for an audit or a future read-only viewer. Never streamed", and the GUI does **not** call it (no `transcript` helper in `gui/api.ts`). So this is a mobile-only surface; render the messages with the same transcript renderer as the main view (message shape expected to match `/messages`; verify).
- **Actions:** none (read-only). A waiting subagent's approval is answered through the Inbox/approval card (section 03), not here; show a "Needs approval" tag that links to the Inbox.
- **States:** empty = hide the card. 404 = "No transcript was kept for this run." (`mode: read_only` runs may still have one; verify). Task `status` values: `running | waiting | done | error | canceled`.
- **Desktop parity:** `RightRail.tsx:477-557`; `rail-glance.spec.ts:39` ("repo survey" row).
- **Copy:** `rail.agents_title`, `rail.agents_waiting/running/done`, `rail.agent_waiting/running/error/canceled`.

### 2.5 Screen: Trace list (index only)
- **Entry points & navigation:** Session Info > Trace. Tap a row: scroll the transcript to that message and open the Steps view for the turn (section 02 owns `/turns/{id}/steps`, `/steps/{id}`, `/issues`, `/recording`).
- **Layout:** one row per user message: ordinal `n`, first words, duration (or "Working…" on the live one, or "no trace" if the turn was never recorded, greyed), amber dot when the turn has issues. Header summary "N turns · M issues" (`rail.trace_turns`, `rail.trace_issues`).
- **Data loaded:** built client side by joining transcript items to `GET /v1/sessions/{id}/turns` rows by `first_message_id` (`obs3.ts:351-366`, `App.tsx:1788-1795`; fields `turn_id, first_message_id, duration_ms, status, warn`). Hidden for `agent === "chat"`.
- **Actions:** row tap only. `POST /issues/seen` is fired when the Issues tab is opened (section 02).
- **States:** none until the first message; recordings are optional so a row may have no `turnId`.
- **Desktop parity:** `TraceIndex.tsx`; `trace-index.spec.ts`. The wide two-pane panel becomes a push navigation.
- **Copy:** `rail.trace_title`, `rail.trace_row_title`, `rail.trace_no_trace`.

### 2.6 Screen: Artifacts list
- **Entry points & navigation:** Session Info > Files > Artifacts; a transcript chip `[Title](artifact:path)`; "Open" on a file-producing tool result.
- **Layout:** newest-first list; row = kind icon, name, "12 KB · 3m ago", chevron. Pull to refresh (desktop refresh button). Header count. Shows at most the first 16 on desktop (`RightRail.tsx:603`); on mobile show all 80 with sticky kind filters (Docs, Images, Data, Code).
- **Data loaded:** `GET /v1/sessions/{id}/artifacts` → `{artifacts:[{path (relative to scan root), abs_path, name, kind, size, modified_at}]}` (`app.py:1032`, `manager.py:4235-4310`).
  - `kind` is one of `markdown, html, image, pdf, sheet, office, csv, code, text` (`manager.py:11302-11320`).
  - Whitelisted suffixes only (md, markdown, html, htm, txt, json, csv, tsv, py, js, ts, tsx, css, png, jpg, jpeg, webp, gif, pdf, xlsx, xls, pptx, ppt, pptm, docx, doc, docm).
  - Dot files and dot directories skipped; `node_modules`, `target`, `dist`, `__pycache__` and OS data dirs pruned.
  - **Hard cap 80**, sorted by `modified_at` desc, with no pagination and no "more" flag.
- **Actions:** tap opens the viewer (2.7). Long-press: Share (2.7), Copy server path (`abs_path`, labelled as a server path since it means nothing on the phone). The desktop "Show folder" mini button calls `/artifacts/reveal` and is excluded (section 4).
- **States:** empty copy `rail.artifacts_empty` ("No previewable files yet."). Error on the list call: show the empty state plus a retry; desktop swallows the error (`RightRail.tsx:176`). A session with no scratch directory returns `[]` (`manager.py:4236-4237`), indistinguishable from "none yet".
- **Desktop parity:** `artifacts.spec.ts`, `RightRail.preview.test.tsx`.
- **Copy:** `rail.artifacts_title`, `rail.artifacts_empty`, `rail.open`, `rail.refresh`.

### 2.7 Screen: Artifact viewer (native viewers by kind)
- **Entry points & navigation:** from the Artifacts list, the Files explorer (folder entries, 2.8), or a transcript chip. Back = list; breadcrumb root is "Artifacts" or "Files" (`origin: "files"`, `RightRail.tsx:838`).
- **Layout:** top bar (back, file name, Reload, Share/More), body by `kind`, footer "Truncated" banner when needed.
- **Data loaded:** `GET /v1/sessions/{id}/artifacts/read?path=<path>` (`app.py:1036`, `manager.py:4351-4412`), always HTTP 200 with a body that has `ok`:
  - `ok:false, error` for missing path (`"This isn't in the conversation's folder anymore..."`), `"path escapes workspace"`, `"no workspace"`, `"binary file cannot be previewed"` (non-UTF-8 text), and `"file too large to preview — use Reveal to open it"` for image/pdf/sheet over `MAX_BINARY_PREVIEW = 25 MiB` (`manager.py:4237`). The "use Reveal" wording is wrong on a phone; replace with "Too large to preview on mobile".
  - `kind:"folder"` with `entries:[{name,dir,size}]` (first 500, dirs first).
  - `kind:"office"` with nothing else (pptx/docx and variants have no preview).
  - `kind: image|pdf|sheet` with `data_url` (`data:<mime>;base64,...`; `.xls` and `.xlsx` mimes, `.pdf`, `.png/.jpg/.jpeg/.webp/.gif`).
  - Everything else is text: `content` capped at **500,000 characters** with `truncated: bool`.
  - Path resolution tries roots in order: the session workspace, the scratch dir, then each granted extra root (`manager.py:4318-4349`). A path is relative to a root, or absolute and inside one.
- **Native renderers:**
  - `markdown`: native markdown view (headings, lists, tables, code blocks, links). Links to `artifact:` and `board:` stay in-app.
  - `html`: WebView with `javascript` allowed but all network blocked: reproduce the desktop CSP `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:` (`RightRail.tsx:794-800`), `originWhitelist=[]`, no file access, no navigation. Treat as untrusted agent output.
  - `image`: pinch-zoom viewer with double-tap; GIF plays as a still on iOS unless using a GIF-capable image view.
  - `pdf`: decode the data URL to a cache file, render with a native PDF view (`PDFKit` / `PdfRenderer`; or `react-native-pdf`). Desktop uses pdf.js into canvases (`RightRail.tsx:1068`).
  - `csv`/`tsv`: a virtualised table. The desktop picks tab as delimiter only when the first line has a tab and no comma (`RightRail.tsx:1023-1030`) and caps rendering at 500 rows with `rail.table_truncated` (`:993`). Keep the same cap, add "Open as full table" optionally.
  - `sheet` (xlsx/xls): parse the base64 workbook on device (SheetJS, as the desktop does `RightRail.tsx:1130`), sheet tabs along the top, same 500-row cap per sheet, `rail.sheet_empty` for empty sheets. Parse off the JS thread for files near the 25 MiB limit.
  - `code`/`text`/`json`: monospace, horizontal scroll, optional syntax highlight, search, line wrap toggle.
  - `office`: a card "This Word/PowerPoint file can't be previewed here" (`rail.office_no_preview`, type from extension `RightRail.tsx:980`). Desktop offers "Open in default app" via `/artifacts/reveal mode=open`; there is **no download route** for office files (nor for >25 MiB files) so mobile cannot offer a real alternative (section 4).
  - `folder`: a list; rows open the child (`${path}/${name}`, `RightRail.tsx:970`).
- **Actions:**
  - Reload: repeat the read call.
  - **Share / Save to Files:** for text kinds write `content` to a temp file with the original name and open the OS share sheet (`expo-sharing` / `expo-file-system`); for image/pdf/sheet decode the data URL to bytes first. Because the server only returns data URLs, the whole file must be in memory (up to 25 MiB base64 is about 33 MB of JSON). Warn on cellular.
  - Copy contents (desktop `artifact-copy-contents`), Copy path (server path), both are in the More menu.
  - Open in browser (desktop `artifact-open-browser` for html): replace by a full-screen WebView.
- **States:** loading spinner; `ok:false` banner with the server text; `truncated:true` banner ("showing first 500,000 characters"; no way to fetch the rest). A deleted/moved file is the commonest error.
- **Desktop parity:** `ArtifactViewer` in `RightRail.tsx:802-990`; `artifacts.spec.ts`, `files-explorer.spec.ts`.
- **Copy:** `rail.office_no_preview`, `rail.table_truncated`, `rail.empty_file`, `rail.pdf_error`, `rail.sheet_error`, `rail.sheet_parsing`, `rail.copy_contents`, `rail.copy_path`, `rail.folder_empty`, `rail.loading`.

### 2.8 Screen: Files explorer (roots)
- **Entry points & navigation:** Session Info > Files > "Files" group; also reached from Access > Folders.
- **Layout:** list of the session's roots: folder icon, label (or last path segment), subtitle "Read-only" / "Read and write" and "· Missing" when the folder no longer exists; tap to browse (`RightRail.tsx:644-683`). Browsing reuses the Artifact viewer's folder list with breadcrumb; a file opens the same viewer (kind from extension: desktop's `kindFromPath` fallback, `RightRail.tsx:50`).
- **Data loaded:** `GET /v1/sessions/{id}/roots` → `{roots:[{path,writable,label,primary,exists}]}` (`app.py:1004`, `manager.py:10320-10345`). Folder contents through `GET /artifacts/read?path=<absolute root path>`; the server resolves absolute paths because the join `root / path` yields the absolute path, then `relative_to(root)` must hold (`manager.py:4338-4347`). Entries capped at 500, no recursion, no sorting control.
- **Actions:** open folder, open file, share (via viewer). No create/rename/delete: the file explorer is read-only on desktop too.
- **States:** missing root (`exists:false`) shows a warning chip and the read returns "isn't in the conversation's folder anymore". Roots of the **primary scratch** are listed first with `primary:true`.
- **Desktop parity:** `files-explorer.spec.ts`, `RootRow.tsx`.
- **Copy:** `rail.crumb_files`, `rail.browse`, `rail.root_read_only`, `rail.root_read_write`, `root.missing`.

### 2.9 Screen: Access (sources, folders, sites)
- **Entry points & navigation:** Session Info > Access; also the composer's folder chip (section 03) and an approval card "Allow this site".
- **Layout:** three groups plus a header summary (`access.summary_*`, attention count `⚠ N` for recommended-but-unconnected connectors, `AccessSection.tsx:256-275`):
  1. **Sources** (connector mute): rows with connector badge, title, `detail` line, and a switch (`access.toggle_title`). Muted rows stay visible and off ("a §4.2 toggle must never make a row vanish", `manager.py:1677-1685`). Below: "Recommended" rows with Core tag and a disabled "Connect" (connect is host-side, section 4).
  2. **Folders:** root rows (`RootRow.tsx`): label, path (server path, mono, truncated middle), a Read/Write pill; swipe-left to revoke, tap the pill to flip access. Primary scratch row has no actions.
  3. **Sites** (shown only when `sandbox.state==="sandboxed"`, `SessionSites.tsx:33`): "Any site" note when `network !== "allowlist"`; else the Settings sites (read-only, `access.sites.settings_hint`) then this session's own sites with a "Session only" tag and a remove X, and an "Allow another site" field.
- **Data loaded:**
  - `GET /v1/sessions/{id}/connections[?persona=<id>]` → `{connected:[{connector,enabled,detail}], recommended:[{connector,reason,tier,connected:false}], attention:N}` (`app.py:558`, `manager.py:1677`). Pass `persona` for a brand-new session (no record yet) or the view resolves to the default persona (`app.py:560-562`). Get the persona id from `/v1/sessions` row `.agent` or the WS `ready.agent`.
  - `GET /roots` as in 2.8.
  - `GET /sites` → `{sandbox:{state,provider,network,sites[],session_sites[],folders[],logins[],started}}` (`app.py:1020`).
- **Actions:**
  - Mute/unmute a source: `POST /v1/sessions/{id}/connections {connector, enabled, persona?}` or `{connector, clear:true}` to inherit the persona default; returns `{ok, connections:<refreshed view>}`; an empty connector gives `{ok:false,error:"connector required"}` (`app.py:565-583`). Update the list from the returned view.
  - Add folder: `POST /roots {path, writable}` → `{ok, roots, notice}`; `notice` is a one-line "project already has memory and a board" pointer (`manager.py:10570-10580`) shown as a toast. Errors: `not a directory: <path>`, or an out-of-base-dir message from `ensure_under_base` (`manager.py:10497-10503`).
  - Flip access: `POST /roots` again with the same path and the other `writable` (the desktop re-adds, `useRoots.ts:48-56`).
  - Revoke: `DELETE /roots?path=<path>` → `{ok, roots}`; the primary scratch returns `{ok:false,error:"cannot remove the primary scratch directory"}`.
  - Allow site: `POST /sites {host}` → `{ok, sandbox}`; exact hostnames only, optional `:port` when not 443, no wildcards (`manager.py:10435-10446`); a sandbox rejection returns `{ok:false,error:"The sandbox could not take <entry>: ..."}`.
  - Remove site: `DELETE /sites?host=<entry>` → `{ok, sandbox}`; removing a Settings-level site errors (`manager.py:10480-10486`).
- **Add-folder UX on mobile (key decision).** The desktop form is a path text field plus a native folder picker (`AddFolderForm.tsx:40-45`, `chooseFolder` is Tauri, `/v1/workspaces/pick` opens a dialog on the **server**). The phone has no folder picker, so offer: (a) pick from `GET /v1/workspaces/recent` (section 02/01), (b) a text field for a server path, with the hint that paths are on the server, (c) nothing else. Paths are confined by `OPENWORKER_BASE_DIR` (`ensure_under_base`); an error here is expected for most arbitrary paths. Writable is OFF by default and the toggle needs a confirmation sheet.
- **States:** `/connections` and `/roots` are served from persisted state when no engine is live; `/sites` is not (returns `{state:"off"}` and site mutations fail with "This session has no allowed-sites list." when no engine, `manager.py:10438-10442`). Disable the Sites group until the session socket has sent `ready`. The first folder grant for a brand-new session creates its record (`manager.py:10523-10536`), so it is safe before the first message.
- **Desktop parity:** `AccessSection.tsx`, `SessionSites.tsx`, `RootRow.tsx`, `AddFolderForm.tsx`, `useRoots.ts`; `access-section.spec.ts`, `roots.spec.ts`. Slack channel subscriptions (`AccessSection.tsx:20-24`) are out of scope here (connectors section); the "Connect" and "Manage all" links go to host-side flows (section 4).
- **Copy:** `access.section_title`, `access.sources`, `access.folders`, `access.give_folder`, `access.allow_writes`, `access.allow_writes_help`, `access.add_btn`, `access.sites.*` (`access.sites.session_only`, `access.sites.allow`, `access.sites.placeholder`, `access.sites.any_site`), `access.recommended`, `access.no_connectors`.

### 2.10 Screen: Board (list and item detail)
- **Entry points & navigation:** Session Info > Board; a `[..](board:N)` chip in the transcript; a plan/work-items proposal card after approval. The list screen replaces the desktop rail list plus the "expand" overlay.
- **Layout (list):** groups in **needs-attention-first** order (`BoardPanel.tsx:11-18`): Blocked, Awaiting review, In progress, Queued (`open`), Done, Canceled. Done and Canceled are hidden behind "Show N finished" (owner ruling 2026-08-16, `BoardPanel.tsx:63-70`). Row: coloured state dot (`dotClass`), `#id title`, assignee, and for blocked rows the `blocker` line; a `waiting` badge when the item is waiting on an approval (`waiting:{prompt_id,tool,preview}`). Header summary "2 blocked · 1 in review" (`boardSummary`).
- **Layout (detail):** title, state chip, "Filed by <creator>", assignee (tap = open the worker session), description, acceptance criteria, evidence refs, links (`parent`, `blocks`, `verifies`), a merged **timeline** (created, assigned/claimed, moved, comment) with refs, attachments as images (`attachment://<stored>#<name>` refs, `BoardPanel.tsx:243`), the action bar and a note composer.
- **Data loaded:**
  - `GET /v1/sessions/{id}/board` → `{space, name, items:[{id,title,description,criteria,state,assignee,creator,refs,links,blocker?,waiting?,status?,status_ts?,created_ts?}]}` (`app.py:1049`, `manager.py:2928-2956`). When the workspace has no items the answer is `{space:null,name:"",items:[]}` and the rail hides itself. The board is keyed to the session's **workspace/binding**, not the session: two sessions in one folder share a board (`manager.py:2725-2739`).
  - `GET /board/item?id=N` → the item plus `timeline:[{seq,ts,actor,kind: created|assigned|claimed|moved|comment, to?,assignee?,body?,refs?}]` (`app.py:1053`, `manager.py:2761-2804`) or `{error}` (HTTP 200).
  - `GET /board/attachment?name=<stored>` → raw bytes with the stored mime type, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`; 404 `{error}` otherwise (`app.py:1057-1069`). On mobile fetch with the token header and render with a native image view; do not hand it to a WebView.
- **Actions** (the app acts as the `user` actor: `manager._user_actor`, `manager.py:2745`):
  - **Comment (pure note, never changes state):** `POST /board/comment {item, body}` → `{ok, seq}` or `{error}`; the assignee hears it through its feed (`manager.py:2806-2819`).
  - **Transition:** `POST /board/transition {item, to, comment?}` → the updated item or `{error}` (`manager.py:2958-2970`).
- **Work-item states and who may move what** (`coworker/teams/model.py:16-42`, `store.py:1261-1280`):

  | From | Legal targets (EDGES) |
  |---|---|
  | open | in_progress, canceled |
  | in_progress | blocked, review, canceled |
  | blocked | in_progress, canceled |
  | review | done, in_progress, canceled |
  | done | none |
  | canceled | open |

  Roles: `user` and `lead` may use any legal edge; `worker` may only move **its own assigned** item to `in_progress | blocked | review`; **workers can never set `done`**; `system` can't transition. The phone is always `user`, so every legal edge is allowed. Illegal edge = `BoardError("illegal transition a → b")` returned as `{error}` (HTTP 200).
- **Buttons derived from state (desktop `BoardPanel.tsx:257-300`):**
  - `review`: "Mark done" (`to:done`) and "Request changes…" (reveals a comment box; sends `to:in_progress` with the comment as the verdict; the comment is required, button disabled when empty).
  - `canceled`: "Reopen" (`to:open`).
  - `done`: no actions.
  - `open | in_progress | blocked`: "Remove" (`to:canceled`).
  - Gaps vs the legal table: `blocked → in_progress` (unblock) and `open → in_progress` are legal for a user but the desktop offers no button; mobile can offer "Unblock" on blocked rows as an optional extra (verify it behaves, since desktop never exposes it).
- **Needs-attention rule:** a row needs attention if `state in (blocked, review)` (rail header, `RightRail.tsx:550`), or `waiting` is set. The rail summary is "N need attention" else "N open" (`rail.sum_board_attention`, `rail.sum_board_open`).
- **Evidence and verdicts:** the verdict is the human's `review → done | in_progress` transition. Evidence shows as refs on `moved` and `comment` timeline rows and as coverage on the team summary item (`TaskCoverage`, `TaskFinding`: scans by scanner and area, exit codes, finding evidence links, `fixed_by`, `verified_by`; `teamView.ts:127-153`, built in `manager.py:2845-2885`). Evidence links point to a member session's step (`{session_id, call_id}`); on mobile they open Steps (section 02).
- **States:** `{error:"no board for this session"}` / `"this session has no board"` when the binding resolves to no space; show "No board for this session". `{error}` on a write: toast, keep the draft, refetch. Writes also kick the team tick (`kick_team_tick`) so agents hear them quickly.
- **Desktop parity:** `BoardPanel.tsx`, `TaskChip.tsx`, `board.spec.ts`, `BoardPanel.attachments.test.tsx`. Items are **created** by the lead's `items_proposed` approval or by agents, not by the user on the session routes: there is no create-item call in the session API (creating needs `POST /v1/board/items`, 2.14).
- **Copy:** `board.state_blocked`, `board.state_awaiting_review`, `board.state_in_progress`, `board.state_queued`, `board.state_done`, `board.state_canceled`, `board.no_active_work`, `board.finished_show`, `board.hide_finished`, `board.mark_done`, `board.request_changes_ellipsis`, `board.changes_placeholder`, `board.reopen`, `board.add_note_placeholder`, `board.tl_*` (`locales/en.json:1869`).

### 2.11 Screen: Team (roster and Team View)
- **Entry points & navigation:** the sessions list row of a **team lead** (`team.role==="lead"`, `team.team_id`) groups its workers underneath (`types.ts:149-159`); Session Info > Team on the lead; a worker row opens the worker session. Workers have `team.lead_session`, `team.actor`, `team.current_item`, `team.status`, `team.chat_enabled`, `team.chat_unread`. There is **no team list route**: the app discovers teams from `GET /v1/sessions` rows. The team id is `lead.team.team_id`.
- **Layout (Team rail card):** "Team" header with summary "N need you" or "N working", a # chat button (disabled with `teamview.chat_off` when `chat_enabled` is false, unread badge from `chat_unread`), a Team View button, roster rows grouped by role (name, role, current task, state "working / idle / needs attention", machine). Search workers, "N need attention" link, collapsible token usage by model (`TeamRail.tsx`).
- **Layout (Team View, three tabs `work | workers | stats`, `TeamView.tsx:762`):**
  - **Work:** pending requests first (items waiting on a human, `pending_requests[]`; tapping loads `GET /v1/inbox?session_id=&state=pending` and shows the approval card, resolved through the normal inbox resolve call, `TeamView.tsx:973-1000`), then tasks grouped `waiting, review, working, queued, done` (`GROUPS`, `teamView.ts:150`); task row with step progress `{done,total}`, elapsed, PR link; task detail with timeline, coverage and findings.
  - **Workers:** roster plus a worker detail that shows the worker's conversation (loads that worker session's `/messages` and `/inbox`, plus a live WS to it, `TeamView.tsx:1140-1230`); open full session.
  - **Stats:** totals (done/total, elapsed, tokens by kind), asks answered/waiting, median answer time, usage points, wakes by reason, team events (wake capped, watchdog nudged, same approval twice, reviewed before prereq...).
- **Data loaded:** `GET /v1/teams/{team_id}/summary` (`app.py:1088`, `manager.py:2821-2880`) → `TeamSummary {team_id,space,lead_session,items[],workers[],lead,pending_requests?,counts,totals,timing?,asks,median_answer_s?,usage_points,generated_at,wakes?,events?,wake_explained?}` (`teamView.ts:97-122`). HTTP **404** `{error:"team not found"}` or `"the lead's board binding has changed"` (the GUI treats !ok or a missing `items/workers/lead/totals/counts` as "Team summary unavailable", `api.ts:442-448`). Poll while the sheet is open; the server memoises it by an input mark (`manager.py:2896-2905`), so a 5 to 10 s poll while visible is cheap, and refetch on `turn_done` or `task_done`.
- **Actions:** open a worker session, open # chat, open a task; approve a pending request (section 03 card). No "create team" here; teams are created by the lead's `team_proposed` approval (section 03/`team_response`).
- **States:** no `team` field = no Team segment. Offline machine rows (`machine_offline`) are a topology-B concept (not used for a standalone server).
- **Desktop parity:** `TeamView.tsx`, `TeamRail.tsx`, `TeamPhase3.tsx`, `teamRoster.ts`, `teamView.ts`; `team-view.spec.ts`, `team-roster.spec.ts`, `team.spec.ts`, `team-polish.spec.ts`. On mobile the three tabs become a segmented control; the 75%-width resizable panel disappears.
- **Copy:** `teamview.*` (`en.json:2907`), `team.*` (`:1934`), `rail.team_title`, `rail.sum_team_waiting`, `rail.sum_team_working`.

### 2.12 Screen: Team chat (#team)
- **Entry points & navigation:** # button on the Team card or the lead's session header; unread badge from `team.chat_unread` (the server advances the cursor when the chat is fetched).
- **Layout:** a Slack-shaped thread: messages grouped by consecutive author (avatar initial, name, role, time), `@name` tokens highlighted when the name is a member handle (`TeamChatView.tsx:11-22`); composer at the bottom with Send. Empty copy `team.chat_empty`. A "chat is off" notice when disabled.
- **Data loaded:** `GET /v1/teams/{team_id}/chat` → `{enabled, team_id, members:[{name,persona,role}], messages:[{seq,ts,author,author_role: user|lead|worker,text,mentions[]}]}`, or `{enabled:false,messages:[],members:[]}` when the team or chat is off (`app.py:1093`, `manager.py:3014-3029`). **The server returns up to 200 messages and the GUI polls every 3 s** (`TeamChatView.tsx:48`); there is no WS push and no cursor on the route (the store supports `since_seq`, the route does not expose it). Poll every 3 s while the screen is focused, pause when backgrounded.
  - `GET` also **marks read** for the user (`mark_read=True` advances the `user` cursor to the last message). Polling while the screen is merely mounted would silently clear unread badges: only poll when the screen is visible.
- **Actions:** `POST /v1/teams/{team_id}/chat {text}` → the message object `{seq,ts,author:"user",author_role:"user",text,mentions}` or `{error}` (empty text, `"chat is not enabled for this team"`) (`app.py:1097`, `manager.py:3031-3044`). The composer also offers a member picker that inserts `@handle` (mobile improvement; desktop is free text).
- **@mention and wake rules:**
  - Mentions are parsed server side with `@([\w.-]+)` against member handles only; unknown handles are ignored (`coworker/teams/chat.py:113-127`).
  - **A user post wakes every member** and the server kicks the team tick immediately (`manager.py:3040-3043`; the comment at `TeamChatView.tsx:1-3` says the same). So `@mention` from the phone does not narrow who is woken; it only highlights. Make that explicit: "Posting wakes the whole team."
  - **An agent post wakes only the members it mentions** ("only mentioned members are woken (the user always sees it)", `manager.py:3133-3134`, `post_chat` also returns `mentioned`). An agent can record the message on an item via `record_on_item`.
  - The 60-per-hour wake cap (`TEAM_WAKE_CAP_PER_HOUR`, `manager.py:3050`) is server-silent; a flood of user posts may be capped.
- **States:** `enabled:false` shows `teamview.chat_off`; POST error toast with the draft kept; offline queues nothing (post is not idempotent; do not auto-retry).
- **Desktop parity:** `TeamChatView.tsx`; `team.spec.ts`.
- **Copy:** `team.chat_empty`, `team.chat_placeholder`, `team.chat_tagline`, `team.you`, `rail.team_chat`, `common.send`.

### 2.13 Screen: Journal (read-only case list)
- **Entry points & navigation:** Session Info > Board > Journal (only when `board.space` is set and the list is non-empty, `RightRail.tsx:621`).
- **Layout:** rows: file icon, case id, "12 entries". Desktop has no drill-in (rows are not buttons); the case/entry detail exists only in the board-token API.
- **Data loaded:** `GET /v1/teams/journal` → `{cases:[{case, entries, last_ts}]}` (`app.py:1101`, `manager.py:3046`; `coworker/teams/journal.py:265-283`). **Not scoped to the session or space**: the user actor sees every case on the server (`journal.py:285-290`), so a mobile list can show cases from unrelated projects. Acceptable (desktop does the same) but the screen should not claim they belong to this session.
- **Actions:** none. Optional P2 drill-in via the board-token routes (2.14, `GET /v1/board/journal`).
- **Desktop parity:** `RightRail.tsx:621-640`.
- **Copy:** `rail.journal_title`, `rail.journal_entries`.

### 2.14 The external board API `/v1/board/*` and the board token
- **What it is.** 22 routes (`app.py:1135-1403`) for external harnesses: the `ocw` CLI, the team-board MCP server, headless OpenWorker instances (`coworker/teams/cli.py:8-17`, `dialect.py` RemoteDialect). Identity comes from the **token**, not from the request: `Authorization: Bearer owb_...` resolves to an actor and role server side (`app.py:1111-1113`, `coworker/teams/tokens.py:1-60`). Missing or unknown token = HTTP **401** with the message "board token required (Authorization: Bearer …) — mint one with `python -m coworker.teams.cli board token` on the serving machine" (`app.py:1115-1123`). Errors map to 404 (not found), 403 (authority), 400 (bad request) (`app.py:1124-1131`).
- **It bypasses the server's access token entirely.** The auth middleware lets any path under `/v1/board/` through without `X-OpenWorker-Token` (`app.py:278-281`), because remote machines "can never hold the machine-local sidecar token". Consequence: the app's one access token is **not** valid for these routes, and the board token is **not** valid for any other route. Treat the board token as a separate credential with its own storage slot.
- **Who mints it.** Only an operator on the server host: `python -m coworker.teams.cli board token mint --actor <name> --role worker|lead|user [--label ...] [--db <state dir>] [--json]`, plus `list` and `revoke --prefix <owb_xxxx>` (`cli.py:124-138`). Plaintext (`owb_` + 32 bytes urlsafe) is shown **once**; only a sha256 digest is stored (`tokens.py:26-60`). There is **no REST route to mint one**, so the app cannot create a token itself and a user without shell access to the server cannot obtain one. This is a hard constraint under "server used as-is".
- **Decision: the mobile app does not use `/v1/board/*` for the MVP or P1.** The session-scoped routes (`/v1/sessions/{id}/board*`) already give the app everything a human needs: list, item detail with timeline, attachment bytes, comment, transition (all as the `user` actor). The external API adds only: workspace-independent space listing, create item, assign/claim/status/link/attach, policy, the actor feed (`pending`/`consume`), and journal read/append. Those are agent or operator verbs, not mobile-user verbs, and a `user`-role token would hand the phone more authority than the session routes (for example assigning and filing items without a plan gate). Keep the surface off by default.
- **Optional P2 (opt-in "Board access" setting):** a field in server settings for a pasted `owb_` token with role `user`, stored in the Keychain/Keystore next to the access token, unlocking: journal drill-in (`GET /v1/board/journal/cases`, `GET /v1/board/journal?case=...`), add a journal note (`POST /v1/board/journal`), create a work item from the phone (`POST /v1/board/items`), assign (`POST /v1/board/items/assign`), attach a photo to an item (`POST /v1/board/items/attach`, base64 `data_b64`, 15 MiB pre-decode bound, 10 MB cap by error text, `app.py:1280-1313`), and long comments paging (`GET /v1/board/comments`, `/comment`). Gate the UI on `GET /v1/board/whoami` returning `{actor, role}`. Never ship a worker or lead token in the app: the app would then speak as that agent.
- **Security note for the setup guide:** because these routes ignore the access token, a server exposed on the internet is reachable on `/v1/board/*` by anyone holding a leaked `owb_` token even without `COWORKER_API_TOKEN`; the reverse proxy should still restrict `/v1/board/` to trusted clients if no external harness needs it.

## 3. Route disposition (EVERY route in scope, no omissions)

Token column: `A` = `X-OpenWorker-Token` (the app's access token); `B` = `Authorization: Bearer owb_...` (board token, no access token). Paths with `{id}` are session ids. Line cites are `app.py`.

| Method | Path | Mobile use (screen → action) or "Not on mobile: <reason>" | Phase |
|---|---|---|---|
| GET | `/v1/sessions/{id}/artifacts` (A, :1032) | Artifacts list (2.6) → fetch on open and pull-to-refresh; `{artifacts[]}` capped at 80, scratch dir only | P0 |
| GET | `/v1/sessions/{id}/artifacts/read?path=` (A, :1036) | Artifact viewer (2.7) and Files explorer (2.8) → read by kind (text 500k cap, data_url for image/pdf/sheet up to 25 MiB, `folder` listing of 500, `office` no preview). Share sheet is built on top. | P0 (text, markdown, image, pdf); P1 (csv/sheet tables, html WebView, folders) |
| POST | `/v1/sessions/{id}/artifacts/reveal` (A, :1040) | Not on mobile: runs `open -R` / `explorer` / `xdg-open` on the **server host's** screen (`manager.py:4414-4460`) and returns `{ok}`; nothing arrives on the phone. Alternative: Share from the viewer. | X |
| GET | `/v1/sessions/{id}/tasks` (A, :491) | Overview > Subagents (2.4) → list, refetch on WS `agent_task` | P1 |
| GET | `/v1/sessions/{id}/tasks/{task_id}/transcript` (A, :504) | Subagent transcript (2.4) → read-only conversation; 404 when none kept. Mobile-only surface (the GUI never calls it) | P2 |
| GET | `/v1/sessions/{id}/roots` (A, :1004) | Files explorer (2.8) and Access > Folders (2.9) → list roots | P1 |
| POST | `/v1/sessions/{id}/roots` (A, :1008) | Access > Folders → add folder (server path from recents or typed) and flip read/write | P1 |
| DELETE | `/v1/sessions/{id}/roots?path=` (A, :1015) | Access > Folders → swipe to revoke; primary scratch refuses | P1 |
| GET | `/v1/sessions/{id}/sites` (A, :1020) | Environment row and Access > Sites (2.2, 2.9); `{state:"off"}` when no live engine | P1 |
| POST | `/v1/sessions/{id}/sites` (A, :1024) | Access > Sites → "Allow another site" `{host}` (exact host, session lifetime only) | P1 |
| DELETE | `/v1/sessions/{id}/sites?host=` (A, :1028) | Access > Sites → remove a session-only site | P1 |
| GET | `/v1/sessions/{id}/connections[?persona=]` (A, :558) | Access > Sources (2.9) → connected/recommended/attention | P1 |
| POST | `/v1/sessions/{id}/connections` (A, :565) | Access > Sources → switch per-session mute `{connector, enabled}` or `{connector, clear:true}` | P1 |
| GET | `/v1/sessions/{id}/board` (A, :1049) | Board list (2.10) and Session Info badges → grouped items | P1 |
| GET | `/v1/sessions/{id}/board/item?id=` (A, :1053) | Board item detail (2.10) → fields + timeline | P1 |
| GET | `/v1/sessions/{id}/board/attachment?name=` (A, :1057) | Board item detail → attachment image bytes (authenticated fetch, not WebView) | P1 |
| POST | `/v1/sessions/{id}/board/comment` (A, :1071) | Board item detail → add note `{item, body}` | P1 |
| POST | `/v1/sessions/{id}/board/transition` (A, :1078) | Board item detail → Mark done / Request changes / Reopen / Remove `{item,to,comment?}` | P1 |
| GET | `/v1/teams/{team_id}/summary` (A, :1088) | Team View (2.11) → work/workers/stats; 404 on stale binding | P2 |
| GET | `/v1/teams/{team_id}/chat` (A, :1093) | Team chat (2.12) → poll 3 s while visible; marks read | P2 |
| POST | `/v1/teams/{team_id}/chat` (A, :1097) | Team chat → post `{text}`; wakes every member | P2 |
| GET | `/v1/teams/journal` (A, :1101) | Journal list (2.13) → read-only case counts, server-wide | P2 |
| GET | `/v1/board/whoami` (B, :1135) | Optional "Board access" check (2.14) → `{actor, role}`; only when the user pastes a token | P2 |
| GET | `/v1/board/spaces` (B, :1141) | Not on mobile: the session routes already resolve the space; the list is cross-project | P2 (optional) |
| GET | `/v1/board/items?space=&state=&assignee=` (B, :1145) | Not on mobile (P1): `GET /v1/sessions/{id}/board` covers it; with a token could power a cross-project board | P2 (optional) |
| GET | `/v1/board/item?space=&id=` (B, :1158) | Not on mobile: replaced by `/sessions/{id}/board/item` (which adds the timeline) | P2 (optional) |
| GET | `/v1/board/comments?space=&id=&after_seq=&limit=` (B, :1165) | Optional: page long comment threads on an item | P2 (optional) |
| GET | `/v1/board/comment?space=&id=&seq=&offset=&max_chars=` (B, :1170) | Optional: fetch the full text of a long comment (12,000 chars per call) | P2 (optional) |
| POST | `/v1/board/items` (B, :1176) | Optional: file a work item from the phone `{space,title,criteria,description?,parent?,case?}`; no session-route equivalent | P2 (optional) |
| POST | `/v1/board/items/transition` (B, :1197) | Not on mobile: `/sessions/{id}/board/transition` is the same verb as `user` | P2 (optional) |
| POST | `/v1/board/items/comment` (B, :1215) | Not on mobile: `/sessions/{id}/board/comment` is the same; this one adds `needs_attention` and `refs` | P2 (optional) |
| POST | `/v1/board/items/assign` (B, :1231) | Optional: assign an item to a worker from the phone | P2 (optional) |
| POST | `/v1/board/items/status` (B, :1247) | Not on mobile: display-only status line for agents | X (agent verb) |
| POST | `/v1/board/items/claim` (B, :1253) | Not on mobile: a worker claims work; the phone is not a worker | X (agent verb) |
| POST | `/v1/board/link` (B, :1266) | Not on mobile: parent/blocks/verifies edges are planning verbs | P2 (optional) |
| POST | `/v1/board/items/attach` (B, :1280) | Optional: attach a camera photo to an item (`filename`, `caption`, `data_b64` under about 10 MB) | P2 (optional) |
| GET | `/v1/board/attachment?name=&space=` (B, :1316) | Not on mobile: the session route serves the same bytes with the access token | P2 (optional) |
| GET | `/v1/board/policy?space=` (B, :1331) | Not on mobile: claim policy is configuration | P2 (optional) |
| POST | `/v1/board/policy` (B, :1335) | Not on mobile: configuration for the lead/operator | X (admin) |
| GET | `/v1/board/pending?space=&limit=` (B, :1345) | Not on mobile: an actor's event feed for agents | X (agent verb) |
| POST | `/v1/board/consume` (B, :1358) | Not on mobile: advances an agent's feed cursor | X (agent verb) |
| GET | `/v1/board/journal/cases` (B, :1370) | Optional: journal drill-in for a `user` token (the access-token route `/v1/teams/journal` already lists cases) | P2 (optional) |
| GET | `/v1/board/journal?case=&item=&author=&kind=&entity=&include_raw=&limit=` (B, :1376) | Optional: read journal entries, the only way to see them | P2 (optional) |
| POST | `/v1/board/journal` (B, :1403) | Optional: add a journal note, kinds `finding evidence decision note raw` | P2 (optional) |

Count check: 22 access-token routes (3 artifacts + 2 tasks + 3 roots + 3 sites + 2 connections + 5 session-board + 4 teams) and 22 board-token routes (`/v1/board/*`, all listed). Phases for board (P1) and team chat/journal (P2) match FEATURE_MAP 3.8.

## 4. Desktop-only / excluded items

| Item | Why it cannot work on the phone | Mobile alternative |
|---|---|---|
| `POST /artifacts/reveal` mode `reveal` / `open` (RightRail "Show folder", "Reveal in Finder", "Open in default app") | Executes `open`/`explorer`/`xdg-open` on the **server host** (`manager.py:4414-4460`) | Share/Save to Files from the viewer; folder browsing through Files |
| Office files (docx, pptx, ppt, pptm, doc, docm) | `read_artifact` returns `kind:"office"` with no content, and there is **no download endpoint** | Show the "can't be previewed" card plus the server path; ask the agent in chat to convert to PDF or markdown (a prompt shortcut chip) |
| Files over 25 MiB (image, pdf, xlsx) | Server refuses with a message that mentions Reveal | "Too large to preview on mobile"; same prompt shortcut (ask the agent to export a smaller copy) |
| Text files over 500,000 characters | Server truncates, route has no range or offset | Show the truncated flag; ask the agent for a summary or split |
| Artifacts outside the scratch dir | The list is scratch-only by design (`manager.py:4204-4217`) | Files explorer through roots |
| Native folder picker `chooseFolder` (Tauri, `AddFolderForm.tsx:5`) and `POST /v1/workspaces/pick` | Opens a dialog on the server | Pick from recents or type a server path |
| Connector OAuth ("Connect", "Manage all", `onOpenIntegrations`) in the Access section | Browser opened on the host (FEATURE_MAP 3.9) | Mute/unmute only; connect is done on the host |
| "Open sandbox settings" from the Environment row and Sites group | Settings > Sandbox is host administration | Read-only sandbox status |
| Resizable team pane, rail stretch (`railStretch.tsx`, `TeamView` resize handle) | Desktop layout only | Full-screen sheet |
| Board-token minting (`python -m coworker.teams.cli board token`) | Shell on the server host only | Optional paste of a pre-minted `user` token (2.14) |
| Worker/lead board tokens and `claim`, `status`, `pending`, `consume`, `policy POST` | Agent identities and operator config | Not exposed |

## 5. Open questions / risks

1. **Artifact list cap and scope.** 80 newest scratch files, no pagination, no "more" signal. A long session can silently drop older deliverables from the list although `artifacts/read` still serves them by path. Transcript chips remain the reliable way to old files. Confirm with a real long session.
2. **Todo/plan has no REST source.** Cold start depends on reconstructing the last `todo_write` from `/messages`. Verify the persisted shape of assistant `tool_calls` for `todo_write`, and whether compaction or the "trim" path removes it. Otherwise show nothing until the next live call, exactly like the desktop.
3. **`GET /sites` lies when no engine is live** (`{state:"off"}`), and site mutations error without an engine. Gate on the WS `ready` frame; do not treat "off" as "no sandbox" before then.
4. **`/v1/board/*` is outside the access token.** Do not assume `X-OpenWorker-Token` works there (it does not) or that a board token works elsewhere. Needs a clear setup note and, if deployed behind a proxy, a path rule (2.14).
5. **Team discovery relies on `GET /v1/sessions` rows.** There is no team list route, so a team whose lead session is archived or filtered out of the list has no entry point. Also `team_summary` may 404 if the lead's workspace binding changed.
6. **Team chat polling marks messages read.** Polling in the background or on a hidden tab will clear unread badges the desktop owner expects; only poll while visible. A 3 s poll for every open chat is also the main battery cost of this section.
7. **User posts to team chat wake every member** regardless of `@mentions` (`manager.py:3040`), and there is a silent 60 wakes/hour server cap. Expose this in the composer helper text so a stray "thanks" from the phone does not burn tokens.
8. **Large `data_url` payloads over cellular.** A 25 MiB PDF is about 33 MB of JSON, held in memory twice (string and decoded bytes). Stream-decode to disk, cap in-app by connection type, and consider an explicit "Download" step before rendering.
9. **Server paths in the UI.** `abs_path`, root paths and the Add-folder field are server filesystem paths. Label them as such, never open them with phone file APIs, and expect `ensure_under_base` rejections in Docker setups (mount the allowed base as a volume).
10. **Evidence links and Steps** depend on section 02's `/steps` routes and on recordings being enabled; with recordings off, trace rows and coverage links degrade to "no trace".
11. **Unblock path.** `blocked → in_progress` and `open → in_progress` are legal for the user role but the desktop shows no button; test them before offering "Unblock" on mobile because agents may be mid-flight on the item.
12. **Subagent transcript shape is unverified.** `read_transcript` is read from `agent_task_store`; confirm it matches the `/messages` item shape (and size) before reusing the transcript renderer.
