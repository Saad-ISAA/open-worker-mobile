# OpenWorker Mobile

An iOS and Android client for a self-hosted [OpenWorker](https://github.com/andrewyng/openworker) server,
built with React Native (Expo) and TypeScript.

This is an unofficial, community-built client: it is not made or endorsed by the OpenWorker
maintainers. It uses the OpenWorker logo from the MIT-licensed OpenWorker repository so the app is
recognisable next to the desktop app; the icons are built from it by `scripts/make-icons.py`.

The app connects to an unmodified OpenWorker server using the server's address and access token.
It covers sessions, live streaming, approvals and the Inbox, automations, coworkers, skills, memory,
connectors, MCP servers, settings and machines, wherever the server API allows remote use.

## Status

Early development: app shell with tab navigation (Sessions, Inbox, Automations, More) and the shared
protocol package. The full feature map is in [docs/map/00-INDEX.md](docs/map/00-INDEX.md).

## Getting started

Requirements: Node 22+, npm, and Xcode (iOS simulator) or Android Studio (emulator), or Expo Go on a device.

```sh
npm install
npm start          # Metro; press i for iOS, a for Android
npm run ios        # open in the iOS simulator
npm run android    # open in the Android emulator
```

Checks:

```sh
npm run typecheck
npm run lint
npm test
npm run check      # all of the above
```

## Layout

- `src/app/`: screens (expo-router, file-based routes)
- `src/components/`, `src/hooks/`, `src/constants/`: shared UI code
- `packages/protocol/`: server protocol helpers (URLs, types, frames), tested without React Native

## Docs

- [docs/map/00-INDEX.md](docs/map/00-INDEX.md): the A-to-Z feature map, app structure and client rules
- [docs/map/LATER.md](docs/map/LATER.md): deferred work
- [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md): first-pass overview and stack rationale
