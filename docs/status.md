# Where the project stands (handoff)

Written 2026-12-19 (last updated 2026-12-21) so that a new person or a new Claude session can continue without the earlier conversation. Read this first, then [CLAUDE.md](../CLAUDE.md), then [decisions.md](decisions.md) for the why behind things. Keep this file current: update it whenever a big piece lands.

## In one paragraph

Open Tagalog is a free, open Tagalog course (A0 to B2 planned) with a static website (Astro), an audio and review service (Cloudflare Worker), and an Android app (Capacitor, APK on GitHub Releases). **All of A0 Unit 0 and all of A1 (Units 1 to 7) is written, as AI drafts that still need native review.** The site has flashcards, listening episodes, a dictionary, exams, native-speaker recordings, a native review workflow, optional Google Drive sync and an installable app. The owner is not a native speaker; one student helps with recording and reviewing.

## What exists

| Part | State | Where |
|---|---|---|
| Course content | 73 lessons: Unit 0 sounds (7), A1 Units 1 to 7 (66). Almost all `review: draft`: 87 items in 17 lessons are `reviewed` (written from the stored native reviews on 2026-12-21; no lesson is fully reviewed yet). Plan for A2 to B2 in [course-plan.md](course-plan.md) is unwritten (Units 8 to 18). | `content/course/a0`, `content/course/a1` |
| Episodes | 14 listening episodes (transcript, no audio), each says which lessons its words come from | `content/episodes/a0`, `a1` |
| Dictionary and flashcards | Dictionary entries in YAML, lesson vocabulary merged in at build; 564+ flashcards (spaced repetition) | `content/dictionary/entries.yaml`, `src/lib/dictionary.ts` |
| Exams | Generated check-ups (10 questions, every 3 lessons), exams (20, every 5), unit tests (30), free practice; choice, typing with red wrong letters, sentence tiles, matching; 80% star; scores stored with progress | `src/lib/exam-engine.ts`, `exam-catalog.ts`, `src/pages/exams.astro` |
| Native recordings | Per voice, natural and clear versions of single words; 142 words recorded by one voice (natural, 76 of them also clear) as of 2026-12-21; no dialogue lines yet; voice selector shows when two voices exist | `worker/`, `src/scripts/audio.ts` |
| Native review | "Review" right, Review page, reviewer buttons on draft labels, admin suggestions list, GitHub issue link, emails. The Course overview shows live progress per lesson, unit and course ("9/14 reviewed · 6/20 recorded") and turns a lesson's label to "reviewed by a native speaker" once every part matches, from the stored reviews and recordings list (kept offline) | `src/scripts/review.ts`, `src/pages/review.astro`, `src/pages/course/index.astro`, `src/lib/course-progress.ts`, Worker |
| Progress | Stored in the browser or app; optional Drive sync; backup file (export/import); "Follow the course" setting (episodes and exams appear as lessons are completed) | `src/scripts/progress.ts`, `sync.ts` |
| Android app | Version 0.6.1 on GitHub Releases, signed with the permanent key; offline; Drive sync and recorder sign-in through the phone's account picker | `app/` |
| Worker (audio service) | Cloudflare Worker + KV: recordings, people and rights, voices, removals, feedback mail, reviews | `worker/` |

Live: https://opentagalog.github.io/opentagalog/ . Audio service: https://opentagalog-audio.opentagalog-audio.workers.dev . Repository: https://github.com/OpenTagalog/opentagalog . Latest app: https://github.com/OpenTagalog/opentagalog/releases/latest . No GitHub issues are open.

## Rules that never change

- Claude is not a native speaker: never invent Tagalog; every AI-written item is `review: draft` until a native reviewer marks it. If unsure, leave it out or mark it uncertain.
- Only real recordings are played, never a computer voice.
- Everyday form first, a rarely used native form only as an optional "Extension" ([curriculum-framework.md](curriculum-framework.md)).
- No account is ever required to learn; minimal data; nothing about learners is stored on our servers.
- Never commit recordings, keys, tokens or the owner's personal email. The signing key lives in the owner's private repository `HikeAndMap/dev-keys`.
- Standing permission: commit on feature branches, push, open PRs, merge to main and let GitHub Pages deploy, without asking each time. Ask before force pushes, deleting existing content or history, or anything that costs money.
- The owner brainstorms: discuss and push back on ideas, build only on an explicit "go"; concrete requests ("add X", "write the next lesson") are done directly.

## How to work

From `website/opentagalog/`: `npm run dev`, `npm run validate` (content checks), `npm test` (about 309 checks: progress and merge logic, Worker, voices, service worker, exam engine, app update, Course page progress), `npm run build` (must pass before every commit; it also builds `sw.js` with `scripts/make-sw.mjs`).

Flow for any change: branch, small commits, `npm test` + `validate` + `build`, push, open a PR, merge, wait for the GitHub Pages deploy, check the live page. **If the Worker changed, deploy it first** (`cd worker && npx wrangler deploy`), then merge. Update `CHANGELOG.md` and `docs/decisions.md` for non-obvious decisions.

