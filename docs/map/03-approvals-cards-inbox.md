# 03 Approvals, cards, Inbox, attendance, standing approvals, inbox routing

> Scope: every interactive prompt ("card"), the cross-session Inbox, attendance (attended / inbox / auto), standing approvals and the approver strip, inbox routing and channel plumbing. Routes: `/v1/inbox*`, `/v1/sessions/{id}/unattended`, `/v1/sessions/{id}/reviewer-stats`, `/v1/subscriptions*`, `/v1/channels/*`, `/v1/unrouted`, `/v1/messaging/*`.
> Desktop components: `ApprovalCard.tsx`, `ApprovalEscalation.tsx`, `InboxItemCard.tsx`, `InboxView.tsx`, `InboxConfigure.tsx`, `PlanCard.tsx`, `TeamRequestCard.tsx`, `WorkItemsCard.tsx`, `ProposalParts.tsx`, `DirectoryRequestCard.tsx`, `ToolRequestCard.tsx`, `ConnectorRequestCard.tsx`, `ConnectorMessageCard.tsx`, `WorkerDecisionCard.tsx`, `UnaskedSummary.tsx`, `cardPayloads.ts`, `gateReconciliation.ts`.
> Status: draft; verify before implementing. Server paths are relative to `openworker/coworker/` (`server/app.py`, `server/manager.py`, `inbox.py`, ...); GUI paths relative to `openworker/surfaces/gui/src/`.
> Hard rules honoured: server used as-is, auth is the one shared token, no user accounts.

## 1. What this is (user terms)

The agent stops and asks a person in eight situations: approve a tool call, answer a question, approve a plan, approve a team roster, approve a split into work items, grant a folder, install a tool, connect/grant a connector. On the desktop each is a **card** in the session, above the composer. Three settings decide where the card shows:

| Attendance (`/unattended`) | Meaning | Where a prompt lands |
|---|---|---|
| `attended` (default) | A person is at the screen | Live card in the session (inline). Also parked server-side as an item, so it survives a dropped socket. |
| `inbox` | Nobody is watching right now | Item `visibility: "inbox"`; shows in the cross-session **Inbox**; mirrored to Slack/Telegram if routed. The agent suspends. |
| `auto` | Nobody will come | The engine answers by fixed rule (`unattended.py:3-17`): questions get a least-destructive default, folder requests are declined, plans are refused, an approval card only a person could clear is **refused**. Never a hang, never an item. |

Key mechanics (all verified in code):

1. **Everything is a durable item.** Every prompt is added to `InboxStore` (`inbox.py:148-200`) and the agent awaits it (`inbox.wait`). The WS card is only a view of the item. Resolution is idempotent and **first responder wins** (`inbox.py:410-450`): a second answer gets `ok:false`.
2. **Two vocabularies reach the same server function.** A WS frame (`{type:"approval",decision}`) calls `_resolve_pending` which resolves *the session's first pending item* (`app.py:3263-3270`, `3528-3530`). `POST /v1/inbox/{id}/resolve` resolves one item by id (`app.py:384-395`). Both end in `manager.approval_outcome` for approvals (`manager.py:8507-8558`).
3. **The Inbox list is not "all pending".** `GET /v1/inbox` with no `session_id` returns only `visibility == "inbox"` items (`app.py:346-365`, comment at 355). Inline items of an attended session are visible only via `?session_id=`. Prompts move inline to inbox only when the last viewer disconnects (§2.3).
4. **REST resolve has no kind-specific authorisation.** Slack/Telegram clicks are checked against approval owners for `approval | directory | plan` (`manager.py:7016-7060`, `8881-8905`). The REST route checks nothing but the token (`app.py:384-395`). So the phone, holding the token, can answer everything, including plans and folder grants.

### 1.1 Item kinds (what `GET /v1/inbox` returns)

Server enum `inbox.py:32-38`: `approval | question | notification | directory | plan | tool | connector`. Note team and work-item gates arrive as **`kind:"plan"`** with `data.gate = "team" | "items"` (`manager.py:1914-1925`, `1971-1976`). The mobile app must branch on `kind` then `data.gate`, exactly as `InboxItemCard.tsx:440-612` does. `notification` items have only a "Dismiss" (resolution `"seen"`, `InboxItemCard.tsx:603-608`); nothing in the code paths I read creates them except `add_notification` (`inbox.py:345-354`).

Item fields (`inbox.py:75-110`, `asdict` plus enrichment): `id, session_id, kind, title, body, state(pending|resolved), resolution, inbox(name, "default"), created_at, resolved_at, resolved_by, visibility(inline|inbox), tool_call_id, options[], allow_text, multi, header, questions[], data{}`. Enrichment added by the route: `session_title` (falls back to session id), `session_agent`, `session_workspace`, `session_exists` (`app.py:371-380`).

## 2. Mobile screens

### 2.1 Cross-cutting rules for every card

- **One renderer per kind**, fed by two sources: the live WS event `data` and the parked item `data`. The desktop shares `cardPayloads.ts` for this; port that file (it is plain TS) rather than rewriting it. The parked item carries *fewer* fields than the live event (see §2.4.1), so every card must degrade gracefully.
- **Answer path.** Inside an open session socket the app *may* send the WS frame, but **prefer `POST /v1/inbox/{id}/resolve` always**: it targets one item by id (the WS frame resolves "the first pending item", wrong when two are parked), works with no socket, works from a notification, and is the only path that works after the socket dropped. To get the id for a live card, call `GET /v1/inbox?session_id={sid}&state=pending` right after the card event (the item is created before the card is awaited; `app.py:2991-3027`, `3029-3062`). Match by `tool_call_id` when present (`gateReconciliation.ts:5-23`).
- **`ok:false` handling.** Show "Already answered on another device" (copy: reuse `approval.resolved_prefix`), refetch, remove the card. Never retry.
- **Stale-card cleanup.** On every foreground and every 4 s poll while a session is open, drop cards whose `tool_call_id` appears in a resolved item (`reconcileResolvedGates`) or in a later `tool_finished` (`gateReconciliation.ts:5-23`; App poll at `App.tsx:1484-1510`). Absence from the pending list is **not** proof of resolution (`gateReconciliation.ts:15-16`).
- **Layout.** A pending prompt that blocks the turn is a **bottom sheet docked above the composer** (the composer is disabled while it is open, matching `gateOpen` in `App.tsx:2689`), collapsed to a one-line header ("Run command? · Approve / Deny") that expands to full height. In the Inbox list the same card is an **inline row that expands on tap**; the primary buttons are always visible on the collapsed row for approvals and yes/no gates.
- **Preview blocks** (`PreviewBlock`, `ApprovalCard.tsx:178-205`): clamp at 5 lines / 420 chars, "Show all N lines" expands. On mobile use monospace, horizontal scroll, no wrap, max sheet height 60%; "Show all" opens a full-screen viewer with Copy. **Never truncate silently** (`splitLongArgs`, `ApprovalCard.tsx:226-260`: values over 96 chars or multi-line go in labelled expandable blocks with a size note via `argSizeNote`).
- **Copy.** Reuse `locales/en.json` keys named in each subsection.

### 2.2 Screen: Inbox tab

- **Entry points:** bottom tab "Inbox" with a numeric badge; notification tap (deep link `/inbox/{itemId}` or `/session/{sid}`); session row attention chip.
- **Layout (top to bottom):** title "Inbox" (`inbox.title`); a one-line routing status "Also delivered to #channel — replies there resolve items here" / "Delivered here only" (`inbox.also_delivered_to`, `inbox.replies_resolve`, `inbox.delivered_here_only`) with a "Configure" link (P2); filter chips **All / Approvals / Questions** (`inbox.kind_all|kind_approvals|kind_questions`, `InboxView.tsx:23-27`); persona chips shown only when more than one persona has pending items (`inbox.all_coworkers`, `InboxView.tsx:134-143`, `224-244`); then the list of cards. Empty states: `inbox.nothing_pending` / `inbox.nothing_pending_filter`.
  - Mobile additions (not on desktop): a third kind chip **Other** (directory, plan, tool, connector, team, items) so they are filterable; pull-to-refresh; a sticky "N pending" summary; swipe-left on an *approval* row = Deny, swipe-right = reveal Approve (never one-swipe approve: require tap on the revealed button, see §6).
