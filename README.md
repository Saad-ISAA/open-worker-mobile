<p align="center"><img src="docs/assets/logo.png" width="96" height="96" alt="Open Worker Mobile icon" /></p>

<h1 align="center">Open Worker Mobile</h1>

<p align="center"><strong>Your OpenWorker coworkers, in your pocket.</strong><br>An iOS and Android app for your self-hosted <a href="https://github.com/andrewyng/openworker">OpenWorker</a> server.</p>

<p align="center"><a href="#download">Download</a> · <a href="#connect-to-your-server">Connect</a> · <a href="#build-from-source">Build</a> · <a href="docs/">Docs</a> · <a href="../../issues">Issues</a></p>

<p align="center">
  <img alt="iOS and Android" src="https://img.shields.io/badge/platforms-iOS%20%7C%20Android-2563eb" />
  <a href="https://github.com/Saad-ISAA/open-worker-mobile/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Saad-ISAA/open-worker-mobile/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/Saad-ISAA/open-worker-mobile/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Saad-ISAA/open-worker-mobile?color=2563eb" /></a>
  <img alt="MIT License" src="https://img.shields.io/badge/license-MIT-16a34a" />
  <img alt="React Native with Expo" src="https://img.shields.io/badge/React%20Native-Expo-111827" />
</p>

Start sessions with your coworkers, follow them as they work, answer their approvals and
questions, open what they make, and manage automations, from your phone. The app talks to an
**unmodified** OpenWorker server using its address and access token. Nothing needs installing
on the server, and nothing is sent anywhere but your server.

> **Unofficial.** Open Worker Mobile is a community-built client. It is not made or endorsed
> by the OpenWorker maintainers. It uses the OpenWorker logo from the MIT-licensed OpenWorker
> repository so the app is recognisable next to the desktop app.

<p align="center"><img src="docs/assets/hero.png" alt="Open Worker Mobile on iPhone and Android: the sessions list, a session with its steps, an automation in dark mode, and a session on Android" /></p>

<a id="download"></a>

## Download

| Platform                      | How to get it                                                                                                                                                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Android**                   | [⬇ Download the APK](../../releases/latest) from the latest release. Check its SHA-256 against the `.sha256` file next to it, then open it on your phone and allow installing from your browser or file manager. |
| **iPhone**                    | Build and install it yourself with a free Apple account: see [docs/BUILD-IOS.md](docs/BUILD-IOS.md).                                                                                                             |
| **App Store and Google Play** | Coming soon.                                                                                                                                                                                                     |

