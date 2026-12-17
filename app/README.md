# Open Tagalog Android app

The website, built into an Android app with [Capacitor](https://capacitorjs.com/). It works without a connection, needs no Firefox or Chrome, and is distributed as an APK file (not through a store).

The app contains no content of its own: `scripts/build-app.mjs` builds the website in app mode (`PUBLIC_APP=1`, served from the app's own files, into `website/opentagalog/dist-app`) and Capacitor packs that folder into `app/android`. Differences from the web version: no Google sign-in (Google does not allow it inside an app, so sync and the recorder tools stay on the website), no install links, no service worker (the pages are already inside the app). Saved audio is kept in the app's own storage.

## Build a test APK (Windows)

Needs Node 22.12+, Java 17+ (`JAVA_HOME`) and the Android SDK (`ANDROID_HOME`, or Android Studio's or the usual default folder). The first build downloads Gradle and the Android build libraries.

```bash
cd app
npm install
npm run apk        # builds the website, syncs it into android/, runs Gradle
```

The result is `app/build/opentagalog-debug.apk`, signed with Android's automatic test key. **Test builds only: never publish this file.** A build signed with a different key cannot be installed over it, so the first published APK needs the real release key (see docs/decisions.md; not created yet).

Install on a phone connected with USB debugging: `adb install -r app/build/opentagalog-debug.apk`.

## Folder

- `capacitor.config.json`: app id `io.github.opentagalog.app` (permanent once published), name, web folder.
- `android/`: the generated Android project (committed; build output and `local.properties` are ignored). Changes made by hand: launcher icons and splash screen (white "OT" on the site blue), the `RECORD_AUDIO` permission for the practice microphone, backups switched off.
- The audio service allows the app's origin (`https://localhost`) in `worker/wrangler.toml`.

After changing the website, run `npm run sync` (or `npm run apk`) so the app picks it up. New lessons need a new APK.
