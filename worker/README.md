# Audio service

A small Cloudflare Worker that stores native speaker recordings and checks who may record. See [docs/native-audio-plan.md](../docs/native-audio-plan.md) for the design.

- `src/index.js`: the whole service (about 250 lines).
- Tests: `npm test` in `website/opentagalog` runs `scripts/test-worker.mjs` against the real code with an in-memory store.
- Local trial: `node scripts/dev-audio-server.mjs` starts it on port 8787 with a stand-in for Google's token check (never deploy that script).

## Deploy (one time)

1. Free Cloudflare account, then from this folder: `npm install`, `npx wrangler login`.
2. `npx wrangler kv namespace create AUDIO`, and put the printed id in `wrangler.toml`.
3. Secrets, each entered when asked: `npx wrangler secret put ADMIN_EMAIL` (the admin's Google email) and `npx wrangler secret put SESSION_SECRET` (any long random string).
   For the Feedback form (all three needed, otherwise feedback is reported as not switched on): `SMTP2GO_API_KEY` (a send-only smtp2go API key), `FEEDBACK_TO` (where feedback is delivered) and `FEEDBACK_FROM` (a sender address verified in smtp2go). Never put these in the repository.
4. `npx wrangler deploy`. Put the printed address in `website/opentagalog/src/lib/config.ts` as `AUDIO_API`.

## What it stores

| KV key | Content |
|--------|---------|
| `a:<key>` | one recording (FLAC, or WAV if uploaded as WAV) |
| `manifest` | which keys have a recording, and its version |
| `people` | people who volunteered as voice recorders (or were added by the admin): email, rights (record, files, delete, review, admin), consent time, last active |
| `voices` | voice code to optional public details (pitch, gender, mother tongue, island group). Never an email |
| `a:<key>\|<voice>` | one recording per word per voice |
| `manifest` entries | per voice: `v` time of the latest recording (also the address version), `t0` time of the first one (older recordings have no `t0`); the same for the clear version under `c` |
| `reviews` | native review of course texts: per item id, the hash of the text a reviewer marked correct, and reviewers' suggestions (text, pseudonymous reviewer code, the reviewer's email for the notification, status, admin note). `rv:day:*` counts a reviewer's actions per day |
| `teachers` | people who applied to be listed as a teacher: email, name, introduction, lesson details, optional mother tongue and region, a random public id, approval (date the admin confirmed 18+), paused flag. The public list (`GET /teachers`) never contains an email |
| `tc:...`, `tr:...` | daily counters for contact messages and reports: a one-way code of the learner (and teacher), deleted after two days. Messages themselves are never stored |

Learners are never registered or logged here. A learner who writes to a teacher signs in with Google only to prove who they are; the message is emailed to the teacher (smtp2go, Reply-To the learner) and not kept.

## Current deployment

Deployed 2026-12-10 to `https://opentagalog-audio.opentagalog-audio.workers.dev` on the owner's free Cloudflare account. The KV namespace id in `wrangler.toml` is not secret. The two secrets (`ADMIN_EMAIL`, `SESSION_SECRET`) live only in Cloudflare. Redeploy with `npx wrangler deploy` from this folder.
