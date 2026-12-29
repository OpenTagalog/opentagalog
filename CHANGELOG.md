# Changelog

## Unreleased

- Android app 0.6.1 released: plain-words explanation of stress, length and glottal stop; the review lock for whole lessons

- Review: the "Correct" button for a whole lesson or episode is locked until every other item on that page is marked correct, and the page only shows "reviewed by a native speaker" then (apply-reviews.mjs follows the same rule). Reviewers see their own marks at once; the buttons next to the title have normal text size

- Lesson A0 "Sounds, Stress and Length": stress, length and the glottal stop are explained in plain words, with English try-it examples and a small table of the IPA signs (still draft, needs native review)

- Android app 0.6.0 released: includes the Teachers page, answerable matching exercises, live review and recording progress in the course overview

- Matching exercises in lessons and episodes can now be answered: choose a meaning for each row and press Check; each row is marked right or wrong and the answer is scored. Before, they listed the finished pairs and were saved as correct when the explanation was opened (those old entries are no longer shown as "correct")

- Native reviews written into the content files: 87 items in 17 lessons now carry `review: reviewed` (A0 lessons 000 to 002, most of A1 lesson 003, and the page text of A1 lessons 004 to 010). `scripts/apply-reviews.mjs` fixed: it never matched page-text reviews, because it hashed the lesson or episode text with its leading newline while the site hashes it trimmed

- Course overview: live native review and recording progress. Each lesson shows a line such as "9/14 reviewed · 6/20 recorded" (parts checked by a native speaker: page text, words, dialogues, exercises; words and dialogue lines with a native recording), each unit and the whole course get a total, and a lesson's "draft, needs native review" label turns into "reviewed by a native speaker" once every part matches the stored reviews (a partly reviewed lesson keeps the draft label and shows the count). The build embeds each lesson's review items (ids and text hashes) and recording keys; the page compares them with the stored reviews and the recordings list, which are both kept on the device, so it also works offline and in the app. A word taught in several lessons counts once in the totals. Before, the overview showed every lesson as draft and nothing about recordings

- Teachers page (new): learners can write to native-speaker teachers who offer live lessons. Teachers apply with a short profile (name, introduction, lesson details, mother tongue, region); the admin approves them on the Recorders page only after confirming they are 18 or older, and the page tells learners so. A signed-in learner (18+ and understanding that the teacher sees their email address) sends a message that is emailed to the teacher with the learner as Reply-To; nothing is stored. Report button (mail to the admin), pause and remove for teachers, limits per day. No booking, no payment, no video: Open Tagalog only connects. Needs the Worker deployed. Privacy page updated

- Charter and README: Open Tagalog may connect learners with native-speaker teachers who offer live lessons (issue 72). It only connects: no booking, no payment, no money handled, no cut. The course stays 100% free

- The app shows its own version number at the bottom of every page

- Android app 0.5.0 released: checks for a newer version at start (see App updates below)

- Admin: "View the site as a learner" tickbox in the Account menu (only shown to the admin, saved on this device only, never synced). On: Follow the course is offered and applies (episodes and exams appear as lessons are completed) and the review buttons are hidden; off: the admin sees everything as before

- App updates: the download page ("App & offline") shows the latest app version and its publication date (read live from the GitHub release). From the next app release on, the app checks once per start whether a newer version exists and shows a bar with a Download link (and "Later"); it never installs by itself, sends nothing about the learner and stays silent when offline. The app learns its own version from `versionName` in build.gradle at build time. Apps up to 0.4.0 do not have the check, so the update bar first appears after people install 0.5.0 or later

- Docs: new docs/status.md (handoff: what exists, how to work and release, accounts, open items and next steps), linked from the README, CLAUDE.md and ROADMAP.md

