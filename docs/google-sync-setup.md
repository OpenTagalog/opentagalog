# Optional Google sync: one-time setup

The code for optional progress sync through the learner's own Google Drive is built but switched off until a Google OAuth client ID is configured. The client ID is public, not a secret, so it is safe to commit.

## What it does

- The learner clicks "Sign in with Google and sync" on the Progress page.
- Progress (completed lessons and exercise answers) is merged with a private file in Drive's hidden app-data folder. Only this site can see that file. The scope is `drive.appdata`.
- No server of ours. Google's script loads only when the button is clicked.
- Without a client ID the sync section stays hidden and progress stays local (with backup export/import).

## Setup steps (about 10 minutes, free)

1. Open https://console.cloud.google.com and create a project (for example "Open Tagalog").
2. APIs & Services, Library: enable **Google Drive API**.
3. APIs & Services, OAuth consent screen: user type External, app name "Open Tagalog", support email, add the scope `.../auth/drive.appdata`. Publish the app to production so any learner can sign in (in "Testing" mode only listed test users can). `drive.appdata` is, to my knowledge, a non-sensitive scope and should not need Google verification. Check the consent screen for any warning.
4. APIs & Services, Credentials: Create credentials, OAuth client ID, type **Web application**. Add authorized JavaScript origins:
   - `https://opentagalog.github.io`
   - `http://localhost:4321` (optional, for local development)
5. Copy the client ID (ends in `.apps.googleusercontent.com`) into `website/opentagalog/src/lib/config.ts` as `GOOGLE_CLIENT_ID`, commit and merge. The site redeploys automatically.

## Merge rules

Per exercise the newest answer wins. A lesson counts as completed if it is completed on either side. Un-completing a lesson on one device therefore does not propagate (known limitation of version 1).

## Status (2026-12-08)

Google Cloud project `open-tagalog` is set up: Drive API enabled, consent screen branded with the home page and privacy policy, scope `drive.appdata` (listed as non-sensitive), OAuth client "Open Tagalog website" (Web application, origin https://opentagalog.github.io). The public client ID is in `src/lib/config.ts`. No client secret is used or stored; never commit one.

The app was published to production on 2026-12-08, so any learner with a Google account can sign in. Real sign-in and sync were tested successfully on the live site ("Synced with your Google Drive"). Still untested: syncing between two devices with different progress.