Useful scripts (in `scripts/`): `audit-episodes.mjs` (which lessons teach each episode's words, and untaught words), `apply-reviews.mjs` (writes `review: reviewed` into content files from the stored reviews; dry run by default), `build-app.mjs` and `build-apk.mjs` (app build), `make-sw.mjs` (offline service worker), `test-*.mjs`.

**Releasing the app** (see [app/README.md](../app/README.md)): raise `versionCode` and `versionName` in `app/android/app/build.gradle`, merge, then `cd app && npm run build:web && npx cap sync android && node ../scripts/build-apk.mjs release`, check the signature SHA-1 (`55:5B:0D:A2:...`, must stay the same) with `apksigner verify --print-certs`, and `gh release create vX.Y.Z build/opentagalog.apk build/opentagalog-X.Y.Z.apk` with notes and the SHA-256. The asset must be named `opentagalog.apk` (the website links `releases/latest/download/opentagalog.apk`) and the release must not be a pre-release. Releases so far: 0.1.0 to 0.6.1 (0.5.2 was never published); each installs over the previous one.

## Accounts and infrastructure (no secrets here)

- GitHub: owner account `HikeAndMap`, organisation `OpenTagalog` (the Claude GitHub App is installed on it, selected repository). Private repository `HikeAndMap/dev-keys` holds the app signing key with restore steps.
- Cloudflare Worker `opentagalog-audio` with KV namespace `AUDIO`, a daily cron (removals); secrets (`ADMIN_EMAIL`, `SESSION_SECRET`, `SMTP2GO_API_KEY`, `FEEDBACK_TO`, `FEEDBACK_FROM`) are set with `wrangler secret put` by the owner only.
- Google Cloud project `open-tagalog`: a Web OAuth client (website sign-in and Drive sync) and an Android OAuth client for the app's package `io.github.opentagalog.app` and the key's SHA-1.
- Mail through smtp2go (feedback, removal and review notifications).
- Legacy KV keys `a:<key>` and `authors` are leftovers from before voices existed; harmless, deletion only when the owner says so.

## Open items and next steps (suggested order)

1. **Native review.** 87 items are reviewed (A0 lessons 000 to 002, A1 lesson 003 mostly, and the page text of A1 lessons 004 to 010); the rest is draft. The Course page shows the live count per lesson. Biggest need: Unit 7 (verbs; the plan itself said verbs need native review) and all stress marks. The student has the Review right workflow available: ask her to start with Unit 7 and Unit 1. Run `apply-reviews.mjs` now and then to copy reviews into the files.
2. **Test the app 0.6.1 on a phone** (exams especially) and fix what the student reports. The owner's phone can be connected over USB debugging for testing (Android SDK `adb` at `C:\Program Files (x86)\Android\android-sdk\platform-tools`).
3. **Exams, next steps:** reading texts with questions (episodes first), cloze questions, a per-exam progress chart, mock exams per level (A0, A1). Listening and speaking are excluded until native speakers record.
4. **More recordings:** the 142 recorded words cover A0 and much of A1 Units 1 and 2; clear versions for the rest, more voices (the voice selector appears with two voices), dialogue lines.
5. **A2 and beyond:** Units 8 to 18 in the course plan are unwritten; keep the same process (draft, episodes using only taught words, audit with `audit-episodes.mjs`, flashcards and exams follow automatically).
6. **Teachers page (built 2026-12-18):** a learner can contact native-speaker teachers who offer live lessons; Open Tagalog only connects them (relayed email) and never handles payment, booking or video. Teachers apply on the Teachers page; the admin approves them on the Recorders page ("Teachers", only after confirming 18+). Possible next steps: photo, "report" follow-up, a teacher-side reply log (not wanted so far). Booking, payment tracking and Jitsi (issues #75 to #77) were dropped after checking payment providers (PayMongo, Xendit, HitPay need a registered entity and verified teacher accounts). Other ideas not decided: a Play Store listing (needs $25 and a new key, so a reinstall); iPhone app (needs Apple fees; the PWA works there).
7. **Dictionary:** 18 entries carry a doubt (`check:`) to resolve with a native speaker; the Kitchen & Table words are AI drafts.
8. **Housekeeping:** `docs/development-workflow.md` and the phase list in `ROADMAP.md` are older than the code (the workflow file still mentions browser text-to-speech, which is not allowed); update or retire them when convenient.

## Known gaps and cautions

- All Tagalog content, including stress marks, exam questions and the verb lessons, is unreviewed. Exam answers inherit any mistake in a lesson.
- No listening or speaking practice (needs native speakers).
- The Android app does not install updates itself; from the first release after 0.4.0 it tells the learner at start when a newer version exists (people then install the new file from Releases). The app has no Google browser sign-in (Google blocks it in apps); it uses the phone's account picker.
- Progress lives on the device unless the learner turns on Drive sync or makes a backup file; a cleared browser loses it.
- The built-in browser pane cannot run service workers, so offline behaviour was tested in Node, in Chrome on a phone and in the app.

## Development environment notes (Windows)

- Shell is Git Bash plus PowerShell; `pkill` does not work in Git Bash. Stop stray test servers with PowerShell: `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'astro|mockapi' } | Stop-Process`.
- `website/opentagalog/README.md` has a long-standing uncommitted whitespace change; never commit it.
- The site's Worker CORS list allows `http://localhost:4321` and `https://localhost` (the app); use port 4321 when testing against the live Worker, or set `PUBLIC_AUDIO_API` to a local mock.
- Files are written with CRLF in the repo working copy; scripts that edit files should preserve the line endings of the file they change.
