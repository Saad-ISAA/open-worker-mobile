# 06 Connectors, MCP servers, OpenWorker Cloud, web search, browser tool

> Scope: `/v1/connectors/*`, `/v1/mcp*`, `/v1/cloud/*` (including the machines proxy and gallery), `/v1/web-search*`, `/v1/browser/*`, and the three browser callbacks `/auth/callback`, `/oauth/callback`, `/mcp/oauth/callback`.
> Desktop owners: `surfaces/gui/src/components/connectors/*` (ConnectorsList, ConnectorsSection, AddConnectionModal, AvailableDetail, SlackDetail, GithubDetail, GmailDetail, CalendarDetail, HubSpotDetail, AccountsDetail, ConfigurationsSection, CustomMcp, ToolsDisclosure, ToolReview, CloudSignIn), `components/RemoteConnectorsPanel.tsx`, `cloudAuth.ts`, `seal.ts`, `api.ts` (lines cited below).
> Status: draft; verify before implementing. Server code cited is `coworker/server/app.py` unless a path says otherwise.

## 0. Verdict first: which connect flows work from a phone, with no server change

The server is used as-is. A connect flow works from a phone only if it needs no browser round trip that ends at the server host's loopback.

| Class | Flows | Works from a phone? | Why |
|---|---|---|---|
| **(a) Field-based** `POST /v1/connectors/{name}/connect {fields}` (`app.py:1601`) | Telegram (`bot_token`), Slack manual (`bot_token` xoxb + `app_token` xapp), GitHub PAT (`token`), HubSpot private-app token (`token`), email (IMAP/SMTP fields), Linear, GitLab, Discord, Stripe, Asana, Jira, Confluence, Zendesk, ClickUp, Figma, Close, PostHog, Mixpanel, Amplitude, Apollo, Hunter, WhatsApp, QuickBooks, plus the paste-an-access-token connectors (Gmail, Calendar, Drive, Outlook, Notion, Attio, Dropbox, Box, DocuSign, Canva). | **Yes, P1.** | Pure JSON in, JSON out. The server validates the token with a live HTTPS call to the vendor (`connectors/setup.py:306`, `descriptors.py` `validate`), runs in a thread (`app.py:1608`), and hot-reloads the two-way listeners (`app.py:1591`). The field list comes from `GET /v1/connectors` (`fields[]`: `key,label,secret,required,help,placeholder`), so the form is data-driven and needs no per-connector UI. |
| **(b1) MCP OAuth** `POST /v1/mcp/{name}/connect` (`app.py:1529`) and `POST /v1/connectors/{name}/mcp-connect` (`app.py:1616`) | Granola preset, Jira/Monday MCP-backed one-click, any custom `auth: "oauth"` MCP server. | **No (X).** | The server opens the browser **on the host** with `webbrowser.open` (`mcp/oauth.py:223`). The route returns only `{ok:true,started:true}` (`app.py:1537`, `app.py:1627`). The authorize URL is stored in the module global `mcp/oauth.py:177` (`last_authorize_url`) and **no route returns it** (grep over `coworker/` and `surfaces/gui/src`: the only readers of an `authorize_url` are cloud, openrouter and codex). The redirect URI is hard-coded `http://127.0.0.1:{COWORKER_PORT}/mcp/oauth/callback` (`mcp/oauth.py:43-46`, `:341`; `COWORKER_PORT` is set by `server/run.py:224`) and is registered through dynamic client registration, so it cannot be changed. The phone could neither learn the URL nor receive the callback. |
| **(b2) Cloud sign-in** `POST /v1/cloud/login` (`app.py:2023`) | Signs the **server** into OpenWorker Cloud. | **Conditional, P2 spike.** | It **does** return `authorize_url` (`app.py:2034`) next to the host-side `webbrowser.open` (`app.py:2033`; on a headless host this is a silent no-op). The redirect goes through the broker `https://api.openworker.com/v1/auth/callback` (`cloud.py:97`), which "bounces the browser to our actual loopback port" carried in the `state` suffix `.{COWORKER_PORT}` (`cloud.py:80-92`). So the final hop is `127.0.0.1:{port}/auth/callback?code&state` in **the phone's** browser, which reaches the phone, not the server. The bounce code is in the hosted broker, not in this repo, so the exact target is inferred from the docstring. Workaround in section 2.9. |
| **(b3) Managed one-click connect** `POST /v1/connectors/{name}/connect-managed` (`app.py:2096`) | Slack relay, GitHub App, HubSpot, Outlook, Notion, Attio (Gmail, Calendar and Drive are `managed_paused`). Needs (b2) first. | **Conditional, P2 spike.** | Returns `{ok, authorize_url, app_state}` (`cloud.py:439-444`) and also opens it on the host (`app.py:2138`). The completion is the broker page **form-POSTing the tokens to** `http://127.0.0.1:{port}/oauth/callback` (`cloud.py:422`, `app.py:2212`), again the phone's loopback. Interceptable in an in-app WebView only by injected JavaScript (section 2.9). Unverified against the live broker. |
| **(c) Not an OAuth flow, no browser** | Everything else in scope: lists, toggles, allow-lists, accounts, defaults, tools, trust, web search, browser state. | **Yes.** | Plain REST. |

Two facts that make the callbacks harmless to expose: all three callbacks are in `tokenless_paths` (`app.py:241-248`), so they accept requests without `X-OpenWorker-Token`, and the MCP callback only resolves a flow whose `state` matches (`mcp/oauth.py:197-214`).

**Practical conclusion.** On a standalone server the phone can do everything except the sign-in ceremonies. A user who wants Granola, Jira MCP or a custom OAuth MCP server completes that one sign-in once on the server host (desktop, or a browser on the host); the tokens live in the server's secret store, and from then on the phone sees `status: connected` and can test, toggle tools and revoke trust.

## 1. What this is (user terms)

In the desktop app, the account row opens **Connectors** (`integrations.nav_title`). One page lists connected apps first, then available ones, then a **Custom · MCP** group. Opening a row shows a detail page: accounts, a default account, which tools the agent may use, who may message the agent (Slack/Telegram), and a health line. **Settings** holds a Web search section (provider, key, "fetch through the provider"). **Settings > Account** has "Sign in to OpenWorker Cloud", which unlocks one-click connect, the coworker gallery, a broker view (connections, subscriptions, people, configurations) and cloud machines. The browser tool is an agent tool (headed Playwright Chromium on the server); `/v1/browser/*` exposes its state, but **no desktop component renders it** (the exports `getBrowserState`, `takeBrowserScreenshot`, `closeBrowser` at `api.ts:1166-1179` have no caller outside `api.ts`).

