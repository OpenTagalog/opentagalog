# Curriculum framework

How Open Tagalog decides what is taught, at which level, and in which order.

## Principle

Tagalog has little standardisation compared with the big European languages. So we do not invent a structure from nothing: **we follow the order and level logic that established language institutes use for other languages, applied to Tagalog.** This is a rough alignment, not a certification.

## Levels

| Level | Meaning | Source of the idea |
|-------|---------|--------------------|
| **A0** | Absolute beginner: the sound system, stress, spelling and reading. No conversation yet. | Our own name for what the CEFR calls "pre-A1" (CEFR Companion Volume, 2020). We prefer "A0": it is shorter and clearer for learners. |
| **A1** | Basic everyday communication | CEFR |
| **A2** | Routine tasks, simple descriptions of the past and present | CEFR |
| **B1** | Independent use in familiar situations | CEFR |
| **B2** | Independent user: fluent interaction, abstract topics | CEFR |

C1 and C2 are not planned yet.

We follow the CEFR levels A1 to B2 **roughly**. No institute has tested Open Tagalog against the CEFR, and we do not claim an official level. See "Is there a CEFR for Tagalog?" below.

## What we take from other languages

Well-known institutes have worked out what a beginner needs first, in what order, for their languages:

- the **Goethe-Institut** (German; exam descriptions and the Start Deutsch 1 word list, with the "Profile deutsch" specification behind them),
- the **Instituto Cervantes** (Spanish; the "Plan curricular"),
- the **Council of Europe's Threshold Level** and the French **Niveau seuil** that grew from it.

We use them as **inspiration for topics and their order**, not as sources of text. We never copy their word lists, texts or exercises (their materials are copyrighted); we write Tagalog content from scratch, as the project rules require. I (the AI assistant) checked only the Goethe-Institut material online on 2026-12-09; the Cervantes and Niveau seuil documents were not read, only named from general knowledge. Anyone refining the plan should consult them directly.

### The typical A1 order

Courses for German, Spanish, French and others start remarkably alike, and so does ours:

1. greetings, introductions, personal details
2. numbers, time, days
3. family, people, describing
4. food and drink
5. home and daily routine
6. places, directions, transport, shopping
7. first sentences and questions (grammar in use)

A0 comes before all of this. It exists because Tagalog needs it more than German does: stress and the glottal stop change meaning (*BA-ka* is a cow, *ba-KA* is "maybe"), and Abakada spelling must be read aloud correctly from the first lesson.

## Everyday form first, rarely used native form as an extension

Rule (owner, 2026-12-17). Where Tagalog has a form that people really use in daily life and also another form that hardly anyone uses (typically an older or coined native word next to a borrowed, often Spanish-derived one, such as *Lunes* for Monday), the lesson teaches **the everyday form** as its main content. The rarely used form goes into **the same unit** as a clearly marked, optional **extension**, for learners who want to go deeper. A tourist or casual learner can skip it.

- The extension is a collapsed block in the lesson (`<details class="extension"><summary>Extension (optional): ...</summary> ... </details>`), titled "Extension (optional)".
- Nothing later in the course, no exercise in the main part and no episode may depend on extension content.
- Extension content needs a cited source and `review: draft` like everything else. If no reliable source exists, the extension is left out and the lesson says nothing about it; an extension is never guessed.
- The test for "everyday": what people actually say and write today, not what a purist list prefers. When unsure which form is everyday, ask a native speaker or leave it to the review.
- Examples: days and months, many numbers in time and money, some kitchen and household words.

## Can-do goals

The CEFR describes levels as "can-do" statements, not as word lists. Every lesson therefore starts with **objectives** written as what the learner can do afterwards (in the `objectives` field of the lesson). A unit's goals are the sum of its lessons' goals.

## Is there a CEFR for Tagalog?

Checked on 2026-12-09 by web search. Result: **we found no official CEFR-aligned curriculum, exam or word list for Tagalog or Filipino.**

- A 2024 article in a University of the Philippines journal says a proficiency assessment tool for Tagalog learners is conspicuously absent, and that the names Filipino, Tagalog and Tagalog/Filipino are used inconsistently. [journals.upd.edu.ph](https://journals.upd.edu.ph/index.php/archive/article/download/10542/9354)
- In the United States, Filipino is described with the ACTFL scale. The Southeast Asian Language Council publishes Filipino oral proficiency guidelines. [sealc.wisc.edu/filipino](https://sealc.wisc.edu/filipino/) A commercial online Tagalog proficiency test exists. [NYU SPS](https://sps.nyu.edu/professional-pathways/topics/language-proficiency-testing-online/tagalog-proficiency.html)
- The Philippine skills authority TESDA publishes language competency standards aligned to CEFR levels A1, A2 and B1. The search results did not show whether these are for Filipino or for English as a second language, and I did not read them. [TESDA A1 standard](https://www.tesda.gov.ph/Downloadables/CS/CS%20-%20Language%20A1%20Level%20v2.pdf)
- A Philippine senior high school guide (DepEd, "Mabisang Komunikasyon") refers to CEFR B2 expectations for Filipino and English together. [DepEd](https://www.deped.gov.ph/wp-content/uploads/MABISANG-KOMUNIKASYON-a_o-JUN-9.pdf)

I could not confirm whether any of these defines Tagalog-specific CEFR descriptors. If someone finds one, it should be read and compared with this plan. The CEFR itself, including the pre-A1 level, is described at [coe.int](https://www.coe.int/en/web/common-european-framework-reference-languages/history).

## What this means for the plan

- The unit order in [course-plan.md](course-plan.md) is our own design, shaped by the order above. It is not an official standard.
- A native speaker or Tagalog teacher should review the order before many lessons are written on top of it.
- Tagalog-specific needs that other languages do not have (stress, glottal stop, verb focus and aspect, *po/opo* politeness) are placed where a learner first needs them, and flagged for native review.
