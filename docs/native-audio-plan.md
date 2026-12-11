# Native speaker recordings: plan

Status: approved by the owner on 2026-12-10 and built. The site code is in `website/opentagalog/src/scripts/audio.ts` and `src/pages/record.astro`, the service in `worker/`. It stays switched off until `AUDIO_API` in `src/lib/config.ts` is set.

Built as designed, with one change: recordings are stored in the service itself (Cloudflare KV) instead of being committed to the repository. This needs no GitHub token. The phone recording is converted in the browser to a small mono WAV that plays everywhere, so no server-side conversion step is needed. Recordings can be exported into the repository later if wanted.

## Goal

Every word, phrase and dialogue line gets a recording by a native speaker, made on a phone, and everyone can play it. No computer voice. Only an admin and appointed native speakers see the recording controls.

## Why a small server piece is needed

The site is static. A static page cannot verify who may record, accept an upload, or keep a list of allowed speakers. One tiny serverless function can.

## Recommended design (GitHub as storage)

1. **Sign in with Google** (same client ID as the optional progress sync, with the basic email scope).
2. **A small serverless function** (for example Cloudflare Workers, free tier) that:
   - verifies the Google sign-in token,
   - checks the role: `admin` (the owner) or `native` (emails added by the admin, kept privately in the function's storage, not in the public repo),
   - accepts an uploaded recording and commits it to the repo through the GitHub API using a token that only the function holds.
3. **The audio files live in the repo** (`website/opentagalog/public/audio/`) with a manifest that maps each dictionary entry, vocabulary item, dialogue line or episode to its file. The site redeploys and every visitor sees the play button. Playback needs no login and no server.
4. **Recording on the phone** in the browser (the MediaRecorder API): tap +, record, listen back, upload. Phones record in different formats, so a GitHub Action converts every upload to one format that plays everywhere.
5. **Re-recording:** native speakers and the admin see a re-record button next to existing audio. The new file replaces the old one; git history keeps the old version.
6. **Roles page for the admin:** add or remove native speakers by Google email, see who is a recorder and when they last recorded.

## What each person sees

| Person | Without recording | With recording |
|--------|-------------------|----------------|
| Learner | nothing | play button |
| Native speaker | + to record | play button, re-record |
| Admin | + to record | play button, re-record, roles page |

## Format, files and rights (added 2026-12-11)

- **Stored as FLAC**, compressed and lossless (mono, 44.1 kHz, 16 bit), made in the browser from the phone recording after trimming silence at the ends and raising the level. WAV is also accepted when a file is uploaded.
- **Files tools** for people with the Files right: download a recording as a FLAC file, edit it elsewhere (for example cut silence in Audacity), and upload the edited file. Uploads must really be FLAC or WAV (checked by content, not by name), up to 8 MB.
- **Rights, set per person by the admin** with checkboxes on the Recorders page: **Record** (record and re-record in the browser), **Files** (download and upload edited files), **Delete** (remove recordings). The admin always has all three. Rights apply at once, and recorders' pages re-check them on every load.
- **Dashboard:** people who tick "I want to be a voice recorder" in the Account menu are listed with no rights until the admin ticks some ("new, no rights yet" comes first). It shows recordings per person, whether they agreed to the terms, and last activity. Signing in alone lists nobody. A person can untick the box to remove themselves.
- **Honest limit:** the played recording is public by design, since everyone must be able to listen and the content is CC BY-SA, so its address can be fetched by anyone. The download button, the edited-file upload and the delete button are what is restricted.

## Words that share a spelling

Recordings are keyed by entry id, so *baka* (cow, BA-ka) and *baka* (maybe, ba-KA) get separate recordings.

## Consent and privacy

A voice is personal data. Each speaker agrees once, in the interface, that their recordings are published under CC BY-SA 4.0 and can be removed on request. The privacy page will describe this. Learners are never asked to sign in for listening.

## What the admin can and cannot see

The admin can see the recorders (native speakers and the admin). Learners never register on a server: their progress sync lives in their own Google Drive, so there is no learner list to show. Showing one would need learner accounts stored on our server, which contradicts the privacy page ("no server stores your data"), so this is not recommended.

## Alternatives considered

- **Firebase or Supabase:** easier user management and storage, but data and audio sit in a vendor database, which conflicts with the Charter's no-vendor-lock-in value.
- **Recording through Google Drive:** would work for private files, but public playback and role checks still need a server.

## Cost and accounts

Free tiers cover this scale. The owner creates a free Cloudflare account and a GitHub token limited to this repository (contents write, rotated at most yearly). Both secrets live only in the function.

## To decide

1. Approve the design (or choose another).
2. Create the Cloudflare account (or choose another host for the function).
3. Name the first native speakers.