- **Data loaded:** `GET /v1/inbox?state=pending` (`app.py:346`) every 4 s in the foreground (desktop interval, `InboxView.tsx:67-70`), plus `GET /v1/inbox/routing` (`app.py:469`) for the status line, `GET /v1/unrouted` for the Configure-tab warning count (`InboxView.tsx:57`), `GET /v1/personas` for chip labels. **No WS event signals inbox changes** (`/ws/events` carries only `automation_run_started`, see FEATURE_MAP §2), so the poll is mandatory.
- **Session chip on each card** (`InboxView.tsx:78-110`): persona icon + `session_title`; disabled with "Session unavailable" when `session_exists === false`; tap opens the session screen at `session_id` (workspace and agent come from `session_workspace` / `session_agent`). Server-side lazy cleanup already hides orphan items (`app.py:366-378`).
- **Actions:** card buttons call `POST /v1/inbox/{id}/resolve {"resolution": <string>}` (resolution strings per card below), then refetch the list. Response `{ok: bool}`.
- **States:** loading (skeleton rows); empty; error (toast "Couldn't reach server", keep last list greyed with "Offline" banner and disable buttons); read-only never (the token is all-powerful).
- **Badge count (read this):** the desktop has no badge definition beyond `items.length` of the Inbox list (`InboxView.tsx:152-158`). On mobile compute **`badge = inboxList.length + sum of attention for sessions whose pending items are inline`**. Reason: the cross-session list omits inline items, and a prompt raised *after* the last viewer left an attended session stays inline and never gets promoted (§2.3 gap). `GET /v1/sessions` returns `attention = len(inbox.pending(session_id))` for every session counting inline and inbox alike (`manager.py:10784`), so: badge = sum of `attention` over sessions (this already includes the cross-session list). Use `GET /v1/sessions` as the badge source and `GET /v1/inbox` as the content source; for a session with `attention > 0` whose items are absent from the cross-session list, fetch `GET /v1/inbox?session_id=&state=pending` to show them in a "Waiting in a session" group.
- **Desktop parity:** `InboxView.tsx` + `e2e/inbox.spec.ts`, `e2e/unattended.spec.ts`. The "Configure" tab becomes a Settings sub-screen on mobile (§2.12).
- **Copy:** `inbox.*` (en.json:948-1023).

### 2.3 How pending inline prompts reach the Inbox (and the gap)

`ws_session` `finally:` block runs when a socket closes (`app.py:3782-3790`): `unregister_session_client`, then `manager.promote_pending_prompts(session_id)` (`manager.py:8154-8162`). It does nothing if another viewer is still connected (`has_session_clients`, `manager.py:7570`). Otherwise `InboxStore.promote_to_inbox` flips every pending `inline` item of that session to `inbox` and `mirror_inbox_item` sends it to the bound Slack/Telegram channel (`inbox.py:475-494`, `manager.py:8833-8865`).

Consequences for a phone:
1. **Locking the phone or backgrounding the app drops the WS** (`ws_guard.py` drops stalled sockets, FEATURE_MAP §2), which **promotes every pending inline prompt to the Inbox and mirrors it to Slack/Telegram** if a channel is bound. This is desirable (it is how a notification-driven flow works at all) but the user should know: surface it in the routing status line.
2. **Gap:** promotion happens only at disconnect. A prompt raised *after* the last viewer left, in a session still `attended`, is created with `visibility: inline` (`app.py:2970-2980` `_visibility()` reads attendance, not viewer count) and is **never promoted, never mirrored, absent from `GET /v1/inbox`**. It shows only in `GET /v1/sessions[].attention` and `GET /v1/inbox?session_id=`. The "hand off to Inbox" button (attendance `inbox`) is therefore the reliable mobile pattern for "I'm leaving": prompt the user to set `inbox` when they background the app with a running turn (§2.8) and make the badge use `attention` as above.
3. On reopening a session the desktop calls `GET /v1/inbox/reconcile?session_id=` (`app.py:463-467`, `inbox.py:496-505`) which returns `{pending:[item...], recap:[resolved item...]}`. Use it on session open to show a "While you were away" recap (resolved items with `resolved_by` and `resolution`) above the pending cards. It also runs `reconcile_obsolete_prompts`, retiring items whose tool call already has a result (`manager.py:2067-2089`, resolution `"interrupted"`). **Note:** the desktop never calls `/reconcile` (not in `api.ts`; it uses `getInbox(sessionId)`), so treat its shape as untested: guard for missing keys.

### 2.4 Approval card (`kind: "approval"`) — live WS event `permission_required`

#### 2.4.1 Payload

**Live event** `permission_required` (engine `engine.py:2849-2929`), `data`:
`name, arguments, reason, escalation{kind,reason}|null, reviewer_unsure?, category, site_wall?, network_request?{reason,evidence,hosts[{host,blocked_seconds_ago}]}, provenance, standing_target|null, readonly_ok, mcp_destination?{transport,host}, search_provider?, fetch_provider?` (the last two via `approval_extras`, `agent.py:859-871`), plus `tool_call_id` (read by `cardPayloads.ts:27`; I did not find where the engine adds it for this event, so treat as optional and fall back to matching by tool name + pending item).

