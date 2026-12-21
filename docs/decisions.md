# Architectural Decisions

## 2026-07-30

### Markdown processor

Astro's `markdown.smartypants` option has been deprecated.

OpenTagalog uses the new Markdown processor configuration instead.

Smartypants remains disabled because enabling it currently causes mojibake (`Don’t`, `“`) when rendering MDX content collections on Windows.

Issue reported upstream:
https://github.com/withastro/astro/issues/17555

When the upstream issue is resolved, this decision should be revisited.

## 2026-07-30

- Use Astro Content Collections for lessons.
- Disable `markdown.smartypants` because of Windows mojibake issue during `render()`.
- Use `LessonLayout.astro` for all lessons.
- Store lessons as `.mdx`.
- Use reusable components for vocabulary cards and quizzes.
- Prefer HTML entities for UI icons instead of raw emoji in `.astro` files.
## 2026-10-31

### Lesson data format (`course` collection)

- New collection `course` in `website/opentagalog/src/content.config.ts`, loaded from the repo-root `content/course/` (matches the README folder plan). Lessons are MDX: prose in the body, structured data (vocabulary, dialogues, exercises) in validated YAML frontmatter. Flashcards, quizzes and exams will be generated from the same data.
- Every Tagalog item has `review: draft | reviewed` (default `draft`) and audio has `source: native | tts | none`. Draft items show a "draft, needs native review" badge.
- The legacy `lessons` collection (src/content/lessons/greetings.mdx) is left untouched for now. Decision pending with the owner: migrate it into `course` and remove it.
- Pages use the empty MainLayout, now filled in, with a new `site.css` (light and dark mode via CSS variables). Old `global.css` is unused by new pages.
- Exercise answer keys ship to the browser so exercises work offline (PWA goal). This is acceptable for a free course.
- Audio buttons use browser text-to-speech and are labelled as non-native.

### Legacy prototype removed

The prototype `lessons` collection, its pages and its components (LessonLayout, LessonCard, VocabularyCard, AudioButton, Quiz) were removed after the greetings lesson was migrated to `content/course/a0/001-greetings.mdx`. "Pakiusap" (listed as "Please" in the prototype) was not migrated because it needs native verification. `src/styles/global.css` is now unused.

### Hosting on GitHub Pages

The site is deployed by `.github/workflows/pages.yml` on every push to `main`, at https://opentagalog.github.io/opentagalog/. Astro `site` and `base` are set accordingly and all internal links go through `src/lib/url.ts`. If a custom domain is added later, set `base` to `/` and update `site`.

## 2026-12-07

### Podcast-first concept recorded

The owner's earlier planning (ChatGPT, no longer available) concluded that the course should follow the podcast-course model (Russland.Journal, for German speakers) for Tagalog and English speakers. Recorded in docs/vision.md and on the About page. "Nothing similar exists for Tagalog" is phrased as "we are not aware of" because it has not been verified.

### Pronunciation notation

Stress and length matter in Tagalog (for example `BA-ka` cow vs `ba-KA` maybe). The course uses the English-style respelling with capitals for the stressed syllable, and an optional IPA column (stress ˈ, length ː, glottal stop ʔ), added on the owner's request. This relaxes the earlier "no IPA in beginner lessons" rule: IPA stays optional and secondary. All IPA is draft until natively reviewed. Unit 0 holds the sounds and spelling lessons.

## 2026-12-08

### Progress tracking: local first, optional login later

The owner asked for a login that stores answers and completed lessons. The Charter says no mandatory accounts and no unnecessary data collection, and GitHub Pages is static (no server). Decision:
1. Now: progress is stored in browser localStorage (`opentagalog.progress.v1`, versioned JSON) with downloadable backup and import. No login, no server, no data collection. Implemented in `src/scripts/progress.ts`, shown on /progress and the course index.
2. Later, only if wanted: an optional opt-in account that syncs the same JSON to a backend. Needs a hosting/privacy decision (service choice, GDPR, cost) and must never be required to use the course. Candidates: a self-hostable open source backend, or sign-in with an existing identity provider.

### Optional sign-in storage (idea, not built)

If optional sign-in is added: Google Drive's hidden app-data folder can hold the progress JSON from a static site (browser-side OAuth, no server of ours). GitHub would need a small server for the OAuth secret exchange, so it is a worse fit. Local storage with backup file stays the default and must always work without any account.

