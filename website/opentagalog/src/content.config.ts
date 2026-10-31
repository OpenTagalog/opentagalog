import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

// Legacy prototype lessons (free-form MDX). Superseded by `course` below.
const lessons = defineCollection({
    loader: glob({
        pattern: "**/*.mdx",
        base: "./src/content/lessons",
    }),
    schema: z.object({
        title: z.string(),
        description: z.string(),
        level: z.string(),
    }),
});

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
            unit: z.number().int().positive(),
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

export const collections = {
    lessons,
    course,
};
