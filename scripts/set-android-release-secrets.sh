#!/bin/sh
# Copies the Android release key into this repository's GitHub Actions secrets, for the
# Android release workflow. Run it on the maintainer's Mac, from the repository root, after
# `gh auth login`. Nothing is printed: the keystore comes from its file and the password
# from the macOS Keychain.
#
#   KEYSTORE=/path/to/key.jks scripts/set-android-release-secrets.sh
set -eu

KEYSTORE="${KEYSTORE:-$HOME/Library/Application Support/OpenWorkerMobile/release/open-worker-mobile-release.jks}"
SERVICE="${KEYCHAIN_SERVICE:-open-worker-mobile-release-key}"
ALIAS="${KEY_ALIAS:-release}"

[ -f "$KEYSTORE" ] || { echo "No keystore at $KEYSTORE" >&2; exit 1; }
command -v gh >/dev/null || { echo "Install the GitHub CLI (gh) first." >&2; exit 1; }

password=$(security find-generic-password -s "$SERVICE" -a release -w)

base64 -i "$KEYSTORE" | gh secret set ANDROID_KEYSTORE_BASE64
printf '%s' "$password" | gh secret set ANDROID_KEYSTORE_PASSWORD
printf '%s' "$password" | gh secret set ANDROID_KEY_PASSWORD
printf '%s' "$ALIAS" | gh secret set ANDROID_KEY_ALIAS
unset password

echo "Set ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_PASSWORD and ANDROID_KEY_ALIAS."