### Podcast-style episode format

Episodes live in `content/episodes/<level>/NNN-slug.mdx` (collection `episodes`). One episode = one short dialogue (`transcript`: speaker, Tagalog, English, optional note), whole-episode `audio` (source native/tts/none), `keyPhrases` (feed the flashcards), `exercises` for comprehension (same types as lessons), plus MDX body for language notes. The page is listening-first: the transcript starts hidden, with show/hide for transcript and English, line-by-line playback, and slow/normal/fast. With no recording, playback uses the browser's synthetic voice and is labelled as such. When native recordings exist, they go in `website/opentagalog/public/audio/` and `audio.file` points to them (validated by `npm run validate`). Progress and completion reuse the local progress store under the key `episode/<id>`. Inspired by podcast courses such as Russland.Journal, content written from scratch.

### Decision: optional Google sign-in with Drive app-data storage

Owner decision (2026-12-08): use Google sign-in, since many apps do and progress data is tiny. Implemented as optional sync of the progress JSON to Drive's hidden appDataFolder (`drive.appdata` scope), browser-side only, merged per exercise by newest timestamp. Off until `GOOGLE_CLIENT_ID` is set in `src/lib/config.ts`; local storage plus backup file remain the default and must always work without any account. Setup in docs/google-sync-setup.md. Untested with real sign-in until a client ID exists.

## 2026-12-09

### Scoreboard and progress data model v2

Progress is now an event-summary record (`src/scripts/progress.ts`, version 2) kept in localStorage under the same key as version 1, which is migrated on load. Per exercise: right/wrong counters per device, last result, and the attempt count when first solved (`solvedAfter`, used for "tries until right" and "solved first try"). Per lesson/episode: completed flag with the time of the last toggle. Per flashcard: Leitner box, due time and per-device review counters. Daily activity counts per device feed the streak and the 14-day chart.

Counters are stored per device so that import and Google sync can merge them (per-device maximum, then summed) without losing or double counting answers; merging is idempotent. The newest completed/undo toggle wins. The old separate flashcard store is folded into progress. Matching exercises, which cannot be answered wrong, count as solved but are not scored. The scoreboard (`/progress`) computes everything in the browser from the saved data plus a build-time catalog of lessons, episodes, exercises and cards (`src/scripts/stats.ts`). Logic tests: `npm test`.

### Dictionary

Dictionary data lives in `content/dictionary/entries.yaml` (Astro `file()` loader) and is merged with lesson and episode vocabulary at build time on the `/dictionary/` page. Four organising views (topic, lesson or episode, Tagalog A to Z, English A to Z) plus search and filters, with the view stored in the address. The owner's word list was imported unchanged except for structure; 11 doubtful entries are flagged with `check` rather than corrected, because we must not invent facts about Tagalog. Four crude anatomy words are marked `sensitive` and hidden unless the reader opts in, in line with the style guide's all-ages rule. Verb tense "rules" from the notes were left out of the dictionary pending a reviewed grammar lesson. Details in docs/dictionary.md.

### Flashcards come from the dictionary; homographs stay separate

Flashcards now use the merged dictionary (`src/lib/dictionary.ts`), so a card exists for every entry, with decks by topic or lesson and a direction setting. Card progress is keyed by dictionary entry id; earlier lesson-based ids are migrated on load (`renameCard`). The merge of lesson vocabulary into dictionary entries requires matching Tagalog and overlapping English, so words that share a spelling (baka: cow / maybe) are kept apart. The scoreboard's card totals use the same entries.

## 2026-12-09

### No computer voice

Browser text-to-speech was removed everywhere (lessons, episodes, dictionary, flashcards). It pronounced BA-ka and ba-KA the same, which teaches the wrong thing in a course that depends on stress. Until native speaker recordings exist the site has no audio and says so. Episodes without audio show the transcript by default; with a native recording the player appears and the transcript starts hidden (listen first). `audio.source: native` plus a file is the only way audio plays; `tts` remains in the schema only so old data validates and is not played. A native speaker recording workflow is being designed.

### Native speaker recordings built (2026-12-10)

Built the roles and recording system from docs/native-audio-plan.md. A Cloudflare Worker (`worker/`) verifies Google sign-in, issues 30 day session tokens, keeps the list of native speakers (admin only, by Google email), and stores and serves recordings. The site shows a play button to everyone where a recording exists, and a `+` (or re-record) button only to the admin and native speakers. Recordings are keyed by dictionary entry id, so words with the same spelling get separate recordings, and a word recorded once is heard in the dictionary, lessons and flashcards. Episode and dialogue lines have their own keys.

