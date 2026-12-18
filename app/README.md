# Open Tagalog Android app

The website, built into an Android app with [Capacitor](https://capacitorjs.com/). It works without a connection, needs no Firefox or Chrome, and is distributed as an APK file (not through a store).

The app contains no content of its own: `scripts/build-app.mjs` builds the website in app mode (`PUBLIC_APP=1`, served from the app's own files, into `website/opentagalog/dist-app`) and Capacitor packs that folder into `app/android`. Differences from the web version: Google Drive sync uses the phone's own Google account picker (plugin `@capgo/capacitor-social-login`, see below) instead of the browser sign-in, which Google does not allow inside an app; the recorder sign-in uses the same account picker (the identity token it returns is the one the audio service already accepts), so voice recorders can record in the app; no install links; no service worker (the pages are already inside the app). Saved audio is kept in the app's own storage.

## Releases (APK on GitHub)

The website links to `https://github.com/OpenTagalog/opentagalog/releases/latest/download/opentagalog.apk`, so every release needs an asset named exactly `opentagalog.apk` (and must not be marked "pre-release", or "latest" skips it). To publish:

```bash
cd app
npm run build:web && npx cap sync android
node ../scripts/build-apk.mjs release     # app/build/opentagalog-<version>.apk and opentagalog.apk, prints the SHA-256
gh release create v<version> build/opentagalog.apk build/opentagalog-<version>.apk --title "Open Tagalog app <version>" --notes "... SHA-256 ..."
```

The app compares its own version (`versionName`, baked in by `scripts/build-app.mjs`) with the latest GitHub release when it starts and shows an update bar if the release is newer; the download page shows the latest version and date the same way. Both read the release, so publish the release as "latest", not as a pre-release.

Raise `versionName` and `versionCode` in `android/app/build.gradle` first (Android only installs a higher `versionCode` over an older one). The release build is signed with the debug key of the owner's PC, which is the permanent key (see decisions.md). It must be the same key every time, or users have to uninstall first. The key file is backed up in the owner's private repository `HikeAndMap/dev-keys` (folder `opentagalog/`, with restore steps).

## Build a test APK (Windows)

Needs Node 22.12+, Java 17+ (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`, or Android Studio's or the usual default folder). The first build downloads Gradle and the Android build libraries.

```bash
cd app
npm install
npm run apk        # builds the website, syncs it into android/, runs Gradle
```

The result is `app/build/opentagalog-debug.apk`, signed with Android's automatic test key. **Test builds only: never publish this file.** A build signed with a different key cannot be installed over it, so the first published APK needs the real release key (see docs/decisions.md; not created yet).

Install on a phone connected with USB debugging: `adb install -r app/build/opentagalog-debug.apk`.

## Google sign-in for Drive sync

Needs, in the same Google Cloud project as the website's Web client (project `open-tagalog`): an **Android** OAuth client with package name `io.github.opentagalog.app` and the SHA-1 fingerprint of the key that signed the APK. Created so far: one for this PC's debug key (`55:5B:0D:A2:3C:AC:D4:BE:F0:74:21:E7:C5:D8:02:71:B7:1F:8D:B2`, client "Open Tagalog Android test"). **The release key needs a second Android client with its own SHA-1**, added before the first public APK, otherwise sign-in fails in the released app. The app passes the existing Web client ID to the plugin (`src/lib/config.ts`); the Android client IDs are never used in code. `MainActivity.java` implements the plugin's marker interface so the Drive scope (`drive.appdata`) can be requested.

## Folder

- `capacitor.config.json`: app id `io.github.opentagalog.app` (permanent once published), name, web folder.
- `android/`: the generated Android project (committed; build output and `local.properties` are ignored). Changes made by hand: launcher icons and splash screen (white "OT" on the site blue), the `RECORD_AUDIO` permission for the practice microphone, backups switched off.
- The audio service allows the app's origin (`https://localhost`) in `worker/wrangler.toml`.

After changing the website, run `npm run sync` (or `npm run apk`) so the app picks it up. New lessons need a new APK.
