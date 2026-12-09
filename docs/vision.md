# Open Tagalog Vision

This document keeps the product plan in the repository. The Charter defines the enduring mission; this file describes what we are building and in what shape.

## Goal

The most comprehensive, structured, free Tagalog course for English speakers, from absolute beginner (A0, not one word) to independent user (B2, CEFR).

## Core concept

The course is podcast-first. The format is inspired by courses such as Russland.Journal (Russian for German speakers): short episodes built around a dialogue, with transcript, translation, vocabulary and comprehension tasks. Open Tagalog applies this to Tagalog for English speakers, which to our knowledge has no free equivalent, and extends it into a full path with grammar, exercises, spaced repetition and mock exams. Content is written from scratch; only the idea is borrowed. The public About page describes this concept.

## What the learner gets

- A structured learning path of units and lessons: explanation, grammar, vocabulary, exercises and sample dialogues.
- Pronunciation guides with audio.
- Listening material in the style of podcast courses (short dialogues with transcript, translation, vocabulary and comprehension tasks), but placed inside a complete educational path.
- Mock exams per level, and playful formats: quizzes, flashcards, spaced repetition, games.
- A website that works well on desktop and mobile. A PWA first (installable, offline-friendly); a native app may follow later.
- Dictionary and grammar reference, cross-linked with lessons.

## How we build it

- **Single source of truth.** Lessons, vocabulary, sentences and exercises are structured data. Flashcards, quizzes, exams, dictionary entries and printable workbooks are generated from the same data.
- **Open formats.** Markdown/MDX and YAML/JSON validated by a schema. No proprietary backend.
- **No required accounts.** Progress is stored locally in the browser (export/import possible). Optional sync later, never required.
- **Quality gates.** Every Tagalog item has a review status. Nothing is marked reviewed until a native or fluent speaker has checked it.
- **Honest audio.** Only native speaker recordings are played. No computer voice, because it gets Tagalog stress wrong.

## Levels

| Level | Meaning |
|-------|---------|
| A0 | Absolute beginner: sounds, spelling, first words |
| A1 | Basic everyday communication |
| A2 | Routine tasks, simple descriptions |
| B1 | Independent use in familiar situations |
| B2 | Independent user: fluent interaction, abstract topics |

The levels follow the CEFR roughly, with A0 as our own name for pre-A1. How topics are ordered, and what we checked for Tagalog, is in [curriculum-framework.md](curriculum-framework.md). docs/course-plan.md maps the 180 planned lessons onto these levels.

## Non-goals

See the Charter: not a commercial product, no paywalls, no mandatory accounts, no mission drift.