Change from the plan: recordings are stored in Cloudflare KV rather than committed to the repo, which avoids a GitHub token. The browser converts the phone recording to 22 kHz mono WAV (trimmed, level-adjusted), so playback works on every device without server-side conversion. A speaker must accept the recording terms (CC BY-SA 4.0, removable on request) before the first upload. The feature is off while `AUDIO_API` is empty. Tests: `scripts/test-worker.mjs` (30 checks, in `npm test`). A local stand-in server for trying the interface: `scripts/dev-audio-server.mjs`.

### FLAC storage, files tools and per-person rights (2026-12-11)

Recordings are stored as FLAC (compressed lossless, mono 44.1 kHz 16 bit), encoded in the browser with `@audio/encode-flac` (libFLAC compiled to WebAssembly, MIT, loaded only when someone records). Browsers play FLAC natively, so no server conversion is needed. People with the **Files** right can download a recording, edit it in any audio editor and upload the edited FLAC or WAV; the service checks the file's real format and size.

The earlier single "native speaker" role became three rights set per person by the admin: **Record**, **Files**, **Delete**. Anyone who signs in on the Recorders page is listed (capped at 200) with no rights until ticked, which gives the admin a dashboard of who signed in without asking for email addresses by hand. This stores the email of people who choose to sign in there, so the privacy page says so. Learners never sign in to the service. Rights are enforced by the service on every request; the pages additionally re-check them on load so the buttons follow changes. The worker keeps accepting entries from before rights existed. Tests: 44 checks in `scripts/test-worker.mjs`.

## 2026-12-10

**Decision:** more than one admin is possible through an `admin` right in the people list; the admin set as a server secret stays the only account that cannot be edited or removed.

**Why:** the owner wanted to appoint a second admin. Keeping the secret admin as an unchangeable root means nobody can lock the owner out. An admin right implies all other rights.

## 2026-12-09 – Levels and unit order

**Decision:** A0 means sounds, stress, spelling and reading only. Greetings and introductions start A1, as in the beginner courses of other languages. A1 to B2 follow the CEFR roughly. Topic order follows the beginner order of other languages (Goethe-Institut, Instituto Cervantes, Threshold Level / Niveau seuil as inspiration only, never copied). No official CEFR for Tagalog was found. See docs/curriculum-framework.md.

**Why:** the owner speaks several languages and wants the plan to match how learners of those are taught. Stress and spelling need their own foundation level in Tagalog. Lesson ids come from file paths, so moving a lesson between levels by editing its `level` and `unit` fields keeps saved progress.

**Follow-up:** the unit order needs review by a native speaker or Tagalog teacher. Verb aspect basics were moved from the old Unit 8 into A1 Unit 7 and need native review before lessons are written.

## 2026-12-11 – Recorders volunteer themselves

**Decision:** signing in with Google only proves identity and stores nothing server-side. A person becomes visible to the admin only by ticking "I want to be a voice recorder" in the Account menu (after a warning). Unticking removes them and ends their rights; their recordings stay online (CC BY-SA 4.0). Who made each recording is kept in a private `authors` map in the service, never in the public manifest. Sync to Google Drive is a separate optional tickbox and keeps its token in session storage for the tab only.

**Why:** keeps learner emails off our server (privacy principle, and the privacy page stays true), keeps the admin's list small, and gives accurate recording counts. The earlier count was uploads, so re-records were counted again.

**Open idea, not built:** choosing between several voices per word ("Female 1", "Male 1"). It needs several recordings per word and is to be discussed first.

## 2026-12-12 – Voices, accents and feedback

**Decision:** recordings are stored per word per voice. A voice is a random code owned by one person and is the only slot that person can write to, download from or delete from; only the admin can touch other voices. Recorders may add optional public details: higher/lower voice, female/male, mother tongue (Tagalog as mother tongue by region, or another language, meaning Tagalog as a second language) and island group. Regional language lists follow Wikipedia and are open to native correction; Caviteño is the Chavacano variety and sits in the second-language group, while Cavite as a Tagalog region sits in the first. Second-language speakers are allowed as voices; the project rule changed from "native speaker recordings" to "recordings by real people, labelled by mother tongue", still never a computer voice. A person leaving can delete their recordings or keep them under the code, no longer linked to their email. Recordings are never committed to git (history cannot be purged). Feedback goes by email through smtp2go; nothing is stored. Admin can delete any recording and purge a voice, to honour removal requests.

