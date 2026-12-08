# Connectivity spike results

Run on 2026-12-08 against an unmodified OpenWorker server (Docker, port 8765, fixed hex token),
from the development spike screen (`src/app/dev-spike.tsx`) in Expo Go (SDK 58).

- iOS: iPhone 17 Pro simulator, iOS 26.2
- Android: emulator, Android 15
- Real phones: not run yet

## WebSocket Origin and authentication

Every row is the same on iOS and Android, on every non-loopback address tried: LAN IP, `.local`
name (iOS only), Tailscale `100.x` IP, and the Android emulator's `10.0.2.2` host alias.

| Check | Result |
| --- | --- |
| `GET /v1/health` (no token) | `{"status":"ok", ...}` |
| `GET /v1/sessions` with token | 200 |
| `GET /v1/sessions` with a wrong token | 401 |
| WS `/ws/events`, React Native's default Origin | **refused**, HTTP 403 before the upgrade (client sees close 1006) |
| WS `/ws/events`, `headers: {origin: "http://localhost"}` | open, subprotocol `openworker` |
| WS with a token containing `@` | refused, HTTP 400 (the subprotocol is invalid, and the server does not unwrap an `ow.b64.` envelope) |
| WS with a wrong token | refused, HTTP 403 |
| Full `SessionSocket` flow: temporary workspace, `ready`, resync of messages and Inbox | passes |

On `127.0.0.1` (iOS simulator), the default Origin is itself loopback and opens. This is why the
problem would not show up in local testing.

**Why:** React Native adds an `Origin` derived from the URL to every WebSocket handshake. Android's
`WebSocketModule` adds it whenever none is given, and iOS (SocketRocket) does the same. The server
accepts only loopback and Tauri origins (`_ALLOWED_ORIGIN_RE`), and refuses anything else before
accepting.

**Decision:** use the plain React Native WebSocket with `headers: {origin: "http://localhost"}`
(`NATIVE_WS_ORIGIN` in `packages/protocol/src/session-socket.ts`). No native module and no server
change are needed. REST (`fetch`) sends no Origin and needs nothing.

**Tokens:** the token must be a valid subprotocol (RFC 6455 token characters). The server
compares it raw, so a token outside that set can use REST but can never open a socket. The app
refuses such a token with a clear message. Generate server tokens with `openssl rand -hex 32`.

## Other findings

- Opening a code session with no workspace makes the server send
  `error: "no valid workspace — choose a project folder first"` and then close with 1000.
  The client must treat this as final, or it reconnects forever. A new session gets a folder
  first, for example from `POST /v1/workspaces/temp`.
- Expo's jest runtime replaces `fetch`, so the live tests use Node's `http` and `ws` modules.

## Transport security (http) in the app's own build

Native debug build of this app on the iOS simulator (`expo run:ios`). Its `Info.plist` has the Expo
defaults: `NSAllowsArbitraryLoads = false` and `NSAllowsLocalNetworking = true`.

| Address | `fetch` (REST) | WebSocket |
| --- | --- | --- |
| `http://192.168.x.x` (LAN IP) | allowed | allowed |
| `http://<name>.local` | allowed | allowed |
| `http://100.x.y.z` (Tailscale IP) | **blocked by ATS** | allowed (WebSocket does not go through ATS) |
| `http://example.com` (public) | **blocked by ATS** | not tried |
| `https://example.com` | allowed | — |

Android: Expo's generated project sets `usesCleartextTraffic="true"` only in the debug manifests,
so a release build refuses every `http://` address, LAN included.

So with the defaults, a release build reaches an http server only on iOS, and only on a LAN IP or
`.local` name. Tailscale over http (which WireGuard already encrypts) and any http server on Android
would fail. The production policy is an open decision (see the board).

## Still open

- Production http policy (above).
- Real phones, an https Tailscale name, live assistant streaming (needs a model API key on the
  test server), and backgrounding for 30 s.

## Re-running

```sh
EXPO_PUBLIC_SPIKE_HOSTS=http://<lan-ip>:8765,http://<tailscale-ip>:8765 \
EXPO_PUBLIC_SPIKE_TOKEN="$(cat path/to/token)" npx expo start
# open <metro url>/--/dev-spike in Expo Go; results also print to the Metro log as "[spike] ..."
```

Live protocol tests without a phone:

```sh
OW_LIVE_URL=http://<lan-ip>:8765 OW_LIVE_TOKEN_FILE=path/to/token npm test
```
