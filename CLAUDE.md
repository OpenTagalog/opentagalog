# Open Tagalog: guide for Claude Code

Open Tagalog is an Open Educational Resource: a free, structured Tagalog course for English speakers, from A0 (absolute beginner) to B2 (independent user). Motto: "Making Tagalog accessible to everyone, everywhere." Repo: https://github.com/OpenTagalog/opentagalog

**Starting a new session? Read [docs/status.md](docs/status.md) first: it says where the project stands, how to work, and what to do next.**

Read first: [CHARTER.md](CHARTER.md), [EDUCATIONAL-STANDARDS.md](EDUCATIONAL-STANDARDS.md), [docs/style-guide.md](docs/style-guide.md), [docs/vision.md](docs/vision.md), [ROADMAP.md](ROADMAP.md), [docs/decisions.md](docs/decisions.md).

## Principles

- Learner first: when in doubt, optimize for the learner.
- Open by design: no paywalls, no mandatory accounts, minimal data collection, no vendor lock-in.
- Single source of truth: write content once (lessons, vocabulary, exercises), reuse it everywhere (pages, flashcards, quizzes, exams, dictionary).
- Automation first: validate, build and check content with scripts.
- Long-term thinking: every major decision should still make sense in ten years. Prefer plain files and open formats.
- The project must stay editable by humans without any AI system (Charter, "No Artificial Intelligence Dependency").

## Folder structure

```text
content/     Educational materials: course/ (lessons), episodes/ (podcast-style listening episodes)
website/     Astro site, in website/opentagalog/
assets/      Shared resources, audio, images (planned)
scripts/     Automation and validation tools (planned)
docs/        Architecture, decisions, plans, style guide
```

Root files: README, CHARTER, EDUCATIONAL-STANDARDS, CONTRIBUTING, CODE_OF_CONDUCT, ROADMAP, CHANGELOG, LICENSE (MIT), LICENSE-CONTENT.md (CC BY-SA 4.0).

## Tech stack

Astro 7 (static output), Astro Content Collections, MDX, TypeScript. Node >= 22.12. No client framework yet; keep JavaScript minimal.

## Commands

Run from `website/opentagalog/`:

```bash
npm install
npm run dev       # dev server on localhost:4321
npm run validate  # content checks (ids, audio files, pronunciation); runs in CI
npm test          # progress, merge and scoreboard logic tests; runs in CI
npm run build     # static build to dist/, must pass before every commit
npm run preview
```

Astro's own `website/opentagalog/CLAUDE.md` suggests `astro dev --background`.

## Conventions

- Lessons contain educational content only; presentation lives in reusable components.
- `markdown.smartypants` stays disabled (Windows mojibake, see docs/decisions.md). Use HTML entities, not raw emoji, in `.astro` files.
- Beginner pronunciation uses simple English respelling (`koo-moos-TAH`), no IPA. IPA only in advanced dictionary or grammar pages.
- Every Tagalog example has an English translation. Vocabulary has English, Tagalog, pronunciation.
- Record non-obvious decisions in docs/decisions.md. Update CHANGELOG.md.
- Small commits on feature branches. Standing permission from the owner (2026-12-07): push, open PRs, merge to main and let the GitHub Pages deploy run without asking each time, so the live site always matches main. Still ask before force pushes, deleting existing content or history, or anything costing money.

## Licensing rules

- Code: MIT. Content (lessons, exercises, graphics, audio): CC BY-SA 4.0. Keep both intact.
- Never copy text, audio or exercises from other courses. Structure and ideas may inspire; write content from scratch.
- Cite sources for factual linguistic claims where practical.

## Tagalog content must be flagged for native review

Claude is not a native speaker and must not invent facts about Tagalog.

- Every Tagalog sentence, translation, example, pronunciation note and grammar claim written by an AI carries `review: draft` in its data (see the content schema) until a native or fluent speaker sets it to `reviewed`.
- Draft content shows a visible "draft, needs native review" marker on the website.
- Audio: only recordings by real people are played, labelled by the speaker's mother tongue (Tagalog as mother tongue or as second language). Do not add text-to-speech or any computer voice: it cannot reproduce stress (BA-ka vs ba-KA). Until a recording exists, set `audio.source` to `none`.
- If unsure about a form, leave it out or mark it `uncertain` rather than guessing.
- Everyday form first, rarely used native form as an optional extension in the same unit (rule in docs/curriculum-framework.md): teach what people really say; put the barely used alternative in a collapsed "Extension (optional)" block, with a source, never required by later content.