**Parked item** (`GET /v1/inbox`): `title "Run \`tool\`?"`, `body` = reason + `args_preview` one-liner (`manager.py:_approval_body`, `inbox.py:56-70`) and `data` from `approval_prompt_data` (`manager.py:8408-8452`): `tool, arguments, escalation, provenance, category?, mcp_destination?, reason? (non-boilerplate), worker_call?, worker_prompt_id?`, and for automation-run sessions `task_id, task_title, standing_target?`.
**The parked data does NOT carry** `site_wall, network_request, readonly_ok, search_provider, fetch_provider, reviewer_unsure` (the GUI reads `d.reviewer_unsure` from parked data, `InboxItemCard.tsx:76`, but the server never writes it; the reviewer's note lives in `escalation.reason`). Therefore: **a network-access or site-wall card opened from the Inbox loses its special buttons.** Mobile rule: when `data.tool === "request_network_access"` derive hosts from `data.arguments.hosts` and reason from `data.arguments.reason` (`tools/network.py:27-55`) and render the network card; resolve with `always_domain` / `always_site` / `deny` as below. `site_wall` cannot be reconstructed: offer Approve once / Deny only.

`escalation.kind` values (`ApprovalEscalation.tsx:3-6`, copy `approval.escalation_<kind>`): `human_required` (a floor: a person must decide), `reviewer_unsure` (+ reviewer's reason), `reviewer_unavailable`, `reviewer_asks` (decision-model reviewer, no reason). Set at `engine.py:2837-2842`. `human_required` comes from `Decision.human_only` floors: unscopable writes, secret/upload egress, deferred-execution files (git hooks, CI configs), user-settings changes, downloaded-file execution (`permissions.py:873, 910, 920, 935, 1000, 1069, 1080, 1398`; reason strings at `permissions.py:497-503`).

#### 2.4.2 Which buttons, and when (derived from `ApprovalCard.tsx` `Buttons`, lines 183-298 region; sent as `ApprovalDecision`, `types.ts:62-76`)

Let: `name` = tool, `isMcp = name startsWith "mcp__" && category != "connector"`, `connector = category == "connector"`, `externalFamily = isMcp || connector || name in {send_message, send_file}`, `offerStanding = session is an automation run && standing_target present`, `autoApprove = session mode is auto-approve`.

| Button (label key) | Sends | Shown when (desktop rule) | Server accepts it only if (`_grant_offered`, `manager.py:178-230`) |
|---|---|---|---|
| Approve once (`approval.allow_once`; save_skill: `approval.btn.add_to_skills`; file-write row: `approval.allow`) | `once` | Always, except on a network-request card | always |
| Deny (`approval.btn.deny`; save_skill: `approval.btn.not_now`) | `deny` | Always | always |
| For this request (`approval.btn.this_run`) | `this_run` | `!autoApprove && !offerStanding && externalFamily` | risk class EXTERNAL |
| Allow every time (`approval.btn.allow_every_time`) | `always_task` | `offerStanding` (see §4) | session must be an automation run and the call eligible, else **downgraded to once** (`manager.py:8530-8536`, `mint_task_rule` 8455-8505) |
| Always allow tool (`approval.btn.always_allow`) | `always_tool` | none of: `autoApprove, offerStanding, connector, isMcp, run_shell, save_skill, web_fetch, web_search` (`noSessionGrant`) | not EXEC/EXTERNAL; not egress-with-url; not connector category; not `save_skill` |
| Always trust (MCP) (`approval.btn.always_trust`) | `always_trust` | `!autoApprove && !offerStanding && isMcp` | category `mcp` only. **Durable**, survives sessions, revocable on the server's MCP page |
| Always allow domain (`approval.btn.always_domain` `{host}`) | `always_domain` | `!autoApprove && !offerStanding && web_fetch && grantHost(args.url)` | EGRESS risk and `args.url` non-empty |
| Always allow searches (`approval.btn.always_search`) | `always_tool` | `!autoApprove && !offerStanding && web_search` | allowed (fixed-destination egress keeps tool-wide) |
| Always allow site (`approval.btn.always_site` `{host}`) | `always_site` | `!offerStanding && site_wall` (also in auto-approve: it writes the machine's sandbox list) | EGRESS risk |
| Always allow this command (`approval.btn.always_command`) | `always_command` | `!autoApprove && name == run_shell` | EXEC risk |
| Allow read-only commands this session (`approval.btn.readonly_session`) | `readonly_session` | `run_shell && readonly_ok && !resolved` | **not validated server-side** (not in the checked tuple, `manager.py:8549-8558`); the engine applies it unconditionally (`engine.py:3006-3007`). Only offer it when the live event says `readonly_ok` |
| Network card: Allow for this session (`approval.btn.network_session`, primary) | `always_domain` | `network_request` present (replaces every other button) | `name == request_network_access` -> accepts only `always_domain`/`always_site` |
| Network card: Always allow {host} (`approval.btn.always_site`, or `approval.btn.network_always_many` when several) | `always_site` | same | same. Writes the machine's allowed-sites list |
| Network card: Deny | `deny` | same | always |

Notes:
- "Once" on a network card is deliberately absent: a site for commands is "this session, always, or no" (`ApprovalCard.tsx:~150-168`). Any approval of a network request opens the hosts for the session (`engine.py:2982-2987`); only `always_site` persists.
- The shell tool never gets a tool-wide grant; `always_command` pins this exact command string for the session (`engine.py:2988-2990`).
- `autoApprove` hides every in-flow session grant because they would not skip the reviewer (`ApprovalCard.tsx` comment on `Buttons`).
- MCP and connector tools never get `always_tool`; their sanctioned lever is `this_run` (connector/MCP/send_*) and `always_trust` (MCP).
- **Mobile default:** show *Approve once* and *Deny* as the two big buttons; put every other option behind a "More options" disclosure (a second sheet row), labelled exactly as above, with the `title` text (`*_title` keys) as helper copy. This keeps accidental broad grants off a touch screen.

#### 2.4.3 Wire formats

| Action | WS frame (inside `/ws/session/{id}`) | REST equivalent |
|---|---|---|
| Approve once | `{"type":"approval","decision":"once"}` | `POST /v1/inbox/{id}/resolve {"resolution":"once"}` (also accepted: `"allow"`, which maps to once, `manager.py:8538-8544`) |
| Deny | `{"type":"approval","decision":"deny"}` | `{"resolution":"deny"}` |
| Any grant | `{"type":"approval","decision":"always_tool"}` etc. | `{"resolution":"always_tool"}` etc. |

Server downgrade rules, `approval_outcome` (`manager.py:8507-8558`):
1. `"superseded"` -> only for `decide_worker_call` when the original worker prompt is already resolved, else DENY.
2. `"always_task"` -> `mint_task_rule`; failure audited (`grant_refused`) and the call is approved **once**.
3. Parse as `ApprovalOutcome` enum (`engine.py:85-104`): `once, always_tool, always_command, always_domain, always_site, readonly_session, always_trust, this_run, deny, superseded`. Unknown: `"allow"` -> once; `"always"` -> `always_tool` (then validated); **anything else -> DENY** (so `"seen"`, `"interrupted"`, `"session deleted"`, typos all deny).
4. A broad outcome in `{always_tool, always_command, always_domain, always_site, always_trust, this_run}` that `_grant_offered` rejects is **downgraded to `once`**, audited as `grant_refused` (`manager.py:8736-8750`). The call still runs. So a buggy client cannot escalate, but it can *approve* when it meant to be narrower: the app must only send grants the card offered.
5. `readonly_session` is not in the validated set (see table).

`allow_anyway` (reviewer-denied card): after a `tool_finished` with `allow_anyway: true` and `status: "denied"`, `status` "blocked by the safety reviewer", `reviewer_reason?`, `reviewer_paused?` (`engine.py:2778-2790`), the desktop shows an "Allow anyway" action that sends `{"type":"allow_anyway","name":<tool>,"arguments":{...}}` (`app.py:3580-3592`; registers a one-shot approval on the engine via `engine.approve_action_once`), then sends its canned retry text as a normal `user_message`. **WS-only; there is no REST equivalent and no inbox item** (the reviewer denied before any card existed). Mobile: show it on the denied tool row in the session transcript (P1), requires a live socket and an open session; confirm dialog "This overrides the safety reviewer for this exact action".

#### 2.4.4 Per-tool previews (mobile layout)

Header: humanized title (`humanizeApprovalTitle`, `humanize.ts`, rendered by `TitleText` with the object bolded) and a scope chip (`scopeNote`, `ApprovalCard.tsx:93-150`; keys `approval.scope.*`): "Stays on this computer" (it is the *server*, say "Stays on the server" on mobile: change the copy, key `approval.scope.stays_mac`), "Leaves this computer -> {dest}" (external, warm border), overwrite suffix for `write_file` with `overwrite`.

| Tool | Preview in the sheet |
|---|---|
| `run_shell` | Monospace command block from `arguments.command` (`PreviewBlock`). Highest-risk, never abbreviate the command in the collapsed row beyond 2 lines. |
| `write_file`, `replace_in_file`, `apply_patch`, `apply_unified_diff` | Desktop shows a compact row with a "Preview" peek of `arguments.content` only (`ApprovalCard.tsx:~330-352`). Mobile: a card with the path, `PreviewBlock` of `content`; for `replace_in_file` render a two-column/stacked old(red) / new(green) diff from `arguments.old` / `arguments.new`; for `apply_*` render `arguments.patch` / `arguments.diff` with the line colouring of `UnaskedSummary.diffLines` (`UnaskedSummary.tsx:77-105`): `+` add, `-` del, `@@ / +++ / --- / ***` meta. Cap 200 lines then "N more lines". |
| `send_message`, `send_file` | Destination from `arguments.target` (`slack:...`), message quote (`MessagePreview`: short = inline quote, long = clamped block), file chip with basename (+ "as PNG screenshot" when `as_screenshot`). |
| `save_skill` | `SaveSkillPreview` (`ApprovalCard.tsx:48-72`): description, full instructions (clamped, expandable), bundled-file chips, footer `approval.save_skill_footer`. Buttons "Add to skills" / "Not now". No session grant. |
| `web_fetch` | Full URL in a `PreviewBlock`; `fetch_provider` note when present (`approval.fetch_note_current`). |
| `web_search` | Query in a `PreviewBlock`; provider note `approval.search_note_current` / `approval.search_note`. |
| `mcp__*` | Whole `arguments` as pretty JSON in a `PreviewBlock` (`ApprovalCard.tsx:~488-492`); scope chip uses `mcp_destination` (`approval.scope.leaves_mac` / `mcp_local` / `mcp_unknown`). |
| `create_scheduled_task` | Consent lines for `arguments.permissions[]` `{tool,target,access}`: "write" lines are standing grants minted on approval (`approval.grant.always_after_approve`), reads are disclosure (`approval.grant.read_only`). |
| `request_network_access` | Network card: agent's reason, then each host with "blocked just now / N min ago / not seen" from `blocked_seconds_ago` when `evidence`. |
| `decide_worker_call` | Own card, see §2.9. |
| anything else | `shortArgs` one-liner of values <= 96 chars, plus a labelled block per long/multi-line value (`LongArgBlocks`). |

Below the preview, in order: `provenance` strip with a warning icon (`approval-provenance`, e.g. "the agent wrote this file a moment ago", OPE-114), the escalation line (`ApprovalEscalation`), the reason line (hidden when it is the boilerplate `"requires approval"` or equals the escalation reason).

#### 2.4.5 Desktop parity

`ApprovalCard.tsx`, `ApprovalCard.test.tsx`, `ApprovalEscalation.tsx`, `e2e/approval-card.spec.ts`, `e2e/standing-approvals.spec.ts`, `e2e/worker-approval.spec.ts`. The Inbox list deliberately renders a **lean** approval (`InboxItemCard.tsx:460-495, 530-565`): only *Approve once* (resolution `"allow"`), optional *Allow every time* (`always_task`, only when `data.task_id && data.standing_target`), and *Deny*. Standing/session grants are "not offered out of context" (comment `InboxItemCard.tsx:56-62`). **Mobile follows the same split**: the Inbox list row and notification are lean; opening the card in its session (or a full-screen detail from the Inbox) rebuilds the full card via `approvalItemFromParked` (`InboxItemCard.tsx:63-80`) and offers the §2.4.2 matrix (minus fields the parked data lacks).

### 2.5 Question card (`kind: "question"`, live event `question_requested`)

- **Payload:** live `data` `{question, options[], allow_text, multi, header, questions[]}` (`app.py:3040-3060`); parked item uses `title` (= first question), `options`, `allow_text`, `multi`, `header`, `questions`. Defaults: `allow_text` true unless explicitly false; `questions` max 4 (`tools/ask.py` `MAX_GROUPED_QUESTIONS`; `normalize_questions` at line 214).
- **Option:** a plain string, or `{label, description, recommended, preview}` (`ask.py:43-58`). `label` is both the button text and the answer returned to the agent.
- **Layout (mobile):**
  - Plain strings: wrapped pills.
  - Any `description` or `preview`: stacked full-width rows (title, description under it); `recommended` adds a green "Recommended" tag (`inbox.recommended`). Put the recommended option first as the server instructs.
  - Any `preview`: desktop is two-pane (options left, monospace preview right, `InboxItemCard.tsx:155-175`). Mobile: tapping a row **selects and shows its preview in a collapsible monospace pane directly under the row**; single-select still answers on a second explicit "Choose" tap when a preview exists (otherwise the preview could never be read), whereas option-only questions answer on first tap as on desktop (`pick`, line 133-138).
  - `multi`: checkmark toggles, a "Send (n)" button (`inbox.send_count`) answering `selected.join(", ")` (line 190-195). Note the join is `", "`, so labels containing commas are ambiguous: the server just receives text.
  - Free text: shown when `allow_text` or there are no options; input + Send (`inbox.or_type_answer` / `inbox.your_answer`).
  - **Skip** is always present (`inbox.skip`, grouped: `inbox.skip_question` plus `inbox.skip_all`) and sends the sentinel `__ocw_skip__` (`InboxItemCard.tsx:93-96`, server `tools/ask.py:30`). It is an escape, not a rejection: quiet button, not red.
  - **Grouped stepper** (>= 1 entries in `questions`): chip row "Header · 1 of 3 · Next header ›" with a back chevron (`inbox.step_of`, `inbox.question_n`, `inbox.previous_question`); each answer advances; the last answer resolves the item. State is client-local until the last step; nothing is sent per step. Make the stepper state survive backgrounding (persist per item id).
- **Resolution strings:**
  - Single: the answer text (or the option label, or multi `"A, B"`, or `"__ocw_skip__"`). WS `{"type":"question_response","answer":"..."}` / REST `{"resolution":"..."}`.
  - Grouped: a **JSON object string** `{"<header or question>": "<answer>", ...}`, key = `header` if non-empty else `question` (`ask.py:269-274`, client `keyFor`). Skipped steps carry `"__ocw_skip__"`; "skip all" fills every unanswered key with the sentinel but keeps answers already given (`InboxItemCard.tsx:286-298`). The server turns the sentinel into `null` + a `note` telling the agent not to re-ask (`ask.py:277-321`).
  - Do not use the bare sentinel on a grouped item unless you mean to skip all (`answer_result` handles it, `ask.py:288-294`).
  - A grouped question answered with plain text (as from Slack) is attributed to the first question.
- **Slack/Telegram mirror** shows buttons only for single non-grouped questions with options, plus "Skip" (`interactions.py:buttons_for`); grouped and free-text questions say "(Open the app to respond.)" (`manager.py:_reply_hint`). The mobile app is the place those get answered.
- **Typed message = answer.** On the desktop, a message typed in the composer while a question is open answers it (`App.tsx:1542-1546`). Mobile: same, when exactly one question is pending; show "Sending as your answer" hint.
- **Desktop parity:** `InboxItemCard.tsx` (the question UI is shared by the live path via `liveQuestionInboxItem`, `cardPayloads.ts:186-203`), `e2e/ask-skip.spec.ts`, `e2e/ask-upgrades.spec.ts`, `e2e/question-composer.spec.ts`.
- **Copy:** `inbox.question_label`, `inbox.question_n`, `inbox.step_of`, `inbox.send_count`, `inbox.skip*`, `inbox.recommended`, `common.send`.

### 2.6 Plan card (`kind: "plan"`, no `data.gate`; live `plan_proposed`)

- **Live payload:** `{plan}` (markdown) in plan mode (`engine.py:3606`); in auto-approve mode `{plan, steps[], auto_approve:true, tool_call_id}` (`engine.py:3680-3682`), each step `{kind: write|delete|run|send, target, destination?, note?, risky}`; `planItemFromPayload` drops malformed steps (`cardPayloads.ts:60-77`). **Parked:** `body` = plan text plus `steps_text`, `data.steps` when present (`manager.py:2030-2060`). Note the attended socket path stores only `body` (`app.py:3208-3226`), no `steps`, so a parked auto-approve plan shows steps only from the manager path.
- **Layout:** header "Proposed plan" (`plan.proposed`); markdown body; when `auto_approve` and `steps`: an ordered list of step rows with a kind tag (`plan.kind_write|kind_delete|kind_run|kind_send`), monospace target, "to {destination}", note, and a **Risky** pill with warning background (`plan.risky`); footnote `plan.steps_note`.
- **Buttons and wire:**
  - Plan mode (no steps): **Request changes** (opens a feedback input, `plan.request_changes` / `plan.send_feedback`), **Approve, ask per action** (`plan.approve_ask`) and **Approve and run** (`plan.approve_and_run`).
    WS `{"type":"plan_response","approved":true,"mode":"interactive"|"auto"}`; REST `{"resolution":"{\"approved\":true,\"mode\":\"interactive\"}"}` (a JSON string).
    Reject: `{"approved":false,"feedback":"..."}`.
  - Auto-approve (steps): **Request changes** / **Approve** (`plan.approve`), no mode choice (mode stays auto-approve; approved steps run without a card for this request).
- **Safety (important):** `mode` is **not validated** on the resolution. `plan_approver` returns it verbatim (`app.py:3226-3233`, `manager.py:2058-2060`) and the engine does `Mode(result["mode"])` (`engine.py:3617-3622`). `"auto"` is the legacy alias of **bypass-approvals** (`permissions.py` `Mode._missing_`), i.e. "Approve and run" = switch the session to *full access minus floors*. And a raw REST resolution with `"mode":"dangerously-bypass-approvals"` is accepted by the engine **without** the `--allow-dangerous-mode` check that guards the WS `set_mode` frame (`app.py:3599-3620`). **The app must whitelist exactly `"interactive"` and `"auto"`**, never forward a user-typed or server-supplied mode, and put a confirm on "Approve and run" ("This lets the agent act without asking for the rest of this session. You can change the mode in the session.").
- **Inbox lean card:** `Approve` -> `{"approved":true,"mode":"interactive"}`; `Reject` -> `{"approved":false,"feedback":""}` (`InboxItemCard.tsx:577-595`). Mobile: same two buttons plus "Request changes" with feedback.
- **Desktop parity:** `PlanCard.tsx`, `PlanCard.test.tsx`. **Copy:** `plan.*`, `inbox.approve|reject`.

### 2.7 Team (`team_proposed`) and work-items (`items_proposed`) gates

- **Wire/parked shapes:** Live `team_proposed` `{...args, tool_call_id, members[], enable_chat}` (`engine.py:3537-3546`); parked as `kind:"plan"`, `data.gate:"team"` with `{title, summary, groups, gate, enable_chat, note, members, offer, other_connected, lead_mode, model_options, runnable_models, lead_model, planned_items}` (`manager.py:1914-1925` + `team_card_extras`). Items: live `items_proposed` `{...args, tool_call_id}`, parked `data = {gate:"items", ...args}` (`manager.py:1971-1976`) with `title, summary, targets, external_actions, activities, workstreams, final_acceptance, items[], note` (`cardPayloads.ts:99-104`).
- **Team card** (`TeamRequestCard.tsx`): roster of members (persona, optional name, model chip with picker if `runnable_models`), per-worker **connector ticks** (pre-ticked from the lead's suggestion; the human's final ticks decide), `enable_chat` toggle (`team.chat_info`), per-worker approval guidance under "Advanced" (`team.approval_guidance`, max 2400 chars, server rejects longer: `manager.py:1900-1903`), totals line (`team.creating`), actions **Create team** (`team.create_team`) and **Request changes** (feedback text).
  - **Approve:** WS `{"type":"team_response","approved":true,"enable_chat":bool,"members":[{persona,name?,connectors[],approval_guidance?,model?}]}`; REST resolution = `teamGateResolution(...)` JSON string `{"approved":true,"feedback":"","enable_chat":bool,"members":[...]}` (`cardPayloads.ts:204-212`). `members` index aligns with the roster; absent -> **no connectors** and no guidance (the server treats missing as "human did not grant"), so a bare approve staffs workers without connectors/chat (owner-hit 2026-09-16, comment `manager.py:1906-1913`). **Mobile must never send a bare `{"approved":true}` for a team gate**; the lean Inbox "Approve/Reject" path is not valid for it (the desktop swaps in the full card, `InboxItemCard.tsx:535-553`).
  - **Reject:** `{"approved":false,"feedback":"..."}`; feedback goes to the lead. A typed composer message while a team gate is open is sent as a decline-with-feedback (`App.tsx:1524-1530`).
- **Work-items card** (`WorkItemsCard.tsx` + `ExternalActionsSection`): proposed work by workstream with acceptance criteria, `depends_on`, `verifies`, targets, the external-actions declaration ("intent, not permission", `proposal.intent_not_permission`), final acceptance. **Approve plan** (`proposal.approve_plan`): `items_response {approved:true}` / REST `{"approved":true,"feedback":""}`; **Request changes**: `{"approved":false,"feedback":"..."}` (`itemsGateResolution`, `cardPayloads.ts:213-215`).
- **Mobile layout:** full-screen sheet (these are long); collapsible sections per role/workstream; sticky bottom action bar. Priority: team/items **P1** (they appear only in agent-team flows); plan **P0**.
- **Desktop parity:** `TeamRequestCard.tsx`, `WorkItemsCard.tsx`, `ProposalParts.tsx`, `ProposalCards.test.tsx`, `e2e/team*.spec.ts`, `e2e/gate-sync.spec.ts`. After a decision, `retireFinishedGate` removes the card by `tool_call_id` when the tool finishes (`gateReconciliation.ts:5-13`).

### 2.8 Directory (`directory_requested`), tool install (`tool_requested`), connector (`connector_requested`)

| Card | Live payload | Parked item | Buttons -> resolution | Mobile adaptation |
|---|---|---|---|---|
| **Directory** | `{reason, path, writable, primary}` (`engine.py:3896-3905`) | `kind:"directory"`, `title "Grant access to a folder?"`, `body` = reason, `data{path,writable,primary}` (`app.py:3125-3140`) | Grant -> WS `{"type":"directory_response","granted":true,"path":P,"writable":W}` / REST `{"granted":true,"path":P,"writable":W}` (JSON string). Decline -> `{"granted":false}`. `primary:true` forces `writable:true` and means "make this the session's workspace" (`dirreq.make_workspace`) | **The path is a server path.** No picker: show the suggested path read-only with an editable text field, validated server-side (`add_root`/`promote_workspace` return an error that comes back to the agent, not to the app). Prefer "Grant suggested" / "Decline". Hide the "Browse" icon (it calls `chooseFolder`, desktop OS dialog). Disable Grant when `path` is empty (`inbox.grant_no_folder` is the desktop label for the inbox variant). |
| **Tool install** | `{name, reason, installable, version, summary, source}` (`engine.py:3788-3797`) | `kind:"tool"`, `data{tool,installable,version,summary,url,source}`, `body` = reason (`app.py:3064-3123`) | Install -> `{"approved":true}`; Skip -> `{"approved":false}` (JSON strings; WS `tool_response`). Install is **disabled unless `installable === true`** (fails closed, `cardPayloads.ts:117-127`) | Show the name + version + one-line summary, "Installs a pinned build ({source}) after verifying its digest on the server" (`toolreq.installs_with_source`). Declining is normal (copy does not push Install). Desktop bug to avoid: a parked tool item with no branch used to fall through to a "Dismiss" which the server reads as decline (`InboxItemCard.tsx:566-572`). |
| **Connector** | `{request: "connect"\|"grant", connector, worker, reason}` (`engine.py:3487-3491`) | `kind:"connector"`, `data{request,connector,worker}`, title "Connect X?"/"Give W access to X?" (`manager.py:2000-2008`) | Connect-type: **"I've connected it"** `{"approved":true}` (server re-checks the connector is actually connected, `manager.py:2020-2025`), "Not now" `{"approved":false}`. Grant-type: "Give access" `{"approved":true}` | **Do not offer "Connect"/"Open Connectors"**: connector OAuth runs on the host (FEATURE_MAP §3.9). Show the request, explain "Connect it on the server, then tap Done", and keep "Not now". "I've connected it" is safe to tap early: the server returns `approved:false, connected:false`. |

Desktop parity: `DirectoryRequestCard.tsx`, `ToolRequestCard.tsx`, `ConnectorRequestCard.tsx`, `e2e/toolreq.spec.ts`. Phase: directory and tool **P1**, connector **P1**. Copy: `dirreq.*`, `toolreq.*`, `connreq.*`, `approval.btn.not_now`.

### 2.9 Worker decision card (`decide_worker_call`, agent teams)

An approval item whose `data.tool === "decide_worker_call"` with `data.arguments {worker, call_id, decision: allow|deny, note}` and `data.worker_call {item_title, worker, tool, arguments, reason, state, resolution}` (server-attached, `manager.py:8408-8430`; `worker_prompt_id = call_id`). The generic card would ask a human to "Allow" a denial of a command they cannot see, so it has its own card (`WorkerDecisionCard.tsx`): title "{worker} wants to ..." with the worker's tool preview (`command` or `content` block), the lead's decision and reason, then two buttons.
- **Follow the lead** (primary): resolve the item `"allow"` (`InboxItemCard.tsx:411-413`, live: `onApprove("once")`). The lead's own call then executes the decision on the worker.
- **Override** (quiet): first resolve the *worker's* item `call_id` with the opposite (`"allow"` if the lead denied, `"deny"` if the lead allowed), then resolve the lead's item `"deny"`. Two REST calls, order matters (`InboxItemCard.tsx:413-423`).
- Server shortcut: denying a lead's *allow* proposal auto-denies the worker's pending call (`inbox.py:425-440`); overriding a lead *deny* is the case that needs the explicit worker resolve.
- If `worker_call.state === "resolved"` show "Already answered" with an OK button (`workerdec.answered_*`).
- Phase **P1** (agent teams). Parity: `e2e/worker-approval.spec.ts`.

### 2.10 Attendance control (attended / inbox / auto)

- **Entry:** session screen "Who answers?" row in the mode sheet (the desktop's "Mode" menu, bottom section, `Composer.tsx:1110-1140`; keys `composer.approvals_to_inbox`, `composer.answer_for_me`). Plus a prominent **"Hand off to Inbox"** button when the user backgrounds the app while a turn is running or any item is pending (§2.3), and a banner in the session when attendance != attended.
- **Data:** `GET /v1/sessions/{id}/unattended` -> `{unattended: bool, attendance: "attended"|"inbox"|"auto"}` (`app.py:484-488`). Poll every 4 s with the inbox (desktop does, `App.tsx:1503`). Treat `body.attendance` as truth; fall back to the boolean for old servers (`api.ts:2285-2292`).
- **Actions:** `POST /v1/sessions/{id}/unattended {"attendance":"attended"|"inbox"|"auto"}` -> `{ok, session_id, unattended, attendance}` (`app.py:519-526`, `manager.py:8710-8728`). Legacy `{"unattended":bool}` also works. The server records every change in the audit store and flags *raising* autonomy (`manager.py:8571-8618`, ranks attended < inbox < auto). Call it right away; there is no draft state.
- **Confirm UX:** the server docstring says "turning it on is a one-tap confirm enforced at the API/GUI layer" (`unattended.py:15-17`, `app.py:515-518`) but **the desktop GUI has no confirm** (`App.tsx:612-628` calls the API directly from a toggle, `e2e/unattended.spec.ts` flips it with one click). Mobile must add its own:
  - `inbox`: confirm sheet "Prompts will wait in the Inbox and the agent pauses until you answer. The composer is disabled." with "Hand off".
  - `auto`: confirm sheet with `composer.answer_for_me_help` ("Questions get a safe default answer and requests are answered by rule; anything only you could approve is refused"). Require an explicit second tap. **Never default it; never offer it as a swipe or notification action.**
- **Effects to surface in the UI:** while attendance != attended the live cards are suppressed (the desktop breaks out of every card event, `App.tsx:1116-1146`), the composer is disabled in `inbox`, and prompts appear in the Inbox/session "docked card" via `GET /v1/inbox?session_id=` (`App.tsx:2736-2770`). The mobile session screen must do the same: do not render a live card *and* an inbox card for one prompt.
- **Auto-approve reviewer opt-in:** the reviewer (a model that judges would-be approval cards) runs only when the mode is `auto-approve` **and** (a person attends the session *or* attendance is `auto`) (`engine.py:2111-2128`, `_reviewer_active`). In `inbox` attendance it is skipped (`skipped_unattended`, `engine.py:297-306`) unless the session was spawned/configured with approval mode auto-approve, or the worker's lead is in auto-approve (`reviewer_opted`, `manager.py:1361-1371`, `1387-1395`). Mobile copy for the `inbox` confirm must say: "The Auto-approve reviewer will not run while you are away unless this session was configured for it." In `auto`, an escalation the reviewer cannot clear is refused by rule (`engine.py:2815-2830`, `unattended_auto`), recorded with `refused_unattended_auto` ("{{name}} was refused because nobody was at the app to approve it", en.json:3477).
- **`GET /v1/sessions/{id}/reviewer-stats`** (`app.py:513-517`): `{live, shadow}` buckets `{checks, allow, deny, unsure, tokens_in, tokens_out, cache_read, cache_write}` (`api.ts:2327-2341`). Drives the composer badge "Auto-Approve · N checks" and the mode-menu summary. Mobile: a small read-only chip in the session header when mode is auto-approve; refresh on turn end. **P1.**
- **Attendance `auto` auto-answers (fixed text):** `AUTO_QUESTION_ANSWER`, `AUTO_DIRECTORY_REPLY(_UNSCOPED)`; plans refused (`engine.py:3655-3664`); tool installs run the pinned installer; directory refused (`engine.py:3871-3893`). Show these in the transcript like normal tool results.
- **Desktop parity:** `Composer.tsx` mode menu, `App.tsx:603-630`, `e2e/unattended.spec.ts`. **Phase:** attended/inbox toggle **P0**, `auto` **P1**, reviewer-stats chip **P1**.

### 2.11 Standing approvals, the approver strip, and "approved without a card"

**Standing approvals ("Allow every time")** exist only for **automation-run sessions** (`__run__...`):
- Eligibility: the call's risk class is EXTERNAL **and** the tool declares a target argument, and the call names a target (`standing_rule_candidate`, `permissions.py:632-646`). Egress tools can earn a target-less tool grant (`standing_tool_candidate`, `permissions.py:649-666`) but the card only offers the button when `standing_target` is present, so that path is effectively unreachable from the UI.
- The server adds `task_id`, `task_title`, `standing_target` to the item data when `task_store.task_for_run_session(session_id)` finds a task (`manager.py:8446-8452`).
- Button (`approval.btn.allow_every_time`, hover `approval.btn.always_task_title` "Always allow {{name}} against {{target}} for {{task}}") sends `always_task`. Mobile: show the **target string and task name in the button label itself**, not only a tooltip, because the grant is durable: "Always allow `send_message` to `slack:C0123` for 'Daily brief'". Confirm sheet recommended. Revocation is on the automation's detail page (`inbox.always_task_title`), owned by the automations section.
- Where it shows: live card in an automation run session and the lean Inbox card when `data.task_id && data.standing_target` (`InboxItemCard.tsx:521-535`); **never on Slack/Telegram buttons**.
- Failure mode: for a non-run session the server downgrades `always_task` to `once` and audits it (`manager.py:8530-8536`).
- Creating standing permissions up front (`permissions[]` on `create_scheduled_task`, shown as grant lines on the consent card) is the automation section's; the approval card for that tool is covered in §2.4.4.

**Approver strip (Usage page, not a card):** `GET /v1/observability/approver?from=&to=&persona_id=` -> `ApproverStrip {checks, allowed, asked, blocked, could_not_run, median_ms, overridden, tokens, shadow_checks, by_reviewer[], shown}` (`api.ts:4867-4880, 4906-4912`; route `app.py:949`). Shown only when `shown` is true. This route is outside my scope list (observability); it belongs with the Usage/observability section. Mobile: P2 read-only card on the Usage screen.

**"Approved without a card" (`turn_summary`):** the engine wraps each turn and, when auto-approve let actions run with no card (origins `gate_tier` or `reviewer`, `engine.py:141, 147-192`), emits one `turn_summary` event just before the turn ends: `{count, failed, reads, actions[{tool_call_id, name, origin, effect:"change"|"read", status, tier?, note?, exit_code?, timed_out?, background?}]}` (`engine.py:342-354`). `count` = changes that ran and did not fail. The GUI builds the same block from persisted tool messages (`UnaskedSummary.tsx`, `Transcript.tsx:568-615`) so a reloaded session shows it too.
- Mobile: after a turn, a collapsed row "N changes auto-approved" (warning tint) with failed and read counts; expands to a per-action list with the diff (file tools) or command, exit code, the reviewer's one-line note, and "Open in audit" (P2). Show only when `count + failed > 0`; reads are listed apart and never counted. Max 25 rows then "show more" (`MAX_ROWS`). This is what the user needs to see **after being away**, so show it in the session and in the "While you were away" recap of the notification. **P1.**

### 2.12 Routing, channels, Configure (Settings > Inbox routing)

Routing is **outbound** (Inbox items mirrored to a channel); subscriptions are **inbound** (a channel wakes a session). Do not conflate them (`subscriptions.py:1-19`, desktop warns about "collision").

**Screen A: Inbox routing** (`InboxConfigure.tsx:60-160`)
- Data: `GET /v1/inbox/routing` -> `{bindings:[{name, channel: null|"slack"|"telegram", target}]}` (`app.py:469`; named inboxes, only `"default"` is used by the GUI). `GET /v1/channels/recent` -> `{channels:[{channel, name?, last_from, last_text}]}` (`app.py:422-425`) to suggest destinations; `GET /v1/connectors` (section 06) to know whether Slack is connected and which approval owners exist.
- Set: `POST /v1/inbox/routing/binding {name:"default", channel:"slack"|"telegram"|null, target:"<chat id>"}` (`app.py:473-482`) -> `{ok, bindings}` or `{ok:false, error}`. Server validation (`manager.py:7076-7110`): channel set requires a target; **Slack requires the connector enabled, the workspace connected, and at least one approval owner** ("Choose at least one approval owner in Slack settings before routing Inbox requests there"). Clear = send `channel:null, target:""` (`inbox.routing_clear_failed` on failure).
- Mobile: a form with a channel picker (recent channels as chips, free text `slack:C0123` or a pasted channel link), "Clear" button, inline error from `error`. Show `inbox.missing_slack_owner` when owners are empty. **P2.**
- **What routing does:** `mirror_inbox_item` (`manager.py:8833-8865`) sends only items for sessions routed to that inbox name (`inbox_routing.route_for`, per-session override > persona default > `default`). Slack requires approval owners (ownerless bindings are never mirrored, `manager.py:8851-8854`). Buttons are Approve/Deny for approvals and one per option + Skip for ungrouped questions (`interactions.py:46-70`); everything else says "(Open the app to respond.)" and carries `[ow:<id>]` for reply correlation. Replies are matched on the **leading word** only (`inbox_routing.py:115-133`). Plan and directory items are never resolved by a chat reply (`manager.py:8944-8949`). Resolutions through chat are authorised against approval owners; the mobile REST path is not.
- **Approval owners** (who in Slack/Telegram may resolve protected items): `POST /v1/connectors/{slack|telegram}/approval-owners/{add|remove}` (`app.py:2464-2490`). Connector setup is section 06; link to it from the "missing owner" error.

**Screen B: Direct-message route** (`InboxConfigure.tsx:165-195`)
- `GET /v1/messaging/dm-route` -> `{dm_session: string|null}` (`app.py:2884`); `POST /v1/messaging/dm-route {session_id}` -> `{ok, dm_session}`; empty `session_id` clears it, after which DMs park under Unrouted (`app.py:2888-2891`, `manager.py:5144-5155`). Mobile: a "Choose session" picker from `GET /v1/sessions`, option "No session (park DMs)". **P2.**

**Screen C: Channel subscriptions** (`InboxConfigure.tsx:210-345`)
- `GET /v1/subscriptions` -> `{subscriptions:[{session_id, session_title, agent, channel, channel_name, routing_target, collision}]}` (`app.py:397-420`); `collision` is true when the subscribed channel equals the Inbox routing target (show warning `inbox.collision_title`).
- `POST /v1/subscriptions {session_id, channel, move?}`: `channel` accepts `slack:C0123`, a bare id (assumed Slack), a Slack mention token, or a channel "Copy link" URL (`subscriptions.py:resolve_channel`, line 113-130); a bare `#name` is refused with a message (`app.py:439-447`). Result `{ok, channel, registered}` or `{ok:false, error}`; `error:"held"` + `held_by` + `move_allowed` only when a **cloud** broker claim exists (`manager.py:9302-9327`); on a standalone server `subscription_sync.register` returns `{ok:true, registered:false}` (no cloud door), so clashes never occur. Hide the "move" flow on standalone.
- `POST /v1/subscriptions/remove {session_id, channel}` -> `{ok:true, removed:bool}` (`app.py:454-461`).
- Per-session list also appears as `subscriptions[]` on `GET /v1/sessions` rows (`manager.py:10795-10799`).
- Mobile: list grouped by session, swipe-to-unsubscribe, add form. **P2.**

**Screen D: Unrouted** (`InboxConfigure.tsx:350-401`): `GET /v1/unrouted` -> `{items:[{source, sender, text, reason, ts}]}` (cap 200, `unrouted.py:31`); dead-letter list of inbound messages no session claimed plus background-turn failures (`inbox.unrouted_title/sub/empty`, columns `inbox.col_*`). The Configure tab shows a warning badge with its count (`InboxView.tsx:162-170`). No clear/delete route exists. **P2**, read-only.

`ConnectorMessageCard.tsx` renders a connector-delivered inbound message in a session transcript (a chat bubble with brand colour, channel + sender names, relative time, "via {connector}"; data from `MessageSource {connector, channel_id, channel_name, sender_id, sender_name, ts, text}`). It is a **transcript item** (sessions section) not an inbox prompt: listed here because it is in the scope list. Mobile: a bubble variant with the brand left edge; tap-and-hold reveals `channel_id - sender_id` (the desktop's hover swap).

## 3. Route disposition

Phase: P0 = MVP, P1 = next, P2 = later, X = cannot work remotely without server changes.

| Method | Path | Mobile use (screen -> action) or "Not on mobile: <reason>" | Phase |
|---|---|---|---|
| GET | `/v1/inbox` (`app.py:346`) | Inbox tab list (`?state=pending`), badge cross-check, session docked cards (`?session_id=&state=pending`), resolved lookup for stale-card cleanup (`?session_id=` no state). Response `{items:[...enriched]}` | P0 |
| POST | `/v1/inbox/{item_id}/resolve` (`app.py:384`) | Every card's answer; notification actions (Approve once = `"allow"`/`"once"`, Deny = `"deny"`). Body `{resolution:string}` (missing -> `"deny"`). Returns `{ok}`; `false` = already resolved or unknown id | P0 |
| GET | `/v1/inbox/reconcile?session_id=` (`app.py:463`) | Session open: "While you were away" recap + pending (`{pending[], recap[]}`); also retires obsolete prompts. Not used by the desktop | P1 |
| GET | `/v1/inbox/routing` (`app.py:469`) | Inbox status line, routing settings screen | P1 (status line) / P2 (settings) |
| POST | `/v1/inbox/routing/binding` (`app.py:473`) | Routing settings: set/clear the Slack/Telegram mirror. Errors come back as `{ok:false,error}` | P2 |
| GET | `/v1/sessions/{id}/unattended` (`app.py:484`) | Attendance row + banner; poll with the inbox | P0 |
| POST | `/v1/sessions/{id}/unattended` (`app.py:519`) | Attendance sheet: `{attendance:"attended"|"inbox"|"auto"}` (confirm for `inbox`/`auto`) | P0 (attended/inbox), P1 (auto) |
| GET | `/v1/sessions/{id}/reviewer-stats` (`app.py:513`) | Session header chip "Auto-Approve · N checks" | P1 |
| GET | `/v1/subscriptions` (`app.py:397`) | Subscriptions list (Settings > Inbox routing) | P2 |
| POST | `/v1/subscriptions` (`app.py:432`) | Subscribe a session to a channel (`{session_id,channel,move?}`) | P2 |
| POST | `/v1/subscriptions/remove` (`app.py:454`) | Unsubscribe | P2 |
| GET | `/v1/channels/recent` (`app.py:422`) | Channel suggestions for the routing and subscribe forms | P2 |
| GET | `/v1/unrouted` (`app.py:427`) | Unrouted dead-letter list and warning count | P2 |
| GET | `/v1/messaging/dm-route` (`app.py:2884`) | DM route screen | P2 |
| POST | `/v1/messaging/dm-route` (`app.py:2888`) | Designate/clear the DM session | P2 |
| GET | `/v1/cloud/subscriptions` (`app.py:1739`), POST `/v1/cloud/subscriptions/remove` (`app.py:1743`) | Not on mobile: proxy to the hosted cloud broker (`_broker`); a standalone server has no cloud. Out of scope for topology A | X (topology B only) |
| POST | `/v1/_debug/inject_inbound` (`app.py:2894`) | Not on mobile: registered only when the server runs with `COWORKER_DEBUG_INJECT=1`; developer tool for exercising messaging | n/a |

Related routes owned by other sections but required by this one: `GET /v1/sessions` (`attention`, `liveness`, `subscriptions`, badge source) -> section 02; `GET /v1/observability/approver` -> usage/observability; `POST /v1/connectors/{slack,telegram}/approval-owners/*` and `GET /v1/connectors` -> section 06; `GET /v1/personas` -> coworkers. WS frames in this area (all on `/ws/session/{id}`): `approval`, `question_response`, `plan_response`, `team_response`, `items_response`, `directory_response`, `tool_response`, `connector_response`, `allow_anyway` (`app.py:3528-3592`); events `permission_required`, `question_requested`, `plan_proposed`, `team_proposed`, `items_proposed`, `directory_requested`, `tool_requested`, `connector_requested`, `turn_summary`.

## 4. Desktop-only / excluded items

| Item | Why excluded | Mobile alternative |
|---|---|---|
| "Browse" folder button on the directory card (`chooseFolder`, Tauri dialog) | Opens an OS dialog on the server host; folders are server paths | Edit the suggested path as text, or Decline; or use `GET /v1/workspaces/recent` (workspaces section) |
| "Open Connectors" on the connector card | Connector OAuth runs on the server host (`webbrowser.open`) | Tell the user to connect on the host, then tap "I've connected it" |
| Slack/Telegram buttons themselves | They live in the other chat app | Configure routing (P2); the same item is answerable in-app |
| Cloud subscription broker routes | Hosted multi-tenant controller not in repo / not topology A | n/a |
| `site_wall` and the network card special buttons when opened **from the Inbox** | Parked item data does not contain `site_wall` or `network_request` (`manager.py:8408-8452`) | Derive hosts from `data.arguments` for `request_network_access`; plain Approve/Deny for site-wall (§2.4.1) |
| `readonly_session` button from the Inbox | `readonly_ok` not in parked data | Offered only on the live card |
| Standing "Allow every time" outside automation runs | Server downgrades it (`manager.py:8530-8536`) | Not offered |
| `dangerously-bypass-approvals` anywhere in mode UI | Never offered on desktop; guarded on WS only | Do not expose; whitelist plan modes (§2.6) |
| In-flow session grants in Auto-approve mode | Would not skip the reviewer, so the desktop hides them | Same |
| Tray/dock badge | Desktop shell | App icon badge via local notification count (§6) |

## 5. Open questions / risks

1. **Prompt invisibility gap (§2.3).** A prompt raised after the last viewer left an *attended* session is inline-only and never promoted. The badge must use `GET /v1/sessions[].attention`; test against a real server by: open session, start a long turn that will ask, close socket, wait. Decide whether the app should auto-set attendance `inbox` on background (recommended, with a one-time opt-in) or just warn.
2. **WS vs REST resolve.** WS frames resolve "the first pending item" (`app.py:3263-3270`). With two parked items (e.g. a question and an approval) the order is `created_at`; REST by id avoids ambiguity. Confirm in a test that resolving by REST while the socket is open also dismisses the live card (the server does not push a dismissal event; the app must reconcile via `tool_finished` / the 4 s poll, `gateReconciliation.ts`).
3. **Plan `mode` is unvalidated** (§2.6): REST can set `dangerously-bypass-approvals` through a plan resolution, bypassing `--allow-dangerous-mode`. The app must whitelist; flag upstream as a security issue (not fixable here).
4. **REST resolve skips the owner checks** that Slack/Telegram get (`manager.py:7016-7060`). A leaked token = remote approval of anything. Mitigations in the app: biometric gate before enabling notification actions, no one-tap on high-risk items (§6), keep the token in Keychain/Keystore.
5. **`readonly_session` and `always_trust`-class outcomes are accepted from a raw string** (`manager.py:8549-8558` list omits `readonly_session`). Only send what the card offered.
6. **Unknown resolution = DENY** for approvals (e.g. `"seen"`), but for question/plan/directory it is taken as an answer / parsed JSON (`_parse_inbox_json` returns `{}` on bad JSON, meaning "not approved"/"not granted"). A malformed JSON string silently declines. Validate JSON client-side.
7. **Item shape drift.** `data` fields differ between live and parked and between server versions (e.g. `reviewer_unsure`, `worker_call`). Treat every field as optional; unit-test card builders against fixtures captured from the e2e mocks in `surfaces/gui/e2e/` and `card-gallery.spec.ts` (card gallery is a ready fixture source).
8. **Mirroring side effect.** Promotion on disconnect mirrors the item to a bound Slack/Telegram channel, exposing the command text there. The routing screen should say so.
9. **`/v1/inbox/reconcile` is untested by the desktop client**; verify its response against a live server before relying on `recap`.
10. **Item retention.** Resolved items stay in the store forever (no delete route); `GET /v1/inbox` without `state` returns all of them (large). Always pass `state=pending` for the list; use `?session_id=` unfiltered only for a single session.

## 6. Local notifications (no push; foreground poll + background fetch)

**Source of truth for "new item":** poll `GET /v1/inbox?state=pending` (cross-session) and `GET /v1/sessions` (for inline `attention`); keep a persisted set of item ids already notified. New id -> notification. Item disappears from the pending set -> cancel its notification (and decrement the badge).
- Foreground: 4 s poll while the Inbox tab or a session is open, 15 s elsewhere; show an in-app banner instead of a system notification.
- Background: Expo `BackgroundFetch` / iOS `BGAppRefreshTask` / Android WorkManager, roughly every 15 min and best effort (FEATURE_MAP §5). Each run: read token from Keychain (`AFTER_FIRST_UNLOCK` accessibility so it works with the screen locked), poll, post local notifications, set the app-icon badge to the pending count. State this latency plainly in settings ("Approvals can take up to ~15 minutes to reach your phone when the app is closed; for instant alerts route the Inbox to Slack/Telegram on your phone", routing screen P2).
- A foreground-to-background transition with a running turn should offer attendance `inbox` (§2.10) *before* the socket drops, otherwise inline prompts are only promoted by the disconnect and later ones stay invisible (§2.3).

**Content (iOS category / Android channel per kind).** Title = `session_title`; body is built on-device from item fields, **truncated to 2 lines, never including secrets**:

| Item | Notification text | Category | Actions |
|---|---|---|---|
| approval, one-tap eligible (below) | "Allow {humanized title}?" e.g. "Write `notes.md`?" | `APPROVAL_TAP` | **Approve once** (`resolution:"allow"`), **Deny** (`"deny"`), tap opens the card |
| approval, not eligible (shell, send, connector, MCP, egress, escalation, provenance, floor, network, save_skill, worker decision) | "Needs your decision: {title}" | `APPROVAL_OPEN` | **Deny** (`"deny"`) only, tap opens the card |
| question | the question text | `QUESTION` | none (type in the app); for single-select with <= 3 plain options, optional text-input action is **not** used: answers need context |
| plan, team, items, directory, tool, connector | "{session}: plan ready for approval" etc. | `GATE` | none; tap opens the card |
| automation run failed / turn finished | belongs to the automation/session sections | | |

**Action execution:** a notification action runs headless: `POST {server}/v1/inbox/{id}/resolve` with `X-OpenWorker-Token`, 10 s timeout, one retry on network error. Then, always:
1. Parse `{ok}`. `ok:true` -> replace the notification with "Approved"/"Denied" (auto-dismiss in 5 s). `ok:false` -> replace with "Already answered elsewhere". Network failure -> keep the notification and add "Couldn't send, tap to retry"; **never queue an approval for later replay** (the agent may have moved on; an old "approve" must not execute after a context change).
2. Update the pending set and badge.
3. iOS: mark the Approve action `authenticationRequired: true` (device unlock) and `opensAppToForeground: false`; Deny `isDestructive: true`, `authenticationRequired: false`. Android: Approve requires the device unlocked (action on a keyguard-protected notification), Deny does not.

**When is one-tap Approve safe?** Server data lets the client decide *before* posting the notification. One-tap Approve is allowed **only if all hold**:
- user enabled "Approve from notifications" in settings (default **off**), and a biometric/PIN confirmation was set up once in the app;
- `kind == "approval"`, `data.tool` present, `data.escalation == null` (no `human_required`, `reviewer_unsure`, `reviewer_unavailable`, `reviewer_asks`; a floor or a hesitating reviewer always opens the app);
- `data.provenance` empty (the "agent wrote this file a moment ago" case needs eyes);
- tool is in the **write-local, in-workspace** class: `write_file`, `replace_in_file`, `apply_patch`, `apply_unified_diff`, **without** `arguments.overwrite == true`, plus optionally `web_search` (fixed destination). Anything EXEC (`run_shell`), EXTERNAL (`send_message`, `send_file`, any `category:"connector"`, any `mcp__*`), EGRESS with URL (`web_fetch`), `request_network_access`, `save_skill`, `create_scheduled_task`, `decide_worker_call`, `data.task_id` standing cards: **no approve action**, Deny and Open only;
- the item is still pending and was created < 60 min ago (stale notifications drop the Approve action when delivered late by background fetch).
The notification only ever sends `"allow"` (-> `ApprovalOutcome.ONCE`, `manager.py:8538-8541`). It **never** sends `always_*`, `this_run`, `always_task`, `readonly_session`, or `auto` attendance. Deny is safe to offer on every approval, including floors. Questions/plans/gates are never answered from a notification: they need the content and, for plan "run" mode, a confirmation.

**Grouping and badge:** one notification per item, grouped by session (`threadIdentifier` = `session_id`, Android group key), summary "N waiting in {session}"; app-icon badge = pending count (§2.2). Coalesce a burst of > 5 new items into one "5 new approvals" notification with `APPROVAL_OPEN` (no inline approve).

**Settings (client-side, per server profile):** notifications on/off per kind; one-tap Approve on/off (default off); quiet hours; "also hand off to Inbox when I background the app" (default off, offers attendance `inbox` for the open session).