On mobile this section is a **manage-and-observe** surface: see what is connected, change what agents may do with it, answer "connect X" requests with a form, review MCP tools and trust, set web search. Sign-in ceremonies stay on the host (section 0).

## 2. Mobile screens

### Screen: Connectors list
- **Entry points & navigation:** Settings tab > Connectors; the `connector_requested` card (`connector_requested` WS event, section 03) deep-links to the matching detail screen; a Sources/Channels row (`sources-channels.spec.ts`) deep-links to a chat connector.
- **Layout (mobile, top to bottom):** search field (typeahead over `title`, `blurb`, `aliases`), a "Needs attention" strip (any connector with `unauthorized.length>0`, a Slack/GitHub health problem, or an MCP server in `error`/`needs_auth`), **Connected** group (logo from `logo`/`brand_color`, title, `account`, a mode badge from `mode`: relay / mcp / manual), **Available** group (`available:true`, not connected), **Coming soon** (`available:false`), **Custom MCP** group (section Screen: MCP servers). Pull to refresh. If `experimental` connectors are hidden the list simply omits them.
- **Data loaded:** `GET /v1/connectors` (`app.py:1585`, `manager.py:2629`, `connectors/setup.py:54`) → `{connectors:[{name,title,icon,blurb,about,access[],auth,two_way,channels,available,brand_color,logo,aliases,mcp,fields[],instructions[],connected,account,enabled,allowed_users[],allowed_user_names{},approval_owner_ids[],approval_owner_names{},tools[],experimental,risk_notice,managed,managed_paused,managed_profile,mode, recent[],unauthorized[], workspaces[],accounts[],filters,portals[],hidden_fields[],installations[]}]}`. The last group of keys is per-connector (Slack `workspaces`, GitHub `installations`, Gmail/Calendar `accounts` + Gmail `filters`, HubSpot `portals` + `hidden_fields`, generic multi-account `accounts` when the descriptor has `account_field`). Types: `api.ts:893-937`. `GET /v1/mcp` (Screen: MCP servers) is loaded in parallel.
- **Actions:** tap row → detail; tap an available row → Add-connection sheet; pull to refresh → refetch.
- **States:** loading skeleton; empty "no connectors" is impossible (the catalog is static); error banner on network failure (the endpoint has no `{ok:false}` form); offline: show the last cached list read-only.
- **Desktop parity:** `ConnectorsList.tsx`, `ConnectorsSection.tsx`, e2e `connectors-list.spec.ts`, `connectors-across.spec.ts`. Mobile drops the two-pane layout for a single list.
- **Copy:** `integrations.connectors_title`, `integrations.connectors_sub` (`en.json:861-862`), `integrations.nav_title`.

### Screen: Add connection sheet (field-based connect)
- **Entry points & navigation:** Available row; "Connect" on a `connector_requested` card; "Add account" on a multi-account detail page.
- **Layout (mobile, top to bottom):** header (logo, title, `blurb`), optional About paragraph (`about`) and Access bullets (`access[]`) from the pre-connect page (`available-detail.spec.ts`), numbered `instructions[]`, one input per `fields[]` entry (`secret:true` → password input with show/hide and paste button, `help` as caption, `placeholder`, `required` asterisk), the **risk notice** with a mandatory checkbox when `experimental:true` (`risk_notice`), primary button "Connect". If `managed && !managed_paused`, a secondary "One-click via OpenWorker Cloud" row with the state from Screen: Cloud account; if `managed_paused`, a disabled row with a "Coming soon" badge (`google-paused.spec.ts`). If `mcp:true`, a "Sign in in browser" row that is **disabled on mobile** with the text "Do this once on the server" (class b1).
- **Data loaded:** the connector row from the cached `GET /v1/connectors`.
- **Actions:** Connect → `POST /v1/connectors/{name}/connect` body `{fields:{<key>:<value>}, acknowledge_risk?:true}` (`app.py:1601-1614`) → `{ok:true, account}` or `{ok:false,error}`. On success refetch `/v1/connectors` and open the detail page. Typical errors surfaced verbatim from the validator: invalid bot token, `unknown or unavailable connector`, `experimental connectors are disabled`, `risk acknowledgment required` (`setup.py:315-323`). The token is validated server-side with a live vendor call, so allow 15 s of spinner (`descriptors.py:97-117` use `timeout=15`).
- **States:** loading spinner on the button; inline error under the form; field values never persisted on the phone and cleared on dismiss. Use the keyboard "password" content type so keychains offer the value.
- **Desktop parity:** `AddConnectionModal.tsx` (e2e `connector-page.spec.ts`, `available-detail.spec.ts`). Mobile adds paste-from-clipboard and QR scan for tokens (optional). Gmail/Calendar/Drive manual connect asks for a short-lived OAuth **access token** only (`descriptors.py:551-562`), which expires in about an hour; show an honest note, and prefer "connect on the server host".
- **Copy:** `cloud.sign_in_oneclick` (`en.json`), connector `instructions` and `risk_notice` come from the API, `integrations.*`.