**Why:** the owner wants several voices later, a learner-chosen or random-but-sticky default, and a fixed cast for dialogues, so the storage had to be right while there were only 17 recordings. Own-slot enforcement removes the risk that one recorder overwrites another.

**Update 2026-12-12:** the learner's voice preference is built (a menu section that appears only when two or more voices have recordings): automatic (random among mother-tongue Tagalog voices, picked once and kept), one chosen voice, or mixed with optional pitch, gender and accent filters; a preference only, with fallback to any voice that has the word; stored in the browser and carried in the Drive progress file, newest change wins. The map also draws, as a dashed outline, the area where Tagalog is the mother tongue (draft, from Wikipedia: Metro Manila, Aurora, Bataan, Batangas, Bulacan, Cavite, Laguna, Nueva Ecija, Quezon, Rizal, Marinduque, Mindoro).

**Not built yet (earlier note, preference now done):** the learner's voice preference (preferred voice, mixed, random but sticky default among mother-tongue Tagalog voices, fallback when a voice lacks a word, settings stored in the browser and in the Drive progress file), the dialogue cast (per-line recordings, specific voices per role, play dialogue), and the island map in Help (a simple SVG from public-domain Natural Earth data, three island groups).

## 2026-12-13 – Clear versions and removal requests

**Decision:** single words can have a second, clear recording per voice (slow and careful, stressed syllable clearly stronger, still believable; optional; needs the natural one first). Words with one get two play buttons at most, whatever the number of voices; the clear button uses the voice just heard when it has one. A person who wants their recordings removed makes a deliberate request: two confirmations (the first states the impact, the second needs the word REMOVE), the recordings go offline at once and are kept for 28 days, then a daily job deletes them. The admin is emailed when it starts, 3 days before and at the end, can restore or delete now, and no new recordings are accepted while a removal is pending. Leaving the recorder list never deletes recordings.

**Why:** recordings are published under CC BY-SA 4.0 and learners rely on them, so deleting must not be an easy click; but a person's voice is personal data and erasure requests should be honoured without undue delay, which a short fixed waiting period and a gentle conversation with the admin respect (the owner considers 4 weeks acceptable in the Philippines and the EU; not legal advice). Only real recordings are used for the clear version; a slowed-down copy was heard and rejected.

## 2026-12-14 – Learner practice recording

**Decision:** learners get a microphone button and a replay button next to single words that have a native recording, to compare their own voice with the speaker by ear. Recording is local only: held in browser memory, replaced by the next attempt, never uploaded or stored, gone when the page closes; stops after 5 seconds; hidden where the browser cannot record. Phrases and dialogues have none. No automatic scoring or pitch display.

**Why:** hearing yourself is the cheapest way to notice stress errors (BAka vs baKA) and costs no server, no storage and no privacy burden. The site cannot judge correctness, so feedback is left to private lessons with native speakers (an idea for later, not decided: the site would at most list offers, with booking and payment between speaker and learner).

## 2026-12-17 – Installable web app with offline use

**Decision:** the Android app is the website as a PWA, not a native app and not (yet) a Play Store listing. A hand-written service worker (generated per release by scripts/make-sw.mjs, no libraries) keeps all pages offline; recordings are saved only on request, per lesson, unit or dictionary topic, for every voice (natural and clear) so playback never depends on which voice is picked, and stored once however many groups need them. Saved audio and the list of what was saved stay in the browser; the last manifest and voices list are kept so play buttons appear offline. The icons are generated placeholders.

**Why:** one codebase, no store fees or review, works on Android and iPhone, stays editable without AI. The service worker only reads (never sends anything) and ignores sign-in, uploads and feedback. A Play Store wrapper (TWA, $25 one-time) can be added later around the same PWA; it needs the owner's yes because it costs money.

## 2026-12-17 – Android app with Capacitor, distributed as an APK

