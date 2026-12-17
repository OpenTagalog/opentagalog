// What each episode needs from the course: the lessons that first teach the words of its transcript.
// Computed at build time, so nothing has to be maintained by hand. A word counts as taught by a lesson when it is in the
// lesson's vocabulary, in its dialogue lines or in bold in its text. The sound lessons (unit 0) teach no vocabulary.
// Words no lesson teaches yet do not block an episode (scripts/audit-episodes.mjs lists them).
import { getCollection } from "astro:content";

const tokens = (s: string): string[] =>
  (s.toLowerCase().match(/[a-zñáéíóúàèìòùâêîôû'-]+/g) ?? []).map((t) => t.replace(/^[-']+|[-']+$/g, "")).filter((t) => t.replace(/[^a-zñ]/g, "").length > 0);

export type Needed = { id: string; title: string };

export async function episodeNeeds(): Promise<Map<string, { lessons: Needed[]; untaught: string[] }>> {
  const lessons = (await getCollection("course")).filter((l) => l.data.unit > 0);
  const value = (l: (typeof lessons)[number]) => Number(l.data.level.slice(1)) * 10000 + l.data.unit * 100 + l.data.order;
  const first = new Map<string, (typeof lessons)[number]>();
  const teach = (word: string, lesson: (typeof lessons)[number]) => {
    for (const t of tokens(word)) {
      const known = first.get(t);
      if (!known || value(lesson) < value(known)) first.set(t, lesson);
    }
  };
  for (const l of lessons) {
    for (const v of l.data.vocabulary) teach(v.tagalog, l);
    for (const d of l.data.dialogues) for (const line of d.lines) teach(line.tagalog, l);
    for (const m of (l.body ?? "").matchAll(/\*\*([^*]+)\*\*/g)) teach(m[1], l);
  }
  const out = new Map<string, { lessons: Needed[]; untaught: string[] }>();
  for (const ep of await getCollection("episodes")) {
    const need = new Map<string, (typeof lessons)[number]>();
    const untaught = new Set<string>();
    for (const line of ep.data.transcript) {
      for (const t of tokens(line.tagalog)) {
        const l = first.get(t);
        if (l) need.set(l.id, l);
        else untaught.add(t);
      }
    }
    out.set(ep.id, {
      lessons: [...need.values()].sort((a, b) => value(a) - value(b)).map((l) => ({ id: l.id, title: l.data.title })),
      untaught: [...untaught],
    });
  }
  return out;
}
