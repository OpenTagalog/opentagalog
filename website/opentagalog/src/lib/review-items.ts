// The units a native reviewer checks, with stable ids and a hash of their exact text (build time only: uses node:crypto).
// An id says where the item is; the hash says what text was checked, so editing the text reopens the review.
import { hashDialogue, hashExercise, hashText, hashTranscript, hashVocabulary } from "./review-hash.mjs";

export type ReviewItem = { id: string; h: string; kind: "vocabulary" | "dialogue" | "exercise" | "text" | "transcript"; lines: string[] };

type Vocab = { id: string; tagalog: string; english: string; pronunciation: string; ipa?: string; note?: string; register?: string };
type Dialogue = { id: string; title: string; lines: { speaker: string; tagalog: string; english: string }[] };
type Exercise = { id: string; type: string; prompt: string; explanation: string; choices?: string[]; answer?: number; answers?: string[]; pairs?: { left: string; right: string }[] };

export const vocabularyItem = (prefix: string, v: Vocab): ReviewItem => ({
  id: `${prefix}#v:${v.id}`,
  h: hashVocabulary(v),
  kind: "vocabulary",
  lines: [`${v.tagalog}: ${v.english}`, `Pronunciation: ${v.pronunciation}${v.note ? ` (${v.note})` : ""}`],
});

export const dialogueItem = (prefix: string, d: Dialogue): ReviewItem => ({
  id: `${prefix}#d:${d.id}`,
  h: hashDialogue(d),
  kind: "dialogue",
  lines: [d.title, ...d.lines.map((l) => `${l.speaker}: ${l.tagalog} (${l.english})`)],
});

export const answerOf = (ex: Exercise): string =>
  ex.type === "multiple-choice" ? (ex.choices?.[ex.answer ?? -1] ?? "") : ex.type === "fill-blank" ? (ex.answers ?? []).join(" / ") : (ex.pairs ?? []).map((p) => `${p.left} = ${p.right}`).join("; ");

export const exerciseItem = (prefix: string, ex: Exercise): ReviewItem => ({
  id: `${prefix}#x:${ex.id}`,
  h: hashExercise(ex),
  kind: "exercise",
  lines: [ex.prompt, ...(ex.choices ? [`Choices: ${ex.choices.join(" | ")}`] : []), `Correct answer: ${answerOf(ex)}`, `Explanation: ${ex.explanation}`],
});

/** The explanations written on the page itself (the part of a lesson or episode below the data). */
export const textItem = (prefix: string, body: string): ReviewItem => ({
  id: `${prefix}#text`,
  h: hashText(body),
  kind: "text",
  lines: ["The explanations on the page (grammar notes, tips, culture notes). Open the page to read them."],
});

export const transcriptItem = (prefix: string, transcript: { speaker: string; tagalog: string; english: string }[]): ReviewItem => ({
  id: `${prefix}#transcript`,
  h: hashTranscript(transcript),
  kind: "transcript",
  lines: transcript.map((l) => `${l.speaker}: ${l.tagalog} (${l.english})`),
});

type Lesson = { id: string; body?: string; data: { vocabulary: Vocab[]; dialogues: Dialogue[]; exercises: Exercise[] } };
export const lessonItems = (l: Lesson): ReviewItem[] => [
  textItem(l.id, l.body ?? ""),
  ...l.data.vocabulary.map((v) => vocabularyItem(l.id, v)),
  ...l.data.dialogues.map((d) => dialogueItem(l.id, d)),
  ...l.data.exercises.map((x) => exerciseItem(l.id, x)),
];

type Episode = { id: string; body?: string; data: { transcript: { speaker: string; tagalog: string; english: string }[]; keyPhrases: Vocab[]; exercises: Exercise[] } };
export const episodeItems = (e: Episode): ReviewItem[] => {
  const prefix = `episode/${e.id}`;
  return [textItem(prefix, e.body ?? ""), transcriptItem(prefix, e.data.transcript), ...e.data.keyPhrases.map((v) => vocabularyItem(prefix, v)), ...e.data.exercises.map((x) => exerciseItem(prefix, x))];
};
