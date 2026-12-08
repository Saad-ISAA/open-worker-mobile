# Contributing to OpenWorker Mobile

Thanks for helping. This app is a client for an **unmodified** OpenWorker server, so every change
has to work with the server's existing API. If a feature needs a server change, open an issue on
[OpenWorker](https://github.com/andrewyng/openworker) instead, and link it here.

## Before you start

- Look through open issues and pull requests so you don't duplicate work.
- For a new feature or a large change, open an issue first to agree on the approach.
- For security problems, follow [SECURITY.md](SECURITY.md) and don't open a public issue.

## Setting up

You need Node 22 or later, npm, and Xcode or Android Studio. A running OpenWorker server helps a
lot; the Docker image or a local install from the OpenWorker repository both work.

```sh
npm install
npx expo run:ios        # or: npx expo run:android
```

## Making a change

- Keep pull requests focused: one fix or feature, with a test where it makes sense.
- Put logic that doesn't need React Native in a plain module (`src/features/*/*.ts` or
  `packages/protocol`) and unit-test it there.
- Match the desktop app's wording and behaviour where the same feature exists on both. The desktop
  source is the reference: `surfaces/gui/src` in the OpenWorker repository.
- Treat everything the server or the model sends as untrusted text: never render it as HTML, and
  show hidden or direction-changing characters (see `visibleText` in
  `src/features/session/humanize.ts`).
- Check both iOS and Android, and light and dark mode, for any visible change.
- Run `npm run check` (typecheck, lint, tests) before you push. CI runs the same.

## Commit messages

Write the subject in the imperative, up to 72 characters, saying what changed and why
("Keep the composer above the keyboard on Android"). Add a body when the reason isn't obvious.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