**Decision:** a standalone Android app wraps the website with Capacitor (app/), so offline use no longer depends on the owner's browser (Firefox's storage settings and installed-app behaviour were unreliable). The site is built in an app mode into the app itself; no Google sign-in inside the app (Google does not allow it in an embedded web view); sync and recorder tools stay on the website. Distribution is an APK on GitHub Releases, no store, no fee; iPhone keeps the web version. App id `io.github.opentagalog.app` is permanent once published. The audio service allows the origin `https://localhost` (the app). Android backups are off.

**Update 2026-12-17:** the app has Google Drive sync after all, through the phone's own account picker (Capacitor plugin `@capgo/capacitor-social-login`, Android Credential Manager) with the same Drive file and merge as the website. This needs an Android OAuth client per signing key in Google Cloud: one exists for the debug key; the release key needs its own before the first public APK. The recorder sign-in also works in the app: the account picker returns the same Google identity token the website uses, the audio service needs no change, and recording, FLAC encoding and upload all run in the app's web view (convenient for recorders). In the app "signed in" is a remembered setting (the access token itself lives an hour); the token is renewed by asking the plugin again with the account picked automatically when only one account exists, and the app syncs on open (at most every 10 minutes) and shortly after progress changes. The website keeps the manual sign-in.

**Signing key (not yet created):** test builds use Android's automatic debug key and must never be published, because an app signed with another key cannot be updated over them (users would have to uninstall and lose their progress). Before the first public APK a release key is created by the owner (they type the password, it is never shared) and stored in a private GitHub repository in the organisation plus one offline copy; the password is kept in the owner's password manager, never in the repository.

## 2026-12-17 – Everyday form first, native form as extension

**Decision:** when Tagalog has an everyday (often Spanish-derived) form and a rarely used native or older form, lessons teach the everyday form as the main content and put the rare form in the same unit as an optional, collapsed extension with a cited source. Nothing else depends on the extension. If no reliable source exists, the extension is left out. For the days and months, the sources found agree that the everyday names are Spanish-derived (only *Linggo* is an exception) and none gave a native set, so the Unit 2 lessons on them carry no extension yet.

**Why:** the owner wants casual learners and tourists to learn what people say, while keeping the deeper material available for those who want it.

## 2026-12-17 – Episodes follow the course (soft guidance, optional hiding)

**Decision:** an episode requires the lessons that first teach the words of its transcript (computed at build time by src/lib/episode-needs.ts; lesson level, not unit level, so a unit can grow without un-completing anything). Every episode shows a status ("Ready for you" or "Better after you complete: ..." with links) and can always be opened. The optional setting "Follow the course" (off by default, for everyone, no account needed) hides episodes whose lessons are not all completed, so they appear as the learner progresses. The setting is stored with the progress, in the backup file and in the Drive file (newest change wins). Words no lesson teaches yet do not block an episode; scripts/audit-episodes.mjs lists them.

**Why:** the course and the episodes should feel in sync without locking anyone out (heritage speakers, people who skip lessons, honest self-reporting). Progress can be lost when browser data is cleared, so a hard lock would punish learners; hiding is opt-in and recoverable (untick it, or restore from sync or a backup file).

## 2026-12-17 – First public APK before the release key (owner's decision)

**Decision:** the first APK (0.1.0) is published on GitHub Releases now, signed with the debug key, which is the key registered for Google sign-in. The website says plainly that it is an early test version, that a later version signed with the real key will require uninstalling the old app first, and that progress stored only in the app is then lost unless sync or a backup file is used. A release build is used (not debuggable); minifying is off until it is tested with the sign-in plugin.

**Why:** the owner prefers learners and testers to have the app now over waiting for the key; the cost (one uninstall later) is known and explained. This replaces the earlier rule "never publish a test-key APK".

## 2026-12-18 – Native review workflow

**Decision:** a new right "review" lets appointed native speakers mark items correct or suggest a change. The review unit is a vocabulary row, a dialogue, an exercise, a transcript, or the explanation text of a lesson or episode, identified by a stable id and a hash of its exact text (src/lib/review-hash.mjs, shared by the build and the apply script). One reviewer marking an item correct, with no open suggestion, makes it reviewed; editing the text reopens it. Suggestions are never applied automatically and reviewers cannot edit texts: the admin reads each one, may open it as a GitHub issue from the browser (pre-filled new-issue link, so no token is stored anywhere and the issue shows only a pseudonymous reviewer code), and marks it used or not used, which emails that reviewer. scripts/apply-reviews.mjs copies reviewed items into the content files as `review: reviewed` so the files stay the long-term source of truth.

