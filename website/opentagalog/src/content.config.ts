import { defineCollection, z } from "astro:content";
import { file, glob } from "astro/loaders";

// Every Tagalog item carries a review status. AI-written content is "draft"
// until a native or fluent speaker sets it to "reviewed".
const review = z.enum(["draft", "reviewed"]).default("draft");

const audio = z
    .object({
        source: z.enum(["native", "tts", "none"]),
        file: z.string().optional(),
    })
    .default({ source: "none" });

const vocabulary = z.object({
    id: z.string(),
    tagalog: z.string(),
    english: z.string(),
    pronunciation: z.string(),
    ipa: z.string().optional(), // IPA, e.g. /ʔuˈmaɡa/; stress ˈ, length ː, glottal stop ʔ
    pos: z.string().optional(),
    register: z.enum(["formal", "neutral", "casual"]).optional(),
    note: z.string().optional(),
    audio,
    review,
});

const dialogue = z.object({
    id: z.string(),
    title: z.string(),
    lines: z.array(
        z.object({
            speaker: z.string(),
            tagalog: z.string(),
            english: z.string(),
        }),
    ),
    audio,
    review,
});

const exercise = z.discriminatedUnion("type", [
    z.object({
        id: z.string(),
        type: z.literal("multiple-choice"),
        prompt: z.string(),
        choices: z.array(z.string()).min(2),
        answer: z.number().int().min(0),
        explanation: z.string(),
        review,
    }),
    z.object({
        id: z.string(),
        type: z.literal("fill-blank"),
        prompt: z.string(), // use ___ for the blank
        answers: z.array(z.string()).min(1), // accepted answers
        explanation: z.string(),
        review,
    }),
    z.object({
        id: z.string(),
        type: z.literal("match"),
        prompt: z.string(),
        pairs: z.array(z.object({ left: z.string(), right: z.string() })).min(2),
        explanation: z.string(),
        review,
    }),
]);

const course = defineCollection({
    loader: glob({
        pattern: "**/*.mdx",
        base: "../../content/course",
    }),
    schema: z
        .object({
            title: z.string(),
            description: z.string(),
            level: z.enum(["A0", "A1", "A2", "B1", "B2"]),
            unit: z.number().int().min(0), // 0 = sounds and spelling
            order: z.number().int().positive(),
            objectives: z.array(z.string()).min(1),
            review,
            vocabulary: z.array(vocabulary).default([]),
            dialogues: z.array(dialogue).default([]),
            exercises: z.array(exercise).default([]),
        })
        .superRefine((lesson, ctx) => {
            lesson.exercises.forEach((ex, i) => {
                if (ex.type === "multiple-choice" && ex.answer >= ex.choices.length) {
                    ctx.addIssue({
                        code: "custom",
                        path: ["exercises", i, "answer"],
                        message: "answer index is outside choices",
                    });
                }
            });
        }),
});

// Podcast-style listening episodes: one short dialogue per episode, listened to
// first, then read with translation, then practised with comprehension tasks.
const episodes = defineCollection({
    loader: glob({
        pattern: "**/*.mdx",
        base: "../../content/episodes",
    }),
    schema: z.object({
        title: z.string(),
        description: z.string(),
        level: z.enum(["A0", "A1", "A2", "B1", "B2"]),
        number: z.number().int().positive(),
        topic: z.string(),
        audio, // whole-episode recording; source "none" until real audio exists
        review,
        transcript: z
            .array(
                z.object({
                    speaker: z.string(),
                    tagalog: z.string(),
                    english: z.string(),
                    note: z.string().optional(),
                }),
            )
            .min(1),
        keyPhrases: z.array(vocabulary).default([]),
        exercises: z.array(exercise).default([]),
    }),
});

// Dictionary: one YAML list, the source of truth. Lesson and episode vocabulary is merged in at build time.
const dictionary = defineCollection({
    loader: file("../../content/dictionary/entries.yaml"),
    schema: z.object({
        tagalog: z.string(),
        english: z.string(),
        kind: z.enum(["word", "phrase", "verb"]),
        topics: z.array(z.string()).min(1),
        pronunciation: z.string().optional(),
        ipa: z.string().optional(),
        forms: z.object({ past: z.string().optional(), present: z.string().optional(), future: z.string().optional() }).optional(),
        note: z.string().optional(),
        check: z.string().optional(), // a doubt to resolve before the entry is trusted
        sensitive: z.boolean().default(false), // hidden unless the reader opts in
        source: z.string().default("owner-notes"),
        review,
    }),
});

export const collections = {
    course,
    episodes,
    dictionary,
};
