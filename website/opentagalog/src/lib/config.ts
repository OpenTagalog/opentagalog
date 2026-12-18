// Public site configuration. Nothing in this file is secret.
//
// Optional Google sync: paste the OAuth "Web application" client ID from Google Cloud Console here.
// Leave empty to keep sync switched off (progress then stays in this browser only).
// See docs/google-sync-setup.md.
// The Android app (PUBLIC_APP=1, see app/) has no Google sign-in: Google does not allow it inside an app.
export const IS_APP: boolean = import.meta.env.PUBLIC_APP === "1";
// Version of the installed app (from versionName in app/android/app/build.gradle, set by scripts/build-app.mjs); empty on the website.
export const APP_VERSION: string = import.meta.env.PUBLIC_APP_VERSION ?? "";
// The Android app signs in natively instead (the phone's own Google account picker, see sync.ts); it needs this Web client ID too.
const GOOGLE_WEB_CLIENT_ID = "652863934459-jokkigd94br6pojfcct5escr4humof4l.apps.googleusercontent.com";
export const GOOGLE_CLIENT_ID: string = IS_APP ? "" : GOOGLE_WEB_CLIENT_ID;
export const NATIVE_GOOGLE_CLIENT_ID: string = IS_APP ? GOOGLE_WEB_CLIENT_ID : "";

// Native speaker recordings: the address of the audio service (the Worker in /worker).
// Leave empty to switch the feature off: no play buttons appear and nobody can record.
// See docs/native-audio-plan.md and worker/README.md.
// PUBLIC_AUDIO_API lets a developer point a local build at a local copy of the service (wrangler dev).
export const AUDIO_API: string = import.meta.env.PUBLIC_AUDIO_API ?? "https://opentagalog-audio.opentagalog-audio.workers.dev";