**Why:** AI-written Tagalog must be checked by native speakers (CLAUDE.md), but natives are not git users, and direct editing of a public learning site is risky. Reviews are stored with the exact text so "reviewed" never means "reviewed an older wording". Reviewer emails are kept only for the notification and are visible to the admin only.

## 2026-12-18 – The debug key is the permanent signing key

**Decision (owner):** no separate release key is made. The Android debug key of the owner's PC (alias androiddebugkey, SHA-1 55:5B:0D:A2:..., valid until 2056) signs every release and stays the permanent key. Updates therefore install over older versions without uninstalling, and the Google sign-in fingerprint registered for it stays valid. The key file is backed up in the owner's private GitHub repository HikeAndMap/dev-keys (folder opentagalog/, with a README on restoring it); never in a public repository. Release builds are not debuggable. This supersedes the notes above about a future release key and about uninstalling when it exists.

**Why:** the app is distributed as an APK, not through a store, so there is no reason to change the key and every reason not to (a changed key forces every user to uninstall and lose what is stored only in the app). The risk is losing the file or leaking it; the private repository answers the first, and the file never leaves private places. If a store listing is ever wanted, a new key is made then, with a one-time reinstall.

## 2026-12-18 – Teachers page: connect only, no payment

**Decision (owner):** learners can write to native-speaker teachers who offer live lessons, and that is all. Open Tagalog does not arrange lessons, take bookings, track or hold payment, mediate disputes or provide video. Teachers and learners agree on lessons, price, payment and tools themselves. Teachers apply, the admin approves them after confirming they are 18 or older (the page tells learners this, so approval needs the admin's explicit confirmation; no copy of any ID is kept, only the approval date). A signed-in learner (18+, ticked) writes through the site; the message is emailed to the teacher with the learner as Reply-To and is not stored. Reports go to the admin by email.

**Why:** a first plan (issues 73 to 77) had booking, Jitsi rooms, ratings, payment tracking and disputes. Checking payment providers (PayMongo, Xendit, HitPay) showed that holding or splitting money needs a registered entity and verified teacher accounts, and Jitsi's public server needs a Google login for the host. Without money the project stays a free educational site with an optional contact feature, and keeps its rule of storing nothing about learners. The charter was changed accordingly (issue 72).

**Decision (owner):** optional practice exams instead of hand-written ones. Questions are generated in the browser from the lessons' vocabulary and dialogue lines (single source of truth) and drawn at random on every start, so exams can be repeated without limit and new lessons get exam questions automatically. Sizes: check-up (10 questions, every 3 lessons), exam (20, every 5), unit test (30). About 70% of the questions come from the covered lessons and 30% from earlier ones; items missed before come back more often. Marking is automatic only for what can be marked reliably: choices, typed words and fixed phrases (capitals, spaces and . , ! ? are ignored; the wrong letters are shown in red), sentence tiles and matching. Free translation of longer text is not auto-marked. 80% earns a star; no pass or fail, nothing is locked (with Follow the course on, exams are hidden until their lessons are completed, like episodes). Attempts are stored with the progress (merged by id, newest 300 kept). Listening and speaking are left out because they need native speakers; reading texts with questions come later in the difficulty ladder (episodes are the first candidates), and level mock exams (A0, A1) later still.

**Why:** hand-writing five exams per three lessons would mean over a hundred exams for A1 alone. The questions inherit the draft status of the lessons, and improve as native reviewers correct them.

## 2026-12-21 – Review and recording progress on the Course overview

**Decision:** the Course overview counts, per lesson, every review item of the lesson page (page text, each word, each dialogue, each exercise) and every recordable key (the dictionary entry of each word and each dialogue line). An item counts as reviewed when the content file says `reviewed` or when a stored native review matches the hash of its exact current text, the same rule the lesson pages use. A lesson's label becomes "reviewed by a native speaker" only when all its items count as reviewed. Unit and course totals count a recording key once, even when the word appears in several lessons.

**Why:** the overview should agree with what learners see inside the lessons without waiting for `apply-reviews.mjs` to be run, and a recording belongs to a dictionary entry, so counting it per lesson would inflate the totals. The build embeds only ids and hashes of items still draft in the files (about 100 KB for the page), and the browser uses the kept copies of the reviews and the recordings list, so the page stays correct offline and in the app without extra requests.