### Screen: Connector detail (generic)
- **Entry points & navigation:** list row tap.
- **Layout (mobile, top to bottom):** header (logo, title, status chip: connected / disabled / error), identity line (`account`), **Accounts** card (if `accounts[]`/`workspaces[]`/`installations[]`/`portals[]`: rows with a default marker, swipe actions "Make default" and "Disconnect"), **Tools** card (Screen: Connector tools), **People** card for `two_way` connectors (Screen: Allowed people), **Health** row for Slack and GitHub, **Danger zone** ("Disconnect").
- **Data loaded:** the row from `GET /v1/connectors`; Slack health `GET /v1/connectors/slack/status` (`app.py:1856`, `manager.py:7189`); GitHub health `GET /v1/connectors/github/status` (`app.py:1868`, `manager.py:7248`); both three-layer: relay socket, cloud sign-in, per-team/per-installation tokens (`api.ts:3597-3660` for the shapes).
- **Actions:**
  - Disconnect (whole connector) → `POST /v1/connectors/{name}/disconnect` (`app.py:1836`): best-effort cloud metadata flip, then local delete, then listener reload. Confirm sheet first. Returns `{ok}`.
  - Per account: generic `POST /v1/connectors/{name}/accounts/{account_id}/disconnect` and `.../default` (`app.py:1954`, `:1973`; `{ok:false,error:"not a multi-account connector"}` if the descriptor has no `account_field`). Specific routes exist for Gmail (`/accounts/{email}/disconnect|default`, `app.py:1873`, `:1889`), Calendar (`:1909`, `:1928`), HubSpot (`/portals/{hub_id}/disconnect|default`, `:1934`, `:1948`), Slack (`/workspaces/{team_id}/disconnect`, `:1850`) and GitHub (`/installations/{installation_id}/disconnect`, `:1861`). The mobile client should call the specific route when one exists, because the specific routes also do the cloud-metadata cleanup for those families.
  - Revoke at the broker (managed grants) → `POST /v1/cloud/connections/{name}/revoke` (`app.py:1777`) → `{ok:true,revoked}`; only offered when `managed_profile`.
- **States:** disabled connectors show a muted header; `enabled` is `profile.enabled && connected`; read-only banner if offline.
- **Desktop parity:** `ConnectorGlance.tsx`, `AccountsDetail.tsx`, e2e `accounts-page.spec.ts`, `connector-page.spec.ts`, `slack-health.spec.ts`.
- **Copy:** `cloud.*`, `integrations.*`; health strings from `en.json` under the Slack/GitHub detail sections.

### Screen: Connector tools (enable toggles)
- **Entry points & navigation:** the Tools card on the detail page (collapsed "Tools (n of m on)").
- **Layout (mobile, top to bottom):** two groups, Read and Write (`kind`), each tool a row: `label`, `description` (expandable), a switch bound to `enabled`, an "asks first" badge when `requires_approval`.
- **Data loaded:** `tools[]` inside `GET /v1/connectors` (`{name,label,kind,description,enabled,requires_approval}`, `api.ts:1034-1041`).
- **Actions:** toggle → `PATCH /v1/connectors/{name}/tools` body `{enabled:{<tool>:bool,...}}` (`app.py:2415`) → `{ok,tools}` or `{ok:false,error:"enabled map required"|"unknown connector"}`. Debounce and send only the changed keys; roll the switch back on error.
- **States:** optimistic toggle with rollback.
- **Desktop parity:** `ToolsDisclosure.tsx`, test `ToolsDisclosure.test.tsx`.
- **Copy:** tool labels and descriptions come from the API.

### Screen: Allowed people, approval owners and parked senders (Slack, Telegram, any `two_way`)
- **Entry points & navigation:** People card on the detail page; a badge on the list row when `unauthorized[]` is non-empty.
- **Layout (mobile, top to bottom):** "Allowed" chips (`allowed_users` with `allowed_user_names` as the label; for Slack managed relay, one list per workspace in `workspaces[].allowed_users`), "Approval owners" chips (`approval_owner_ids`, manual Slack/Telegram only), "Recent senders" (`recent[]`, each flagged `authorized`) with an "Allow" button, **Needs review** list (`unauthorized[]`: parked message preview, sender, three actions).
- **Data loaded:** the row from `/v1/connectors`; Slack people picker: `GET /v1/connectors/slack/workspaces/{team_id}/directory?q&limit=25` (`app.py:2434`; `team_id` of `default` means the manual Socket-Mode workspace) and `GET .../channels?q&limit=25` (`app.py:2446`), both cached locally on the server.
- **Actions:**
  - Allow → `POST /v1/connectors/{name}/allow` `{user_id, team_id?, name?}` (`app.py:2422`).
  - Remove → `POST /v1/connectors/{name}/disallow` `{user_id, team_id?}` (`app.py:2458`).
  - Add / remove approval owner → `POST /v1/connectors/slack/approval-owners/add|remove` and `/telegram/approval-owners/add|remove` (`app.py:2464-2486`) with `{user_id, name?}`.
  - Parked message → `POST /v1/connectors/{name}/unauthorized/{item_id}` `{action:"dismiss"|"allow"|"allow_deliver"}` (`app.py:1992`, `manager.py:7448`); an unknown item returns `{ok:false,error:"unknown item"}` (another viewer already resolved it: refresh). `allow_deliver` re-injects the message through the normal inbound path, so confirm first.
- **States:** empty ("nobody is allowed yet; messages will wait here"), picker loading, directory error (`{ok:false}`).
- **Desktop parity:** `SlackDetail.tsx`, e2e `slack-directory.spec.ts`, `slack-workspaces.spec.ts`, `slack-howitworks.spec.ts`. Mobile uses a bottom-sheet picker with search-as-you-type.
- **Copy:** Slack section keys in `en.json`.

### Screen: Gmail / Google Calendar detail
- **Layout:** Accounts list (email rows, default star, swipe to disconnect), Gmail only: **Never show agents** editor with two token lists, `senders` and `labels`, and counts.
- **Data loaded:** `accounts[]`, `account`, `filters` from `/v1/connectors` (`setup.py:117-145`).
- **Actions:** Make default → `POST /v1/connectors/gmail/accounts/{email}/default` or `.../google_calendar/accounts/{email}/default`; Disconnect → the matching `/disconnect`; Save filters → `PATCH /v1/connectors/gmail/filters` `{senders?:string[],labels?:string[]}` (`app.py:1895`; non-list → `{ok:false,error:"senders must be a list"}`). **Add account** is the field form (access token) or, when Cloud is signed in and not paused, one-click (P2 spike); `managed_paused` is true for both today (`descriptors.py:566`).
- **Desktop parity:** `GmailDetail.tsx`, `CalendarDetail.tsx`, e2e `gmail-page.spec.ts`, `gcal-page.spec.ts`, `google-paused.spec.ts`.