- Exams (new, next to Flashcards): optional check-ups (10 questions, every 3 lessons), exams (20, every 5 lessons) and unit tests (30) for every unit, plus free practice by choice of lessons, unit or everything. Questions are generated at random from the lessons' vocabulary and dialogue lines every time (choose the meaning, choose the Tagalog, type it, build the sentence from tiles, match pairs), mixing in older words and bringing back missed ones; later units ask for more typing and sentence building. Right answers are green, typed mistakes show the wrong letters in red with the correct answer. 80% earns a star; every try is kept with the progress (backup file, sync). Missed words can be added to the flashcards. With Follow the course on, exams appear as lessons are completed. Reading and writing only (no listening or speaking). 607 items, 40 exams for A1

- Course: A1 is now fully written as drafts. Unit 6 (Building Sentences): 051 Personal Pronouns, 052 Demonstratives, 053 Possession, 054 Basic Sentence Structure, 055 Asking Questions, 056 Simple Commands, 057 Negation, 058 Common Everyday Expressions, 059 Beginner Conversation Practice, 060 Beginner Review. Unit 7 (First Verbs): 071 Introduction to Tagalog Verbs, 072 Actor Focus, 077 Verb Aspects, 078 Completed Aspect, 079 Progressive Aspect, 080 Contemplated Aspect. Unit 7 is the part that most needs a native check first (the plan said so: verbs needed native review before writing). Plus episodes 12 to 14 (Whose Is This?, Why Not?, What Did You Do Yesterday?), which use only words the lessons teach

- Course: Unit 5 (Getting Around) is complete as drafts: 041 Transportation, 042 Asking for Directions, 043 Giving Directions, 044 At the Market, 045 Shopping, 046 Money, 047 Ordering Food, 048 Restaurants, 049 Hotels, 050 Emergencies, plus episodes 10 (On the Jeepney) and 11 (At the Market), which use only words the lessons teach. Flashcards follow automatically. A1 now has 5 of its 7 units written; Units 6 (Building Sentences) and 7 (First Verbs) remain

- Course: Unit 4 (Around the House) is complete as drafts: 031 Rooms in a House, 032 Furniture, 033 Household Objects, 034 Food, 035 Drinks, 036 Fruit, 037 Vegetables, 038 Cooking, 039 Daily Routines, 040 Talking about Home, plus episodes 8 (At the Table) and 9 (Where Is the Key?), which use only words the lessons teach. The flashcards pick up the new words automatically. A1 now has 4 of its 7 units written; Units 5 to 7 are next

- Dates and times (issue 68): recorders see when each of their recordings was made (and the first time, when they re-recorded), in the list and in the recorder window; reviewers see when they marked an item or made a suggestion and when it was answered; the admin sees the time of every recording of a voice in the Review list, of every suggestion (made and answered) and a new "Marked correct" table with reviewer and time. Times are shown in the viewer's own time zone, for example 18 Dec 2026, 10:27. The audio service now keeps the first recording time (t0) when someone records again

