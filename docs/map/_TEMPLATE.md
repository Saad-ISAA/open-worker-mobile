# <NN> <Area name>

> Scope: <which routes / desktop components this file owns>
> Status: draft; verify before implementing.

## 1. What this is (user terms)
Where it lives in the desktop app, what a user does with it.

## 2. Mobile screens
For EACH screen / sheet / modal / card:

### Screen: <name>
- **Entry points & navigation:** how the user gets here (tab, row tap, deep link, notification).
- **Layout (mobile, top to bottom):** header, sections, rows, controls, empty states.
- **Data loaded:** `METHOD /path` → response fields actually used (cite app.py / manager.py lines). WS events consumed.
- **Actions:** each user action → exact call (`METHOD /path` + body fields, or WS frame `{type,...}`) → what the UI does with the result/error.
- **States:** loading, empty, error (`{ok:false,error}` vs HTTP codes), offline/reconnecting, read-only.
- **Desktop parity:** what the desktop shows/does (cite component + e2e spec); how mobile adapts (sheets, swipe actions, long-press, share sheet...).
- **Copy:** key UI strings to reuse from `surfaces/gui/src/locales/en.json` (cite keys).

## 3. Route disposition (EVERY route in scope, no omissions)
| Method | Path | Mobile use (screen → action) or "Not on mobile: <reason>" | Phase |
Phase: P0 = MVP, P1 = next, P2 = later, X = cannot work remotely without server changes (say why).

## 4. Desktop-only / excluded items
Tauri commands, OS dialogs, actions that run on the server host's screen, with reasons and the mobile alternative if any.

## 5. Open questions / risks