### Screen: GitHub detail
- **Layout:** header with health (Screen: Connector detail), **Installations** (managed relay: one row per App installation, each with its own sender allow-list `installations[].allowed_users`), manual PAT row, **Configurations** glance (cloud: rows from `GET /v1/cloud/configurations?connector=github`, add/edit/delete).
- **Actions:** Disconnect installation → `POST /v1/connectors/github/installations/{installation_id}/disconnect` (`app.py:1861`); configurations → `POST /v1/cloud/configurations`, `POST /v1/cloud/configurations/{id}/edit`, `DELETE /v1/cloud/configurations/{id}` (`app.py:1761-1773`). Configurations need the server to be signed in to Cloud; otherwise the proxy returns `401 {"error":"not signed in"}` (`cloud.py:911-912`) and the section is hidden.
- **Desktop parity:** `GithubDetail.tsx`, `ConfigurationsSection.tsx`, e2e `github-page.spec.ts`.

### Screen: HubSpot detail
- **Layout:** Portals list (default marker, disconnect), **Hidden fields** editor (property names stripped from every record agents read; "model-facing policy, not a human ACL", `app.py:1983`).
- **Actions:** `POST /v1/connectors/hubspot/portals/{hub_id}/default|disconnect`; `PATCH /v1/connectors/hubspot/hidden-fields` `{hidden_fields:string[]}` (`app.py:1981`; non-list → `{ok:false,error:"hidden_fields must be a list"}`).
- **Desktop parity:** `HubSpotDetail.tsx`, e2e `hubspot-page.spec.ts`.

### Screen: MCP servers (list + detail)
- **Entry points & navigation:** Connectors list, "Custom · MCP" group.
- **Layout (mobile, top to bottom):** rows: name, transport (`http`|`stdio`), a status chip, `tool_count`, "tested N min ago" (`last_test_at`), `last_error` under the row. Status values: `connected`, `configured`, `disabled`, `error`, and for `auth:"oauth"` servers `needs_auth`, `authorizing` (`manager.py:2310-2366`). Detail page: **Tools** (checkbox review, Screen below), **Trust**, **Configuration** summary (redacted `config`), Test, Reload, Sign out, Remove.
- **Data loaded:** `GET /v1/mcp` (`app.py:1486`) → `{servers:[{name,enabled,transport,requires_approval,auth,status,auth_hint,last_test_at,last_error,tool_count,config}]}` (`api.ts:694-710`). `config` is passed through `_redact` (`manager.py:2362`), so header and env values are masked; editing them means retyping. MCP-backed connectors (Jira/Monday/Granola style, `descriptor.mcp_url`) are **filtered out** of this list and shown only on the Connectors page (`manager.py:2318-2323`).
- **Actions:**
  - Test / connect → `POST /v1/mcp/{name}/connect` (`app.py:1529`) returns `{ok:true,started:true}` immediately; poll `GET /v1/mcp` every 1.5 s until `status` leaves `authorizing`. For **non-OAuth** servers (static URL, bearer header, stdio) this is the normal test. For `auth:"oauth"` servers this is class (b1): the app shows "Needs sign-in on the server" and does not start it.
  - Enable / disable, edit, require approval → `PATCH /v1/mcp/{name}` body = partial config (`app.py:1498`, `manager.py:2478`) → `{ok,name}`.
  - Remove → `DELETE /v1/mcp/{name}` (`app.py:1502`): also drops the live connection, OAuth tokens and **every trust rule scoped to `mcp__{name}__`** (`manager.py:2482-2518`). Confirm sheet that says so.
  - Reload → `POST /v1/mcp/reload` (`app.py:1580`): drops live connections so new sessions reconnect (`{ok:true}`).
  - Sign out → `POST /v1/mcp/{name}/signout` (`app.py:1539`) → `{ok,had_tokens}`: safe from a phone; it removes access.
- **States:** `authorizing` spinner; `error` red with `last_error` (stderr tail included); `auth_hint:true` means an anonymous probe got 401/403, so show "Needs sign-in on the server".
- **Desktop parity:** `CustomMcp.tsx` (e2e `mcp-connectors.spec.ts`, `mcp-add-test.spec.ts`, `mcp-oauth.spec.ts`; tests `CustomMcp.test.tsx`).
- **Copy:** `en.json:2075-2090` (`status_*`, `tool_count_*`, `tested_rel`, `group_custom`), `integrations.mcp_title`, `integrations.mcp_sub`.

### Screen: Add MCP server (P2)
- **Layout:** two tabs as on the desktop, **Remote URL** (name, `https://` URL) and **JSON** (paste a `{name: config}` map, `en.json:2084-2089`). Presets list (`MCP_PRESETS`, `CustomMcp.tsx:43`; only Granola, an OAuth preset, so show it disabled).
- **Actions:** Add & test → `POST /v1/mcp` `{name, config}` (`app.py:1490`; missing either → `{ok:false,error:"name and config required"}`), then `POST /v1/mcp/{name}/connect` and poll. Remote URL adds `{type:"http", url}` (`CustomMcp.tsx:290`).
- **Security note (stdio):** a `{command,args,env}` entry makes the **server host run an arbitrary program**. The same token already allows shell tools through sessions, so this adds no new privilege, but the app should warn ("runs a program on the server") and keep stdio behind an "Advanced" toggle.
- **Desktop parity:** `CustomMcp.tsx` (JSON tab and URL tab).

### Screen: MCP tool review and trust
- **Layout:** list of the server's tools with checkboxes (the `include_tools` allow-list: an unchecked tool is never registered into a session, `CustomMcp.tsx:403-487`), then **Trusted tools** (standing "don't ask" rules) with a revoke button each, plus a banner when `legacy_dont_ask` is true ("this server asks for nothing; convert to per-tool trust").
- **Data loaded:** `GET /v1/mcp/{name}/tools` (`app.py:1510`) → `{name,ok,tools:[{name,description}],error?}`: it **connects the server** to list tools, so it can be slow and can fail; `GET /v1/mcp/{name}/trust` (`app.py:1517`) → `{ok,tools[],legacy_dont_ask}`.
- **Actions:** save selection → `PATCH /v1/mcp/{name}` `{include_tools:[...]}`; revoke → `DELETE /v1/mcp/{name}/trust/{tool}` (`app.py:1521`) → `{ok:true}`; convert → `POST /v1/mcp/{name}/trust/convert` (`app.py:1525`) → `{ok,trusted[]}` (creates one rule per currently listed tool and removes the server-wide flag, so confirm).
- **Desktop parity:** `ToolReview.tsx` (connect-time review ceremony), `CustomMcp.tsx` detail page.

