# Open Worker Mobile

An iOS and Android app for your self-hosted [OpenWorker](https://github.com/andrewyng/openworker)
server. Start sessions with your coworkers, follow them as they work, answer their approvals and
questions, and manage automations, all from your phone.

> **Unofficial.** This is a community-built client. It is not made or endorsed by the OpenWorker
> maintainers. It uses the OpenWorker logo from the MIT-licensed OpenWorker repository so the app
> is recognisable next to the desktop app.

<p>
  <img src="docs/screenshots/ios-light-1-sessions.png" width="200" alt="Sessions list" />
  <img src="docs/screenshots/ios-light-2-session.png" width="200" alt="A session with its steps open" />
  <img src="docs/screenshots/ios-dark-6-automation.png" width="200" alt="An automation, in dark mode" />
  <img src="docs/screenshots/android-light-1-sessions.png" width="200" alt="Sessions list on Android" />
</p>

The app talks to an **unmodified** OpenWorker server using its address and access token. Nothing
needs installing on the server, and nothing is sent anywhere but your server.

## What it does

- **Sessions.** Browse, search and pin your sessions. Start a new one with any coworker, in a new
  temporary folder or a recent project folder.
- **Live sessions.** Replies stream in as they are written. Each turn's tool calls fold into one
  "N steps" line, as on the desktop, and the raw call and result are one tap away.
- **The composer.** Attach photos, PDFs and text files; run a skill with `/`; switch the model;
  and choose how much the coworker may do on its own (Discuss, Ask for approval, Auto-approve,
  Bypass approvals), including sending approvals to the Inbox while you're away.
- **Approvals, questions and plans.** Allow or deny a tool call with its full arguments and risk
  notes; answer questions with options, multi-select or your own words, step by step for grouped
  questions; approve a plan, approve and run it, or send it back with feedback.
- **Inbox.** Everything waiting for you across sessions you are not watching, filterable by kind.
- **Files.** Open what a coworker made: Markdown, web pages, PDFs, images, CSV and code. Share
  them to other apps. Word, Excel and PowerPoint files can't be read over the server's API yet,
  so the app can ask the coworker for a PDF copy.
- **Automations.** See, pause and resume scheduled tasks, run one now, read past runs, and create
  or edit simple daily, weekday or weekend schedules. A toast tells you when a scheduled run
  starts.
- **Agent browser.** See the page a coworker has open in the server's browser, take a fresh
  screenshot, or close it.
- **Models and keys.** Set up providers, API keys and the default model on the server.
- **Several servers.** Switch between servers from the home screen.
- Light and dark mode, Dynamic Type, VoiceOver and TalkBack labels.

The full feature map, including what is still to come, is in
[docs/map/00-INDEX.md](docs/map/00-INDEX.md).

## Connecting to your server

1. On the server, find its address (for example `http://192.168.1.20:8765`, or an HTTPS address
   behind a reverse proxy or a tailnet) and its access token (the `COWORKER_API_TOKEN` it was
   started with).
2. In the app, tap **Add server**, enter both, and tap **Test and save**.

The token is kept in the phone's secure storage (Keychain on iOS, Keystore on Android) and is sent
only to the server it belongs to. Plain `http://` is allowed, with warnings, because many
self-hosted servers have no certificate: see the [network security policy](docs/NETWORK-SECURITY.md).

**Away from home?** Use [Tailscale](docs/TAILSCALE.md): `tailscale serve --bg 8765` on the server
gives it a private HTTPS address your phone can reach from anywhere, with nothing opened to the
internet.

### Server-side notes

- **Browser tools.** The agent's browser runs on the server, not on the phone. It needs Playwright
  and Chromium, and because Chromium starts with a visible window, a headless server also needs a
  virtual display such as Xvfb:
  ```sh
  pip install playwright && python -m playwright install --with-deps chromium
  apt-get install -y xvfb
  Xvfb :99 -screen 0 1280x1024x24 & export DISPLAY=:99   # then start the server
  ```
  Without them, the agent falls back to its web search and fetch tools.
- **Signing in to connectors.** Connectors whose sign-in opens a browser on the server host (OAuth)
  need to be connected from the desktop app or a browser on that machine.

## Installing it

- **Android:** download the APK from the
  [latest release](../../releases/latest), check its SHA-256 against the `.sha256` file next to
  it, and open it on your phone (allow installing from your browser or file manager when asked).
  Every release is signed with the same key; its certificate's SHA-256 fingerprint is listed in
  [docs/RELEASING.md](docs/RELEASING.md#android-signing).
- **iPhone:** there is no App Store build yet. You can build and install it yourself with a free
  Apple account: see [docs/BUILD-IOS.md](docs/BUILD-IOS.md).

## Building it

Requirements: Node 22 or later, npm, and Xcode (iOS) or Android Studio (Android). The app uses
native modules, so it runs as a development build rather than in Expo Go.

```sh
npm install
npm run ios            # build and open in the iOS simulator
npm run android        # build and open in an Android emulator or device
npm start              # Metro only, for an already installed development build
```

Checks, also run in CI:

```sh
npm run check          # typecheck, lint and tests
```

How versions and releases work is in [docs/RELEASING.md](docs/RELEASING.md); what changed in each
version is in [CHANGELOG.md](CHANGELOG.md).

## Project layout

- `src/app/`: screens, as file-based routes (expo-router)
- `src/features/`: feature code (sessions, approvals, artifacts, automations, servers, models)
- `src/components/`, `src/theme/`: shared UI and the design tokens, taken from the desktop app
- `packages/protocol/`: the OpenWorker wire protocol (REST, WebSocket frames, transcript), plain
  TypeScript with its own tests
- `docs/map/`: the feature map; `docs/screenshots/`: reference screenshots
- `docs/DEEP-LINKS.md`: the `openworker://` links the app opens

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md) first, and report security problems as described in
[SECURITY.md](SECURITY.md).

## Privacy

The app collects nothing and talks only to the servers you add. See the
[privacy policy](docs/PRIVACY.md).

## License

[MIT](LICENSE). OpenWorker itself is MIT-licensed by its authors.