- Android app: the current signing key is now the permanent key (backed up in the owner's private repository), so new versions install over old ones and nobody has to uninstall; the download page, README and release notes no longer warn about an uninstall

- Course: Unit 3 (People and Describing) is complete as drafts: 022 Friends, 023 Occupations, 024 Nationalities, 025 Languages, 027 Shapes, 028 Clothing, 029 The Human Body, 030 Describing People (with the existing Family Members and Colours, whose order moved to 6). The flashcards pick up all new words automatically (564 cards now)
- Episodes 4 to 7 (new, A1): Introducing a Friend, What Time Is the Class?, Do You Speak Tagalog?, A Rainy Day. They use only words the lessons teach (checked with scripts/audit-episodes.mjs), so the "needs these lessons" labels and Follow the course work for them

- Native review: new "Review" right (People table) for appointed native speakers. Draft labels get Correct / Needs a change buttons for reviewers, exercises show an answer key, and a Review page lists all 400+ items with a switch to hide what is reviewed. Items marked correct show a green "reviewed by a native speaker" label for everyone, bound to the exact text (a hash made at build time, so an edited text reopens the review). Reviewers' suggestions go to the admin's new Suggestions list on the Recorders page, with "Open as GitHub issue" (pre-filled, no token, no email in the issue) and Used / Not used, which emails the reviewer with the admin's note. scripts/apply-reviews.mjs writes `review: reviewed` into the content files from the stored reviews. Reviewers and recorders always see every episode

- Course: Unit 1 (Meeting people) is complete as drafts with lessons 005 Please and Thank You, 006 Excuse Me and Sorry, 007 Basic Politeness (po and opo), 008 Asking Someone's Name, 009 Saying Your Name and 010 Meeting New People (stress marks and the polite forms need native review)
- Voice recorders and the admin always see every episode: the Follow the course option is not offered to them and is ignored

- Android app: first public APK (0.1.0, early test version) on GitHub Releases with a download section on the App & offline page and a link in the README. Release build (not debuggable, not minified for now), signed with the debug key until the real release key exists, so later versions may need an uninstall first; the advertising-ID permissions that a library added were removed. scripts/build-apk.mjs release builds it and prints the SHA-256

- Episodes follow the course: every episode now says which lessons its words come from (worked out automatically from its transcript and the lessons, at build time) and whether it is ready for you or better after certain lessons, with links. New optional setting "Follow the course" (Episodes page and Account & settings): an episode then only shows once those lessons are marked completed. Off by default, so everything is visible. The setting is stored with the progress (backup file, synced Drive file; the newest change wins). Words no lesson teaches yet do not hold an episode back

- Course: Unit 2 (Numbers & Time) is complete as drafts: 012 Numbers 11 to 100, 013 Counting Objects, 014 Telling Time, 015 Days of the Week, 016 Months, 017 Dates, 018 Seasons and Weather, 019 Today, Tomorrow and Yesterday, 020 Calendar Practice. Everyday (Spanish-derived) names are taught for days, months and clock time. All stress marks of the new lessons need native review
- New content rule: everyday form first, rarely used native form as an optional collapsed extension in the same unit (docs/curriculum-framework.md, CLAUDE.md, decisions). No source for native day or month names was found, so those lessons have no extension

- scripts/audit-episodes.mjs: read-only audit of which course unit teaches the words of each episode (episode 1 needs A1 Unit 1, episode 2 Unit 1 plus three words no lesson teaches, episode 3 Unit 3)

- Progress backup: the file now also keeps the listening preference (restored on import), the Scoreboard shows the date of the last backup, the Account menu links to "Back up or restore progress", and in the Android app the backup button opens the phone's share sheet (a plain download does nothing in an app). New app plugins: @capacitor/filesystem and @capacitor/share

- Texts about where progress is kept are now accurate: in the Android app the notes next to "Mark lesson as completed" and on the course page say "on this phone and synced to your Google Drive" when sync is on (or "only on this phone"); other pages say "on this device" instead of "in this browser"

- Recorders page, admin: "Review" next to every voice in the All voices table opens a list of that voice's recordings (searchable) with Play, Download, Replace with edited file and Delete for the natural and the clear version, each with the voice and owner shown and a confirmation for replace and delete. Uses the existing admin rights of the audio service; no service change

- Recorders page: explains that everyone records in their own voice and that the play button plays the existing recording (usually another voice), and the learner practice microphone is hidden in the recorder list so it is not confused with the record button

- Recorders page, clear-versions list: when you have not recorded any word yet it now says that clear versions are added to words you already recorded naturally (and to choose the natural list first), instead of "0 of 278 words have your clear version" and "Everything in this list has a recording". The counter now counts your recorded words

- Account menu: the two Google things are now clearly separate. The first line says "Progress sync to your Google Drive is on" (instead of "Signed in with Google"), and the recorder sign-in in the app is labelled "Sign in as a voice recorder" with a note that it is not needed to learn or sync. Fixed text being cut off at the right edge of the menu on phones

- Android app: voice recorders can sign in (the phone's Google account picker) and record in the app, with the Recorders page and the recorder tools; recordings are the same as those made on the website. This replaces the earlier note that recording is done on the website only

- Android app: the Recorders page no longer shows a Google sign-in button that Google blocks; it explains that recording is done on the website, and the footer link to it is gone in the app

- Android app: Drive sync is remembered on the phone (no new tick after closing the app), the Google access is renewed through the phone's account picker when needed, a "Sync now" button was added, and the app syncs when it is opened (at most every ten minutes) and a few seconds after progress changes

- Account menu: after signing in for Drive sync, the first line says "Signed in with Google: your progress syncs to your Google Drive" instead of "Not signed in"

- Android app: "Sync my progress to my Google Drive" in Account & settings, using the phone's own Google account picker, with the same private Drive file and merge as the website. The recorder tools stay on the website

- Recorder window: a "Your saved recordings" section with Play natural and Play clear (your own voice), so recorders can hear and compare both. Help: new section "For voice recorders: natural and clear versions" with a comparison table, an example, how to record and good-to-know points

- Saved recordings now play offline in the Android app (and in browsers without a service worker): the page plays the saved copy from the device before asking the network, and keeps the last list of recordings and voices so the play buttons still show without a connection

- Android app: links to folders ("Start the course", the menu) now name the page file, because the app does not open a folder's index page by itself; before this every such link did nothing

- Android app (app/, Capacitor): the website built into an APK that works offline without any browser, with its own icon and microphone permission. App mode of the website (PUBLIC_APP=1): no Google sign-in, install links or service worker. The audio service now also allows the app's origin. Test builds only so far; the first published APK needs a release key (not created yet)

- Phone layout: the top bar now scrolls sideways on its own and the page below no longer moves with it; the Account & settings menu opens as a panel under its label that is never cut off or wider than the screen

- "Install the app" link in the footer and on the home page: starts the install in Chrome, Edge and Samsung Internet, otherwise opens the instructions (now also for Firefox and Samsung Internet); hidden inside the installed app

- Installable app (PWA) with offline use: web app manifest and icons (generated, "OT" on the site blue; replaceable), a service worker built after every release (scripts/make-sw.mjs) that keeps all pages offline and replaces them on each release, and "Save audio for offline" buttons on lessons, course units and dictionary topics that store every voice's recordings of those words (natural and clear) in the browser, once however many lessons use them. New "App & offline" page (install, what is saved, sizes, remove). Play buttons still appear offline (last manifest kept). Help and Privacy explain it

- Practise with your own voice: single words that have a native recording get a microphone button and a replay button. The attempt is kept only in browser memory (never uploaded or stored), a new attempt replaces the old one, recording stops after 5 seconds, and the button is hidden where the browser cannot record. Help and Privacy explain it

- Removing one's recordings is now a deliberate request: "Remove my recordings" in the menu, after an impact message (how many recordings and how many words would have none left) and a second confirmation where the person types REMOVE. The recordings go offline at once and are kept for 4 weeks, then a daily job deletes them. The admin is emailed when it starts, 3 days before and when done, and can restore or delete now. No new recordings while a removal is pending. Unticking the recorder box no longer offers deletion

- Clear versions of single words: each voice can add a second recording per word, slow and careful with the stressed syllable clearly stronger (optional; needs the natural version first). Words with one get a second, hollow-triangle play button that uses the same voice as the natural one when possible. The recorder window has a Natural/Clear choice, the Recorders to-do list has a list of clear versions still to record, and counts show clear versions. Dialogue lines have none
- Developer setting PUBLIC_AUDIO_API points a local build at a local copy of the service

- Added draft A1 lesson "Yes and No" (Unit 1, lesson 004): oo, opo, hindi, ba questions, hindi ko alam, hindi kita maintindihan. Phrases from the owner's word list; stress of the longer phrases needs native review

- Help map: the area where Tagalog is the mother tongue is now orange (with its dashed edge kept, so it is not shown by colour alone) and has a colour key
- Added draft A1 lesson "Saying Goodbye" (Unit 1, lesson 003), built from phrases in the owner's word list. Needs native review, especially the stress of mamaya, bukas and iyo. New A1 lessons go in content/course/a1/

- Account menu renamed "Account & settings". New "Voice for listening" setting, shown only when two or more voices have recordings: automatic (a voice picked at random among mother-tongue Tagalog voices and kept), one chosen voice, or mixed with optional pitch, gender and accent filters. A preference only, with fallback to any voice that has the word. Kept in the browser and in the synced Drive file (newest change wins). Playback follows it; with one voice nothing changes
- Help map: a dashed outline shows the area where Tagalog is the mother tongue (draft, from Wikipedia)

- Help: an island map (Luzon, Visayas, Mindanao) with hover highlight and click or keyboard selection that lists the languages, and so the accents, of each island group (draft, from Wikipedia, open to native correction). Shapes come from Natural Earth (public domain); scripts/map/make_island_map.py regenerates them

- Voices: every recorder has a voice code of their own and records only into it, so nobody can overwrite or delete someone else's recording (enforced on the server; only the admin can touch other voices). Recordings are stored one per word per voice; the existing recordings became one voice. Recorders can add optional public voice details (higher or lower voice, female or male, mother tongue, island group) in the Account menu; the admin sees all voices, can delete all recordings of one voice, and a person who leaves can take their recordings along. Learners see no change yet: the first voice plays
- Feedback: a Feedback link in every page footer opens a form whose message is emailed to the admin through smtp2go (nothing stored, spam limits, address kept as a hidden setting). Disclaimer "In development: errors may exist" in the footer and on the About page. Help explains voices and accents

- Account menu rework: signing in with Google is optional and stores nothing on our side. After signing in, the menu has two optional tickboxes: sync progress to Google Drive (Google's permission window only then) and "I want to be a voice recorder" (with a warning; unticking also warns). Only volunteers appear on the admin's People and rights list. The menu shows an icon and text for the state (waiting, recorder with rights and recording count, admin); Help explains the icons. The dropdown arrow is now a drawn icon instead of a typed character
- The service records who made each recording in a private map, so counts are real (re-records and deleted ones are not double counted); the public manifest never has emails

- New Account menu in the header of every page: Scoreboard, Sync progress with Google, Recorder sign-in, and (for recorders) who is signed in, Recorders and Sign out. The Scoreboard link moved there from the main menu; the footer Sign out link and the separate Recorders menu link were removed

- Added draft A0 lesson "Reading Borrowed Words" (Spanish and English loans in Filipino spelling). Needs native review: spelling rules and stress of the example words. This completes the planned A0 Unit 0

- Added draft A0 lesson "Stress and Meaning: BA-ka and ba-KA" with the pairs baka (cow, maybe) and gabi (taro, night). Needs native review, in particular that GA-bi means taro

- Added draft A0 lesson "The Glottal Stop and Reading Syllables" (needs native review, especially the table of marks above vowels)

- Added draft A0 lesson "Consonants and the Sound ng" (needs native review: the claims about unaspirated k p t and the tapped r in particular)

- Added docs/curriculum-framework.md (how levels and topic order follow the CEFR roughly and the beginner order of other languages; result of checking for a Tagalog CEFR: none found). Rewrote docs/course-plan.md by level: A0 is now sounds and spelling only, greetings and introductions start A1. Moved the existing greetings, numbers, family, colours lessons and the three episodes from A0 to A1 (lesson ids unchanged, so saved progress is kept)

- README links to the live site; the GitHub repository website and description now point to it too

- A Sign out link in the footer of every page while signed in as a recorder

- Recorders: ticking a right now asks for confirmation too

- Recorders: unticking a right now asks for confirmation, like Remove and ticking Admin

- Recorders: an **Admin** checkbox in the people table lets the admin appoint further admins (they manage the list and rights, never the server admin); a "Recorders" link appears in the main menu for people who have a session and some right

- Added 20 more drafted "Kitchen & Table" words (sandok, siyansi, sumpit, pinggan, sangkalan, kudkuran, salaan, kalan, hurno, kaserola, kawa, takure, pitsel, bandeha, lusong, lababo, gripo, garapon, bote, palamigan); 5 flagged `check`

- Added a drafted "Kitchen & Table" dictionary topic (12 words: kutsara, tinidor, kutsilyo, plato, mangkok, baso, tasa, kawali, kaldero, palayok, kusina, mesa), source `ai-draft`, all `review: draft`, no respelling until a native speaker confirms stress

- Added CLAUDE.md, docs/vision.md and a filled ROADMAP.md
- Added `course` content collection with review-status and audio-source fields
- Added course index and lesson pages, exercise components, MainLayout and site.css
- Added draft A0 Unit 1 lessons: Greetings, Introducing Yourself (need native review)
- Added /flashcards page: cards generated from lesson vocabulary, Leitner spaced repetition in local storage
- Migrated the greetings prototype into the course format and removed the legacy lessons collection
- Added GitHub Pages deployment workflow and base-path-aware links
- Wrote the About page and recorded the podcast-first concept in docs/vision.md
- Added scripts/validate-content.mjs (`npm run validate`) and ran it in CI
- Added optional IPA field and Unit 0 lesson "Sounds, Stress and Length"
- Added Help page (how to read pronunciation guides and IPA) and nav link
- Added local progress tracking (completed lessons, exercise answers) with /progress page, backup export and import
- Added podcast-style episodes: /episodes pages, listening-first player, key phrases in flashcards, first draft episode "Meeting Someone New"
- Added optional Google Drive progress sync (switched off until a client ID is configured) and docs/google-sync-setup.md
- Added Privacy page (needed for the Google OAuth consent screen) and footer link
- Enabled optional Google sync: Google Cloud project, consent screen, drive.appdata scope and OAuth client ID configured (app still in Testing mode)
- Published the Google OAuth app to production; optional Google sync tested end to end on the live site
- Added the Scoreboard (/progress): right/wrong, tries until solved, completion, flashcard mastery, streak, 14-day chart, needs-practice list; progress data model v2 with migration, per-device counters and merge; npm test
- Added Unit 0 lessons "The Five Vowels" and "The Abakada: Letters and Syllables", and A0 episode 2 "Excuse Me, Sorry, Thank You" (all draft)
- Added the Dictionary: 326 entries imported from the owner word list plus course vocabulary, organised by topic, lesson or episode, Tagalog A-Z or English A-Z, with search and filters; 11 doubtful entries flagged to verify
- Flashcards now come from the dictionary: decks by topic or lesson, Tagalog-first, English-first or mixed, review-first scheduling, keyboard shortcuts; earlier card progress migrates automatically
- Fixed the dictionary merging words that share a spelling (baka: cow and baka: maybe are now separate entries)
- Removed the computer (text-to-speech) voice everywhere: it cannot reproduce Tagalog stress
- Added lessons Numbers 1 to 10, Family Members, Colours, and episode 3 "Meeting the Family" (all draft)
- Added docs/native-audio-plan.md: design for native speaker recordings with admin and speaker roles
- Built native speaker recording: Cloudflare Worker service (roles, consent, upload, playback), recorder dialog with + and re-record buttons, Recorders page with a to-do list and speaker management, play buttons in lessons, episodes, dictionary and flashcards; switched off until the service is deployed
- Deployed the audio service to Cloudflare and switched native speaker recording on (admin: the owner; no speakers added yet)
- Recordings are now stored as FLAC (compressed lossless); people with the Files right can download, edit and re-upload them
- Admin dashboard on the Recorders page: everyone who signed in, with checkboxes for the rights Record, Files and Delete