### Screen: Cloud account (the server's sign-in)
- **Entry points & navigation:** Settings > Account (also reached from any "Sign in to OpenWorker Cloud first" prompt).
- **Layout:** a banner that states the truth: **"This signs the server in, not you."** Then status (signed-out / signed-in as `account`), Sign in / Sign out button, a **Telemetry** toggle, and the optional sections that only exist when signed in: Gallery (section 04 owns it), Cloud machines (section 07), Broker views (below).
- **Data loaded:** `GET /v1/cloud/status` (`app.py:2004`) → `{signed_in,account,user_id,telemetry_enabled}`. Never errors (it reads the local secret store).
- **Actions:**
  - Sign in → `POST /v1/cloud/login` → `{ok,authorize_url}` (class b2, section 2.9). **Not on mobile in v1.** The button explains "sign in on the server host" and offers the spike path only in a later phase.
  - Sign out → `POST /v1/cloud/logout` (`app.py:2036`) → `{ok:true,signed_in:false}`. Safe, P1, with a confirm: it also disables managed grants that depend on the session.
  - Telemetry → `POST /v1/cloud/telemetry` `{enabled}` (`app.py:2013`) → `{ok,telemetry_enabled}`. It is a server-local preference.
- **Desktop parity:** `CloudSignIn.tsx` (`api.ts:958-1020`), e2e `cloud.spec.ts`, `cloud-signin-placement.spec.ts`, `cloud-status-pending.spec.ts`. The desktop polls `/v1/cloud/status` every 0.5 s for 20 s then 2 s until `signed_in` (`api.ts:976`); the mobile client should do the same after any sign-in.
- **Copy:** `cloud.sign_in`, `cloud.sign_in_first`, `cloud.sign_in_oneclick`, `cloud_brokered` (`en.json:655`), `cloud.check_browser`.

### Screen: Cloud broker views (P2, RO plus remove)
Signed-in servers only. Every route is a thin proxy that adds the server's cloud bearer token and returns the broker's status and JSON; signed out gives `401 {"error":"not signed in"}`, unreachable gives `502 {"error":"cloud unreachable"}` (`app.py:1715-1721`, `cloud.py:899-935`).
- **Layout:** Connections (each with holders and a default machine), Subscriptions (per connector), People, Configurations.
- **Actions:** `GET /v1/cloud/connections`, `POST /v1/cloud/connections/{id}/delegate|default-machine`, `DELETE /v1/cloud/connections/{id}/holders/{machine_id}`, `GET|POST /v1/cloud/subscriptions[/remove]`, `GET|POST /v1/cloud/people[/remove]`, `GET|POST /v1/cloud/configurations`, `POST .../{id}/edit`, `DELETE .../{id}` (`app.py:1723-1775`). The delegate, default-machine and holders routes are machine handoff controls (relation to section 07); only the read views and the removals make sense on a phone.
- **Desktop parity:** `RemoteConnectorsPanel.tsx`, e2e `remote-connectors.spec.ts`.

### Screen: Web search and fetch (settings)
- **Layout:** provider list (radio): name, `display_name`, key state ("key in store", "key from env `VAR`", "no key"), "Get a key" link (`key_url`); for a provider with `key_mode` other than none, a "Test and save key" field; a switch "Fetch pages through the search service" enabled only when the active provider `supports_fetch`.
- **Data loaded:** `GET /v1/web-search` (`app.py:2520`, `manager.py:4489`) → `{provider,fetch_via_provider,providers:[{name,display_name,key_mode,key_url,has_key,key_source,key_env,supports_fetch}]}`. Keys are never returned. `DuckDuckGo` is the keyless default (first in registry order).
- **Actions:** choose provider → `POST /v1/web-search {provider}`; a provider that needs a key and has none gives `400 {ok:false,error:"<name> needs an API key before it can be chosen. Add one first."}`. Save key → `PUT /v1/web-search/keys/{name} {api_key}` (does one live search to verify; `400` with the vendor error on failure); remove key → `DELETE /v1/web-search/keys/{name}` (falls back to DuckDuckGo if that was the active provider); fetch switch → `POST /v1/web-search/fetch-via-provider {enabled}`. All return the refreshed `GET` shape on success (`app.py:2530-2551`, `manager.py:4526-4600`). Changing the provider **forgets existing search grants** (`manager.py:4546`), so tell the user.
- **Desktop parity:** `api.ts:1321-1375` (`getWebSearch`, `setWebSearchProvider`, `setWebSearchKey`, `clearWebSearchKey`, `setFetchViaProvider`). Mobile: the key is typed once, sent over TLS, and not kept on the phone.

### Screen: Agent browser viewer (new, no desktop equivalent, P2)
- **Entry points & navigation:** a "Watch browser" chip on a running session whose tool calls include `browser_*`; also Settings > Browser.
- **Layout:** header (`title`, `url`, `status`), the screenshot (a `data:image/png;base64` URL), `last_action` / `last_result` / `last_error` line, buttons **Refresh screenshot** and **Close browser**.
- **Data loaded:** `GET /v1/browser/state` (`app.py:2507`, `connectors/browser_automation.py:231`) → `{open,url,title,status,last_action,last_result,last_error,screenshot_data_url,updated_at,controls[]}`. `screenshot_data_url` is only filled after a screenshot has been taken. Poll every 2 s while the screen is visible; there is no push.
- **Actions:** Refresh → `POST /v1/browser/screenshot` (`app.py:2511`) → the same state plus `{ok:true}`, or `{error}` (no page open, or Playwright not installed, `browser_automation.py:170-173`); Close → `POST /v1/browser/close` (`app.py:2515`) → `{ok}`.
- **Risks (precise):** the controller launches Chromium with `headless=False` (`browser_automation.py:185`), so a headless Docker server needs Xvfb or the tool fails with the setup error. The screenshot is a 1280x900 PNG in JSON (hundreds of KB): use it on Wi-Fi and show size. `controls[]` is not used by any UI; ignore it. Parity note: this is a **new** screen. The desktop has the API but never renders it, so do not claim desktop parity.