Every Android release is signed with the same key. Its certificate fingerprint is listed in
[docs/RELEASING.md](docs/RELEASING.md#android-signing), so you can check an APK is genuine.

The app is in early beta. [Issues](../../issues) are welcome while we polish rough edges.

## What you can do

| Your work                     | How the app helps                                                                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Start and follow sessions** | Browse, search and pin sessions. Start one with any coworker, in a new temporary folder or a recent project folder. Replies stream in, and each turn's tool calls fold into one "N steps" line, as on the desktop. |
| **Stay in control**           | Allow or deny tool calls with their full arguments and risk notes, answer questions (multi-select and grouped), approve plans, and choose how much a coworker may do on its own.                                   |
| **Step away**                 | Send a session's approvals to the Inbox while you're away, and answer everything waiting across sessions in one place.                                                                                             |
| **Give it context**           | Attach photos, PDFs and text files, run a skill with `/`, and switch the model for a session.                                                                                                                      |
| **Open what it made**         | Read Markdown, web pages, PDFs, images (with zoom), CSV and code, and share them to other apps.                                                                                                                    |
| **Automate**                  | Pause and resume scheduled tasks, run one now, read past runs, and create simple daily schedules. A toast tells you when a scheduled run starts.                                                                   |
| **Manage the server**         | Set up model providers and keys, watch the agent's browser, and switch between several servers.                                                                                                                    |

Light and dark mode, Dynamic Type, and VoiceOver and TalkBack labels are built in.

<a id="connect-to-your-server"></a>

## Connect to your server

You need an OpenWorker server you can reach from your phone, and its access token.

1. **Give the server a fixed token.** Start it with `COWORKER_API_TOKEN` set to a long random
   value, for example the output of `openssl rand -hex 32`. Without a fixed token the server
   makes a new one on every start and the app is signed out each time.
2. **Make it reachable.** On the same Wi-Fi, use its address and port, such as
   `http://192.168.1.20:8765`. Away from home, use [Tailscale](docs/TAILSCALE.md):
   `tailscale serve --bg 8765` gives the server a private HTTPS address that works from
   anywhere, with nothing opened to the internet.
3. **Add it in the app.** Tap **Add server**, enter the address and the token, and tap
   **Test and save**. The app checks the server, the token and the live connection before
   saving.
4. **Try a first task.** Tap the compose button, pick a coworker, and ask for something
   small, such as "Write a short note about today's date in notes.md". Open the file from
   the session's Files button when it's done.

If the server has no working model yet, the app says so and links to **Models and keys**.

## Security and privacy

- **Your token stays on your phone,** in the Keychain on iOS and the Keystore on Android, and
  is sent only to its own server.
- **Plain `http://` is allowed, with warnings,** because many self-hosted servers have no
  certificate. The app explains the risk, asks before sending a token over a public
  unencrypted connection, and never sends API keys over one. See the
  [network security policy](docs/NETWORK-SECURITY.md).
- **The app collects nothing.** There are no analytics or crash reporting, and it talks only
  to the servers you add. See the [privacy policy](docs/PRIVACY.md).

Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Documentation

| Guide                                               | What it covers                                      |
| --------------------------------------------------- | --------------------------------------------------- |
| [Connecting over Tailscale](docs/TAILSCALE.md)      | Reaching your server from anywhere, with HTTPS      |
| [Network security policy](docs/NETWORK-SECURITY.md) | How connections and the token are protected         |
| [Privacy policy](docs/PRIVACY.md)                   | What the app stores, and what it doesn't collect    |
| [Installing on iPhone](docs/BUILD-IOS.md)           | Building with a free Apple account                  |
| [Links into the app](docs/DEEP-LINKS.md)            | The `openworker://` links the app opens             |
| [Releasing](docs/RELEASING.md)                      | Versions, the release checklist and Android signing |
| [Feature map](docs/map/00-INDEX.md)                 | Every feature, built and planned                    |
| [Changelog](CHANGELOG.md)                           | What changed in each version                        |

### Server-side notes

- **Browser tools** run on the server. They need Playwright and Chromium, and because
  Chromium opens a window, a headless server also needs a virtual display such as Xvfb:

  ```sh
  pip install playwright && python -m playwright install --with-deps chromium
  apt-get install -y xvfb
  Xvfb :99 -screen 0 1280x1024x24 & export DISPLAY=:99   # then start the server
  ```

- **Signing in to connectors** that open a browser on the server (OAuth) has to be done from
  the desktop app or a browser on that machine.

<a id="build-from-source"></a>

## Build from source

You need Node 22 or later, npm, and Xcode (for iOS) or Android Studio (for Android). The app
uses native modules, so it runs as a development build rather than in Expo Go.

```sh
git clone <this repository>
cd open-worker-mobile
npm install

npm run ios        # build and open in the iOS simulator
npm run android    # build and open in an Android emulator or a connected phone
npm start          # Metro only, for a development build that is already installed
```

Before sending a change, run the same checks as CI:

```sh
npm run check      # typecheck, lint and tests
```

Releases are built from version tags by GitHub Actions; see [docs/RELEASING.md](docs/RELEASING.md).

## Repository layout

| Path                            | Contents                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------- |
| `src/app/`                      | Screens, as file-based routes (expo-router)                                           |
| `src/features/`                 | Feature code: sessions, approvals, artifacts, automations, servers, models            |
| `src/components/`, `src/theme/` | Shared UI, and design tokens taken from the desktop app                               |
| `packages/protocol/`            | The OpenWorker wire protocol (REST, WebSocket frames, transcript), with its own tests |
| `assets/`                       | App icon, splash screen and logo                                                      |
| `docs/`                         | Guides, the feature map, screenshots and README images                                |
| `scripts/`                      | Icon and README image generators, and the release secrets helper                      |
| `.github/`                      | CI, the Android release workflow, and issue and pull request templates                |

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md) first. The app works with an unmodified server, so a
feature that needs a server change belongs in the
[OpenWorker project](https://github.com/andrewyng/openworker) first.

## License

[MIT](LICENSE) © 2026 Saad Mujeeb. OpenWorker and its logo are by the OpenWorker authors,
under the MIT License.
