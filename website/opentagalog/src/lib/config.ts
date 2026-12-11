// Public site configuration. Nothing in this file is secret.
//
// Optional Google sync: paste the OAuth "Web application" client ID from Google Cloud Console here.
// Leave empty to keep sync switched off (progress then stays in this browser only).
// See docs/google-sync-setup.md.
export const GOOGLE_CLIENT_ID = "652863934459-jokkigd94br6pojfcct5escr4humof4l.apps.googleusercontent.com";

// Native speaker recordings: the address of the audio service (the Worker in /worker).
// Leave empty to switch the feature off: no play buttons appear and nobody can record.
// See docs/native-audio-plan.md and worker/README.md.
// PUBLIC_AUDIO_API lets a developer point a local build at a local copy of the service (wrangler dev).
export const AUDIO_API: string = import.meta.env.PUBLIC_AUDIO_API ?? "https://opentagalog-audio.opentagalog-audio.workers.dev";
