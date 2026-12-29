#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"

if [[ ! -f "$SCRIPT_DIR/keystore.properties" ]]; then
  echo "ERROR: android/keystore.properties not found."
  echo "Create it pointing to your signing keystore so Android updates install smoothly in-place."
  exit 1
fi

echo "==> Building signed release APK..."
(cd "$SCRIPT_DIR" && gradle --no-daemon assembleRelease)

APK_SRC="$SCRIPT_DIR/app/build/outputs/apk/release/app-release.apk"
APK_DEST="$ROOT_DIR/client/public/downloads/Ours-latest.apk"

mkdir -p "$(dirname "$APK_DEST")"
cp "$APK_SRC" "$APK_DEST"

if command -v "$ANDROID_HOME/build-tools/35.0.0/apksigner" >/dev/null 2>&1; then
  "$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose "$APK_DEST"
fi

ls -lh "$APK_DEST"
echo "==> Done! Update server/app-version.json (apkVersionCode / apkVersionName), run 'npm run build', commit, and push to trigger cPanel auto-update."
