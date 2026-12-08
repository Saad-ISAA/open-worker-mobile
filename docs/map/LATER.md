# Later work (deferred, not in the current plan)

Items we decided to park. Each says what it is, why it was deferred, and what is needed to pick it up.
The server stays unchanged unless an item says otherwise.

## L1. Team board API with its own board token

- **What:** OpenWorker has a second, external team-board API at `/v1/board/*` (22 routes: whoami,
  spaces, items, comments, attachments, policy, pending, journal, plus writes for create, transition,
  comment, assign, status, claim, link, attach, consume and journal).
  It is separate from the session-scoped board routes the app uses (`/v1/sessions/{id}/board*`).
- **Auth is different:**
  - It skips the normal access token (`coworker/server/app.py:278-281`).
  - It needs a Bearer **board token** (`owb_…`), which carries an actor identity and a role.
  - Only an operator can mint one, on the server host: `python -m coworker.teams.cli board token mint`.
  - No REST route mints it.
- **Why deferred:** the session-scoped routes cover what a phone user needs (view the board,
  item detail, comment, transition). The external API adds cross-space views and agent-style
  actions (claim, assign, link, consume), and it needs a second credential on the phone.
- **To pick it up:**
  - A "Board access" setting where the user pastes a pre-minted token. Store it in the Keychain/Keystore, separate from the server token.
  - `GET /v1/board/whoami` to show the actor and role.
  - Then the cross-space board screens.
  - Detail is in [04-session-panels-artifacts-teams.md](04-session-panels-artifacts-teams.md) §3 (the `/v1/board/*` rows).

## L2. Sign-in for OAuth-only MCP servers, from the phone

- **Works today, with no server change and in scope now:** the phone can add, edit and remove MCP servers.
  `POST /v1/mcp {name, config}`, `PATCH /v1/mcp/{name}` and `DELETE /v1/mcp/{name}` write the server's own
  `~/.config/coworker/mcp.json` (`coworker/mcp/config.py`). The app then calls connect, tools, trust, enable and reload.
  - **Remote HTTP MCP with an API key:** `{url, headers: {"Authorization": "Bearer …"}}`. The header can hold the literal value
    (stored in plain text in mcp.json on the server), or a `${VAR}` reference that the server resolves from its env or `.env`.
  - **Local (stdio) MCP:** `{command, args, env}`. It runs **on the server**, so the command (for example `npx`, `uvx`)
    must be installed there.
- **What does not work:** servers that need `auth: "oauth"`.
  - `POST /v1/mcp/{name}/connect` opens a browser **on the server host** and waits for a redirect to
    `http://127.0.0.1:<port>/mcp/oauth/callback` (`mcp/oauth.py:43-46`).
  - The authorize URL is never returned by any route.
  - On a headless or Docker server this fails even without the phone involved.
- **Possible workaround, not planned:** the phone runs the OAuth flow itself (MCP discovery + dynamic
  client registration + PKCE, redirecting to the app) and saves the access token as a static
  `Authorization` header.
  - Problem: the server cannot refresh that token. When it expires (often within an hour), the phone has to
    refresh it and `PATCH` the config again.
  - Too fragile to ship.
- **Proper fix (a later upstream PR):** return the authorize URL from `/connect`, and make the
  redirect base configurable (today it is hard-coded to `127.0.0.1:COWORKER_PORT`). The phone would then open
  the URL and the provider would redirect back to the server's real address.

## L4. Upstream security report: the mode in a plan approval is not checked

- When a plan is approved, the engine sets the session mode to whatever the client sends
  (`coworker/engine.py:3616-3622`: `Mode(str(result.get("mode")))`). That includes `dangerously-bypass-approvals`,
  even when the server was started **without** `--allow-dangerous-mode`. The startup check is only applied when a
  session loads (`manager.permitted_mode`, `manager.py:948`).
- The same hole is open through the WebSocket `plan_response` and through `POST /v1/inbox/{id}/resolve`.
- **App rule (in force now):** a plan approval only ever sends `mode` as `"interactive"` or `"auto"`.
- **To do:** report it privately through upstream `SECURITY.md`, not as a public issue. Only after the user decides to.

## L3. Cloud sign-in and managed connectors from the phone (experiment)

`/v1/cloud/login` and `/v1/connectors/{name}/connect-managed` do return an `authorize_url`, but the
callback lands on `127.0.0.1:<port>`. Possible approach: intercept that redirect in an in-app browser and forward
the query to the server's tokenless callback routes. Auth0 may refuse embedded web views.
Details are in [06-connectors-mcp-cloud.md](06-connectors-mcp-cloud.md) §2.9.

## L5. Upstream note: session times are UTC without a zone

`GET /v1/sessions` returns `updated_at` as SQLite's `CURRENT_TIMESTAMP` (`"2026-12-08 17:54:33"`),
which is UTC but has no zone marker (`coworker/conversations.py`). The desktop sidebar parses it
with `Date.parse`, which reads it as local time, so ages are off by the UTC offset whenever the
viewing device is not in UTC. Usually the desktop and its sidebar share one machine, which hides
it; a remote viewer sees it at once. The app parses zone-less values as UTC (`parseServerTime`).
Possible upstream fix: return ISO 8601 with `Z`, or parse as UTC in the GUI. Report together with
L4 when upstream work starts.

## L6. Upstream note: no download route for Office files and large files

`GET /v1/sessions/{id}/artifacts/read` returns text, or a data URL for images, PDFs and sheets up to
25 MiB, but nothing for `.docx`/`.pptx` (and nothing over 25 MiB): the desktop opens those with the
machine's default app (`/artifacts/reveal mode=open`), which a phone cannot use. So a Word or
PowerPoint deliverable can't be previewed or saved from the app. Workaround today: ask the coworker
to also export a PDF. Possible upstream change: a token-authenticated download route that streams
the file bytes. Report together with L4 and L5.