### 2.9 The two spike paths (conditional, P2, not v1)
These make class (b2) and (b3) work **without a server change**, by moving the redirect handling into the phone. Both depend on a broker that this repo does not contain, so they must be tested against the live broker before being promised.
1. **Cloud sign-in via in-app WebView.** Call `POST /v1/cloud/login`, open `authorize_url` in `react-native-webview`. Intercept the navigation to `http://127.0.0.1:<port>/auth/callback?code=...&state=...` (`onShouldStartLoadWithRequest`), cancel it, and call `GET {serverUrl}/auth/callback?code=&state=` natively. `/auth/callback` is tokenless (`app.py:241-248`), and `complete_login` looks the `state` up in `_pending_logins` and exchanges the code with the broker's redirect URI (`cloud.py:116-147`), so the server completes the sign-in itself. Poll `/v1/cloud/status`. **Risk:** Auth0 social connections (Google) refuse embedded WebViews (`disallowed_useragent`), and iOS `ASWebAuthenticationSession` and Android Custom Tabs cannot intercept an `http://127.0.0.1` redirect. Test with the account types the target users have.
2. **Managed connect via injected JavaScript.** Call `POST /v1/connectors/{name}/connect-managed` `{access?,flow?}`, open `authorize_url` in the WebView, and hook the broker's final page: override `HTMLFormElement.prototype.submit` and the `submit` event, capture the form fields (`app_state`, `connector`, `access_token`, `connection_id`, `team_id`, `installation_id`, `error`... as read at `app.py:2212-2400`), then send them natively as `POST {serverUrl}/oauth/callback` (`application/x-www-form-urlencoded`, tokenless). `WKWebView` does not expose POST bodies to the navigation delegate, so JavaScript injection is the only option. The tokens pass through the phone's memory, so never log them. Fragile (depends on the broker's page markup).
3. **Alternative for both:** a tiny loopback listener inside the app on the same port as the server's `COWORKER_PORT` (default 8765). It works only in the foreground on Android and is unreliable on iOS (the app is suspended while Safari is frontmost).

Neither path helps MCP OAuth (class b1): the authorize URL is never exposed.

## 3. Route disposition (EVERY route in scope)

Phase: P0 = MVP, P1 = next, P2 = later, X = cannot work remotely without server changes.

| Method | Path | Mobile use (screen → action) or "Not on mobile: reason" | Phase |
|---|---|---|---|
| GET | `/v1/connectors` (`app.py:1585`) | Connectors list and every detail page; also the `connector_requested` card | P1 |
| POST | `/v1/connectors/{name}/connect` (`:1601`) | Add connection sheet → field-based connect (class a) | P1 |
| POST | `/v1/connectors/{name}/mcp-connect` (`:1616`) | Not on mobile: MCP OAuth opens a browser on the host and the redirect is `127.0.0.1` (class b1). Show "sign in on the server" | X |
| GET | `/v1/connectors/{name}/handoff-info` (`:1629`) | Not on mobile: machine handoff, relation to section 07 (machines) | P2 |
| POST | `/v1/connectors/{name}/delegate` (`:1639`) | Not on mobile: handoff step that mints a machine credential at the broker; needs a target machine `seal_pubkey` and cloud sign-in | P2 |
| POST | `/v1/connectors/{name}/handoff-sealed` (`:1795`) | Not on mobile: seals a profile to a machine's key (needs the client to hold that key and do the relay); desktop-only ceremony | X |
| POST | `/v1/connectors/{name}/forget-local` (`:1827`) | Not on mobile: only the last step of a handoff (deletes local profiles without telling the broker); dangerous alone | P2 |
| POST | `/v1/connectors/{name}/disconnect` (`:1836`) | Connector detail → Disconnect | P1 |
| POST | `/v1/connectors/slack/workspaces/{team_id}/disconnect` (`:1850`) | Slack detail → swipe workspace → Disconnect | P1 |
| GET | `/v1/connectors/slack/status` (`:1856`) | Slack detail → health row | P1 |
| POST | `/v1/connectors/github/installations/{installation_id}/disconnect` (`:1861`) | GitHub detail → installation → Disconnect | P1 |
| GET | `/v1/connectors/github/status` (`:1868`) | GitHub detail → health row | P1 |
| POST | `/v1/connectors/gmail/accounts/{email}/disconnect` (`:1873`) | Gmail detail → account → Disconnect | P1 |
| POST | `/v1/connectors/gmail/accounts/{email}/default` (`:1889`) | Gmail detail → Make default | P1 |
| PATCH | `/v1/connectors/gmail/filters` (`:1895`) | Gmail detail → Never show agents → Save | P1 |
| POST | `/v1/connectors/google_calendar/accounts/{email}/disconnect` (`:1909`) | Calendar detail → account → Disconnect | P1 |
| POST | `/v1/connectors/google_calendar/accounts/{email}/default` (`:1928`) | Calendar detail → Make default | P1 |
| POST | `/v1/connectors/hubspot/portals/{hub_id}/disconnect` (`:1934`) | HubSpot detail → portal → Disconnect | P1 |
| POST | `/v1/connectors/hubspot/portals/{hub_id}/default` (`:1948`) | HubSpot detail → Make default | P1 |
| POST | `/v1/connectors/{name}/accounts/{account_id}/disconnect` (`:1954`) | Generic account detail → Disconnect | P1 |
| POST | `/v1/connectors/{name}/accounts/{account_id}/default` (`:1973`) | Generic account detail → Make default | P1 |
| PATCH | `/v1/connectors/hubspot/hidden-fields` (`:1981`) | HubSpot detail → Hidden fields → Save | P1 |
| POST | `/v1/connectors/{name}/unauthorized/{item_id}` (`:1992`) | People card → Needs review → dismiss / allow / allow and deliver | P1 |
| POST | `/v1/connectors/{name}/connect-managed` (`:2096`) | Add connection sheet → "One-click via Cloud": returns `authorize_url` but the completion is a form-POST to `127.0.0.1`; only via the WebView spike (section 2.9). Otherwise "do it on the server" | P2 (spike) |
| PATCH | `/v1/connectors/{name}/tools` (`:2415`) | Connector tools → toggle | P1 |
| POST | `/v1/connectors/{name}/allow` (`:2422`) | People card → Allow (also from "Recent senders") | P1 |
| GET | `/v1/connectors/slack/workspaces/{team_id}/directory` (`:2434`) | People picker → search members | P1 |
| GET | `/v1/connectors/slack/workspaces/{team_id}/channels` (`:2446`) | Slack channel typeahead (subscriptions, section 04) | P1 |
| POST | `/v1/connectors/{name}/disallow` (`:2458`) | People card → remove chip | P1 |
| POST | `/v1/connectors/slack/approval-owners/add` (`:2464`) | Slack People card → add approval owner | P1 |
| POST | `/v1/connectors/slack/approval-owners/remove` (`:2472`) | Slack People card → remove approval owner | P1 |
| POST | `/v1/connectors/telegram/approval-owners/add` (`:2478`) | Telegram People card → add approval owner | P1 |
| POST | `/v1/connectors/telegram/approval-owners/remove` (`:2486`) | Telegram People card → remove approval owner | P1 |
| GET | `/v1/mcp` (`:1486`) | MCP servers list | P1 |
| POST | `/v1/mcp` (`:1490`) | Add MCP server (remote URL or JSON) | P2 |
| PATCH | `/v1/mcp/{name}` (`:1498`) | MCP detail → enable/disable, approval flag, `include_tools`, edit | P2 |
| DELETE | `/v1/mcp/{name}` (`:1502`) | MCP detail → Remove (also deletes tokens and trust rules) | P2 |
| POST | `/v1/mcp/config/reveal` (`:1506`) | Not on mobile: runs `open -R` / Explorer / `xdg-open` on the **server host's** screen (`manager.py:2520-2555`). Desktop-only | X |
| GET | `/v1/mcp/{name}/tools` (`:1510`) | MCP tool review (connects the server to list) | P1 |
| GET | `/v1/mcp/{name}/trust` (`:1517`) | MCP trust list | P1 |
| DELETE | `/v1/mcp/{name}/trust/{tool}` (`:1521`) | MCP trust → revoke | P1 |
| POST | `/v1/mcp/{name}/trust/convert` (`:1525`) | MCP trust → convert legacy "don't ask" flag | P2 |
| POST | `/v1/mcp/{name}/connect` (`:1529`) | MCP detail → Test, for non-OAuth servers; for `auth:"oauth"` servers see class b1 | P1 (non-OAuth) / X (OAuth sign-in) |
| POST | `/v1/mcp/{name}/signout` (`:1539`) | MCP detail → Sign out | P1 |
| GET | `/mcp/oauth/callback` (`:1543`) | Not called by the app: browser landing page on the **server's loopback**; resolves the single pending flow only if `state` matches (`mcp/oauth.py:197-214`). Useless from a phone because the authorize URL is not exposed | X |
| POST | `/v1/mcp/reload` (`:1580`) | MCP list → Reload | P1 |
| GET | `/v1/cloud/status` (`:2004`) | Cloud account → status | P1 |
| POST | `/v1/cloud/telemetry` (`:2013`) | Cloud account → telemetry toggle | P2 |
| POST | `/v1/cloud/login` (`:2023`) | Cloud account → Sign in: returns `authorize_url` but the redirect ends on `127.0.0.1` (class b2); WebView spike only | P2 (spike) |
| POST | `/v1/cloud/logout` (`:2036`) | Cloud account → Sign out | P1 |
| GET | `/auth/callback` (`:2042`) | Not called by the app directly, except as the WebView spike's native forward (section 2.9). Server-side landing for cloud sign-in; completes `complete_login` and restores managed connections in the background | P2 (spike) |
| POST | `/oauth/callback` (`:2212`) | Same: the broker page form-POSTs managed tokens here (`app_state`, `connector`, `access_token`, ...). Only the JS-injection spike (section 2.9) can reach it | P2 (spike) |
| GET | `/v1/cloud/connections` (`:1723`) | Broker views → Connections (RO) | P2 |
| POST | `/v1/cloud/connections/{connection_id}/delegate` (`:1727`) | Not on mobile: machine handoff (section 07) | P2 |
| POST | `/v1/cloud/connections/{connection_id}/default-machine` (`:1731`) | Not on mobile: machine handoff (section 07) | P2 |
| DELETE | `/v1/cloud/connections/{connection_id}/holders/{machine_id}` (`:1735`) | Not on mobile: machine handoff (section 07) | P2 |
| GET | `/v1/cloud/subscriptions` (`:1739`) | Broker views → Subscriptions (RO) | P2 |
| POST | `/v1/cloud/subscriptions/remove` (`:1743`) | Broker views → remove subscription | P2 |
| GET | `/v1/cloud/people` (`:1747`) | Broker views → People (RO) | P2 |
| POST | `/v1/cloud/people` (`:1752`) | Broker views → add person | P2 |
| POST | `/v1/cloud/people/remove` (`:1756`) | Broker views → remove person | P2 |
| GET | `/v1/cloud/configurations` (`:1761`) | GitHub detail → Configurations | P2 |
| POST | `/v1/cloud/configurations` (`:1765`) | GitHub detail → add configuration | P2 |
| POST | `/v1/cloud/configurations/{config_id}/edit` (`:1769`) | GitHub detail → edit configuration | P2 |
| DELETE | `/v1/cloud/configurations/{config_id}` (`:1773`) | GitHub detail → delete configuration | P2 |
| POST | `/v1/cloud/connections/{name}/revoke` (`:1777`) | Connector detail → revoke managed grant at the broker | P2 |
| GET | `/v1/cloud/gallery` (`:671`) | Coworker gallery list; owned by section 04 (personas). Needs the server signed in | P2 |
| GET | `/v1/cloud/gallery/{slug}` (`:659`) | Gallery detail; owned by section 04 | P2 |
| GET | `/v1/cloud/machines` (`cloudproxy.py:116`) | Cloud machines list; owned by section 07 (machines). Needs the server signed in; returns `{session,machines}` with `session` in `signed_out|expired|unreachable|ok` | P2 |
| PATCH, DELETE | `/v1/cloud/machines/{machine_id}` (`cloudproxy.py:136`) | Section 07: rename or remove a cloud machine | P2 |
| GET | `/v1/cloud/machines/{machine_id}/sessions` (`cloudproxy.py:140`) | Section 07 | P2 |
| GET | `/v1/cloud/machines/{machine_id}/sessions/{session_id}/messages` (`cloudproxy.py:144`) | Section 07 | P2 |
| GET, DELETE | `/v1/cloud/machines/{machine_id}/secrets` (`cloudproxy.py:152`) | Section 07: deployed-secret list or wipe | P2 |
| POST | `/v1/cloud/machines/{machine_id}/secrets` (`cloudproxy.py:156`) | Not on mobile: names resolve from the server wallet and are sealed on the server; wallet-send is a host-side admin action | X |
| POST | `/v1/cloud/machines/{machine_id}/connectors/{name}/connect-sealed` (`cloudproxy.py:211`) | Not on mobile: the body must be sealed to the machine's pinned key by the client (`seal.ts`); a phone would need an in-app libsodium sealed box. Possible later, section 07 | P2 |
| GET, POST, PUT, PATCH, DELETE | `/v1/cloud/machines/{machine_id}/p/{path:path}` (`cloudproxy.py:221`) | Section 07: tunnels every `/v1/*` route of a cloud machine through the server | P2 |
| WEBSOCKET | `/ws/cloud/machines/{machine_id}/p/{path:path}` (`cloudproxy.py:228`) | Section 07: bridged session socket to a cloud machine | P2 |
| GET | `/v1/web-search` (`:2520`) | Web search settings → load | P1 |
| POST | `/v1/web-search` (`:2530`) | Web search settings → choose provider | P1 |
| PUT | `/v1/web-search/keys/{name}` (`:2537`) | Web search settings → Test and save key | P1 |
| DELETE | `/v1/web-search/keys/{name}` (`:2543`) | Web search settings → remove key | P1 |
| POST | `/v1/web-search/fetch-via-provider` (`:2547`) | Web search settings → fetch switch | P1 |
| GET | `/v1/browser/state` (`:2507`) | Agent browser viewer → poll | P2 |
| POST | `/v1/browser/screenshot` (`:2511`) | Agent browser viewer → Refresh screenshot | P2 |
| POST | `/v1/browser/close` (`:2515`) | Agent browser viewer → Close browser | P2 |

Related routes owned by other sections but needed here: `POST /v1/settings/experimental-connectors {value}` (`app.py:2715`, settings section) shows or hides experimental connectors; `GET /v1/sessions/{id}/connections` (session section) holds the per-session connector mute; `GET /v1/audit?connector=` (audit, RO) lists connector tool calls.

## 4. Desktop-only / excluded items

- **`POST /v1/mcp/config/reveal`**: opens the server's file manager on the server screen. Mobile alternative: show the redacted `config` per server (`GET /v1/mcp`), and an "Advanced" JSON editor for the same keys through `PATCH /v1/mcp/{name}`. The file path is not shown anywhere.
- **MCP OAuth sign-in and one-click MCP connectors** (`/v1/mcp/{name}/connect` for OAuth servers, `/v1/connectors/{name}/mcp-connect`, `GET /mcp/oauth/callback`): blocked by a hidden authorize URL and a fixed `127.0.0.1` redirect. Alternative: do the sign-in once on the host; the phone then manages tools, trust and sign-out.
- **Machine handoff ("Enable on another machine", "Move")** (`/handoff-info`, `/delegate`, `/handoff-sealed`, `/forget-local`, cloud `delegate|default-machine|holders`, wallet-send secrets): sealed-box ceremonies between a controller and a joined machine. They belong to the topology-B work in section 07. A phone could technically drive them only after a client-side libsodium implementation, so they are kept off v1.
- **Browser sign-in popups, `openExternal`, reveal-in-Finder** (Tauri): not applicable; replaced by the in-app WebView spike where it can work.
- **Local-only context**: desktop copy such as "your tokens stay on this computer" (`cloud_brokered`, `mcp_blurb`) is wrong on mobile: the tokens stay on the **server**. Reword those strings (it is a trust statement, so get it right).

## 5. Open questions / risks

1. **WebView sign-in spikes (section 2.9).** Decide whether the Cloud and managed flows are worth building at all for a standalone server. Cloud mostly adds the gallery, managed Slack/GitHub relay, and hosted machines, none of which a self-hosted phone user needs on day one. Recommendation: skip in v1 and v2; revisit only if users ask for one-click Slack/GitHub.
2. **Broker behaviour is unverified here.** The bounce to `127.0.0.1:{port}` and the form-POST page are in the hosted broker, outside this repo. The statements in section 0 rows b2 and b3 are inferred from `cloud.py:80-92` and `app.py:2096-2105`. A live test with a real Cloud account is required.
3. **Gmail/Calendar manual connect is a one-hour access token.** There is no refresh path in the manual profile (`descriptors.py:551-562`), and one-click is paused (`managed_paused`). Mobile should label these connectors "sign in on the server" and hide the paste form behind "Advanced".
4. **Browser tool on a headless server.** `headless=False` (`browser_automation.py:185`) fails without a display. A Dockerfile for the standalone server must install Xvfb (or the browser viewer is moot). Check before building the viewer.
5. **Every route here is guarded by the single access token**, including `PUT /v1/web-search/keys/{name}` and stdio MCP add. Any holder of the token can make the host run programs. Add a clear warning at connect time and a per-device PIN or biometric gate in the app before any "write" action in this section.
6. **No response schema**: bodies are loose `dict`s, so validate defensively. `{ok:false,error}` is returned with HTTP 200 on most routes, while the web-search routes return HTTP 400 and the broker proxies return the broker's status (401 signed out, 502 unreachable). The client needs one error normaliser covering all three.
7. **Machine-scoped calls.** `api.ts` functions take an optional `machineId` (`engineBase(machineId)`), which prefixes routes with `/v1/machines/{id}/p`. Keep a base-path abstraction so section 07 can reuse every connector call against a joined machine.
8. **Listener hot-reload side effects.** Connecting or disconnecting Slack/Telegram/GitHub restarts the in-process gateway (`app.py:1591`, `manager.refresh_gateway`): expect a short gap in inbound chat messages and avoid retry storms.
9. **Regex-derived catalog.** The per-connector auth classes in section 0 come from a regex pass over `descriptors.py`; confirm each connector's `fields[]` at runtime from `GET /v1/connectors` instead of hard-coding them.
