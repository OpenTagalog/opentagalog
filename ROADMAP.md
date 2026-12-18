# Roadmap

> **Current state and next steps are in [docs/status.md](docs/status.md).** The phase list below is the original plan and is older than the code (for example, A1 Units 1 to 7, exams, recordings, native review and the Android app already exist).

Status key: [x] done, [~] in progress, [ ] planned. The vision is in [docs/vision.md](docs/vision.md); the 180-lesson outline is in [docs/course-plan.md](docs/course-plan.md).

## Phase 0: Foundation

- [x] Charter, educational standards, contributing guide, style guide
- [x] Astro site with content collection, one draft lesson (greetings), basic components
- [~] Project guide (CLAUDE.md), vision, roadmap

## Phase 1: Content format and data schema

- [~] Lesson schema (frontmatter: id, unit, level, order, objectives, review status)
- [~] Structured data for vocabulary, sentences and exercises (single source of truth)
- [ ] Review-status and audio-source fields on every Tagalog item
- [x] Validation script in scripts/ (runs in CI before every build)
- [ ] Move to the planned content/ folder layout if needed

## Phase 2: Website skeleton and navigation

- [~] Shared layout, header, footer, responsive CSS, dark mode
- [ ] Course map (levels, units, lessons), previous/next navigation
- [ ] Draft/review badges, search

## Phase 3: A0 Unit 1, first complete unit

- [~] Sample A0 unit: sounds and spelling, greetings, introductions
- [~] Pronunciation lessons: Unit 0 drafted (Sounds, Stress and Length; The Five Vowels; The Abakada). Consonant sounds and spelling rules still to write
- [ ] Vocabulary, dialogues, exercises, answer keys with explanations
- [ ] Native speaker review of the unit

## Phase 4: Exercise engine, flashcards, spaced repetition

- [ ] Exercise types: multiple choice, fill in the blank, matching, ordering, typing
- [x] Flashcards generated from the dictionary: deck by topic or lesson, either direction, review-first scheduling, keyboard shortcuts
- [~] Spaced repetition: simple Leitner boxes in local storage done; export/import missing

## Phase 5: Mock exams

- [ ] Exam format and scoring per level
- [ ] Reading, listening, writing and speaking sections

## Phase 6: Audio and listening

- [ ] Audio file conventions and licensing (assets/audio)
- [ ] Native recordings workflow; labelled TTS as fallback
- [~] Podcast-style listening episodes with transcripts and tasks: format and first draft episode done, recordings missing

## Phase 7: Gamification

- [x] Scoreboard (/progress): right/wrong counts, attempts until solved, completion of lessons and episodes, flashcard reviews and mastery, streak, 14-day chart, needs-practice list; saved locally, merged on import and sync
- [x] Optional Google Drive sync: live and tested (docs/google-sync-setup.md); two-device merge still to verify
- [ ] Streaks, points, achievements (local only)
- [ ] Games built on vocabulary data

## Phase 8: PWA

- [ ] Web manifest, service worker, offline lessons
- [ ] Installable on phones

## Phase 9: Levels A1 to B2

- [ ] A1, A2, B1, B2 curricula mapped from docs/course-plan.md
- [~] Dictionary: first version live (350 entries, four views, search; docs/dictionary.md). Grammar reference still to do
- [ ] Printable workbooks
