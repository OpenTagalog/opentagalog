// Builds the one list of dictionary entries used by the dictionary page, the flashcards and the scoreboard.
// The written dictionary (content/dictionary/entries.yaml) is merged with everything taught in lessons and episodes.
import { getCollection } from "astro:content";
import { url } from "./url";

export type LessonRef = { id: string; title: string; href: string; label: string };

export type DictEntry = {
    id: string;
    tagalog: string;
    english: string;
    kind: "word" | "phrase" | "verb";
    topics: string[];
    pronunciation?: string;
    ipa?: string;
    note?: string;
    check?: string;
    sensitive: boolean;
    forms?: { past?: string; present?: string; future?: string };
    source: string;
    review: "draft" | "reviewed";
    lessons: LessonRef[];
    legacyCardIds: string[]; // flashcard ids used before cards were built from the dictionary
};

const norm = (s: string) => s.toLowerCase().replace(/[.!?,]+$/g, "").replace(/\s+/g, " ").trim();
const slug = (s: string) => norm(s).replace(/[^a-z0-9ñ]+/g, "-").replace(/^-|-$/g, "");

const STOP = new Set(["a", "an", "the", "to", "of", "is", "are", "and", "or", "you"]);
const tokens = (s: string) => new Set(s.toLowerCase().split(/[^a-zñ]+/).filter((t) => t.length > 1 && !STOP.has(t)));
const overlaps = (a: string, b: string) => {
    const tb = tokens(b);
    return [...tokens(a)].some((t) => tb.has(t));
};

export async function loadDictionary(): Promise<{ entries: DictEntry[]; lessonOrder: LessonRef[] }> {
    const lessons = (await getCollection("course")).sort(
        (a, b) => a.data.level.localeCompare(b.data.level) || a.data.unit - b.data.unit || a.data.order - b.data.order,
    );
    const episodes = (await getCollection("episodes")).sort(
        (a, b) => a.data.level.localeCompare(b.data.level) || a.data.number - b.data.number,
    );
    const notes = await getCollection("dictionary");

    // Course material in teaching order.
    const sources = [
        ...lessons.map((l) => ({
            ref: { id: l.id, title: l.data.title, href: url(`/course/${l.id}/`), label: `${l.data.level} Unit ${l.data.unit}: ${l.data.title}` },
            words: l.data.vocabulary,
        })),
        ...episodes.map((e) => ({
            ref: { id: `episode/${e.id}`, title: e.data.title, href: url(`/episodes/${e.id}/`), label: `${e.data.level} Episode ${e.data.number}: ${e.data.title}` },
            words: e.data.keyPhrases,
        })),
    ];

    const entries: DictEntry[] = notes.map((n) => ({ id: n.id, ...n.data, lessons: [], legacyCardIds: [] }) as DictEntry);
    // Several entries can share one spelling (for example baka: cow, and baka: maybe), so index by spelling to a list.
    const bySpelling = new Map<string, DictEntry[]>();
    const index = (e: DictEntry) => bySpelling.set(norm(e.tagalog), [...(bySpelling.get(norm(e.tagalog)) ?? []), e]);
    entries.forEach(index);
    const usedIds = new Set(entries.map((e) => e.id));

    for (const { ref, words } of sources) {
        for (const v of words) {
            const same = bySpelling.get(norm(v.tagalog)) ?? [];
            // Same spelling is not enough: the meaning must overlap, otherwise it is a different word.
            let e = same.find((c) => overlaps(c.english, v.english));
            if (!e) {
                let id = `course-${slug(v.tagalog)}`;
                if (usedIds.has(id)) id = `${id}-${slug(v.english).slice(0, 24)}`;
                for (let n = 2; usedIds.has(id); n++) id = `${id}-${n}`;
                usedIds.add(id);
                e = {
                    id,
                    tagalog: v.tagalog,
                    english: v.english,
                    kind: v.tagalog.includes(" ") ? "phrase" : "word",
                    topics: ["From the course"],
                    sensitive: false,
                    source: "course",
                    review: v.review,
                    lessons: [],
                    legacyCardIds: [],
                };
                entries.push(e);
                index(e);
            }
            e.pronunciation ??= v.pronunciation;
            e.ipa ??= v.ipa;
            e.note ??= v.note;
            if (!e.lessons.some((r) => r.id === ref.id)) e.lessons.push(ref);
            e.legacyCardIds.push(`${ref.id}:${v.id}`);
        }
    }
    return { entries, lessonOrder: sources.map((s) => s.ref) };
}
