// The text hashes of reviewable items. Shared by the site build (review-items.ts) and scripts/apply-reviews.mjs, so a stored
// review always matches the item it was given for. Change an item's wording and its hash changes: the review reopens.
import { createHash } from "node:crypto";

export const hashOf = (x) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 10);

export const hashVocabulary = (v) => hashOf([v.tagalog, v.english, v.pronunciation, v.ipa ?? "", v.note ?? "", v.register ?? ""]);
export const hashDialogue = (d) => hashOf([d.title, d.lines]);
export const hashExercise = (ex) => hashOf([ex.type, ex.prompt, ex.choices ?? [], ex.answer ?? null, ex.answers ?? [], ex.pairs ?? [], ex.explanation]);
export const hashText = (body) => hashOf(body);
export const hashTranscript = (transcript) => hashOf(transcript);
