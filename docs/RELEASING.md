# Releasing

## Versions

- Versions follow [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`. Before 1.0,
  a minor version may change behaviour.
- The version lives in two places that must match: `version` in `package.json` and
  `expo.version` in `app.json`. Each build also needs a higher `expo.android.versionCode`
  and `expo.ios.buildNumber` than the last one published.
- Releases are git tags named `vX.Y.Z` on `main`.

## Checklist

1. `main` is green in CI and `npm run check` passes locally.
2. Try the release on a real iPhone and a real Android phone against a real server: connect,
   start a session, answer an approval and a question, open a file, run an automation.
3. Retake the screenshots in `docs/screenshots` if anything visible changed.
4. Move the `Unreleased` notes in `CHANGELOG.md` under the new version, with today's date.
5. Bump the version (and the build numbers) in `package.json` and `app.json`. Commit:
   `Release X.Y.Z`.
6. Tag and push: `git tag vX.Y.Z && git push origin main vX.Y.Z`.
7. The **Android release** workflow builds a signed APK and attaches it, with its SHA-256,
   to a draft GitHub release. Check it installs, paste the changelog section as the release
   notes, and publish.
8. iOS: there is no store build yet. See [BUILD-IOS.md](BUILD-IOS.md).

## Android signing

The APK is signed with a release key that only the maintainer holds. It lives in the
repository's Actions secrets, never in the repository:

| Secret                      | What it is                        |
| --------------------------- | --------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | The keystore file, base64-encoded |
| `ANDROID_KEYSTORE_PASSWORD` | The keystore password             |
| `ANDROID_KEY_ALIAS`         | The key's alias                   |
| `ANDROID_KEY_PASSWORD`      | The key's password                |

The key was created on the maintainer's Mac with `keytool` (RSA 4096, PKCS12, alias
`release`). It lives outside the repository at
`~/Library/Application Support/OpenWorkerMobile/release/open-worker-mobile-release.jks`, and its
password is in the macOS Keychain as `open-worker-mobile-release-key`. Its certificate's
SHA-256 fingerprint is:

```
2D:93:E7:02:E2:F4:FC:90:03:E0:55:7B:47:1C:9C:5D:A7:A7:14:8C:2F:BC:2F:84:3D:0A:4D:2E:06:70:D7:37
```

Users can compare it with the one Android shows for an installed APK, or with
`apksigner verify --print-certs`. To load the secrets into GitHub, run
`scripts/set-android-release-secrets.sh` from the repository after `gh auth login`.

**Keep a backup of the keystore and its password** (for example in a password manager): an
Android app can only be updated by an APK signed with the same key. If it is lost, users have
to uninstall and reinstall.

## Security fixes

For a security fix, prepare it privately (a GitHub security advisory with a private fork),
release a patch version, then publish the advisory with credit to the reporter. See
[SECURITY.md](../SECURITY.md).

## Store releases

There are no App Store or Google Play listings yet. When there are, builds move to EAS Build
and submissions follow the store review notes in [NETWORK-SECURITY.md](NETWORK-SECURITY.md)
and the privacy policy in [PRIVACY.md](PRIVACY.md).
