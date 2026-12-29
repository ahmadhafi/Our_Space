# Ours Android App (`id.my.ourverse.ours`)

Native Android wrapper for **Ours** (`https://ourverse.my.id`) connected directly to cPanel with **2-layer automatic updates** and **native Android notifications** (no FCM / Google Play Services dependency).

## How Auto-Updates Work

1. **Layer 1 — Instant Web Auto-Update (Zero Re-install)**
   - The app loads `https://ourverse.my.id` live.
   - On launch, `MainActivity` fetches `GET https://ourverse.my.id/api/app/version`.
   - Whenever `webVersion` in `server/app-version.json` changes after a cPanel deploy (`Git Update from Remote` + `Restart`), the app clears stale WebView HTTP cache (preserving login cookies) and reloads the latest UI automatically.

2. **Layer 2 — Automatic Native APK Self-Updater**
   - When you update native Kotlin code inside `android/`, bump `versionCode` and `versionName` in `android/app/build.gradle`, run `./android/build-apk.sh`, and update `apkVersionCode` / `apkVersionName` / `releaseNotes` in `server/app-version.json`.
   - Run `npm run build`, commit, push, and pull on cPanel.
   - Existing installations detect `apkVersionCode > BuildConfig.VERSION_CODE`, show a 1-tap **"Update Sekarang"** dialog, download `/downloads/Ours-latest.apk`, and launch Android's package installer via `FileProvider`.

## Building a New Signed Release APK

> Keep `android/keystore/ours-release.jks` and `android/keystore.properties` private (both are gitignored). Always reuse the same keystore so Android updates install in-place without uninstalling.

```bash
./android/build-apk.sh
npm run build
```
