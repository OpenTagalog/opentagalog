// Build time: the items exams are made from (vocabulary and dialogue lines of the lessons) and the list of exams.
// Exams are not written by hand. A check-up after every 3 lessons of a unit, a bigger exam after every 5 lessons, and a
// unit test at the end of each unit; each draws its questions at random from these items every time it is started.
import { getCollection } from "astro:content";
import { loadDictionary } from "./dictionary";
import { norm, type Item } from "./exam-engine";

export type ExamDef = { id: string; kind: "checkup" | "mid" | "unit"; title: string; unit: number; level: string; n: number; target: string[]; first: number };
export type LessonInfo = { id: string; title: string; unit: number; level: string; order: number };

export async function buildCatalog(): Promise<{ lessons: LessonInfo[]; items: Item[]; exams: ExamDef[] }> {
  // Unit 0 teaches sounds and spelling: nothing to translate, so no exams there.
  const course = (await getCollection("course"))
    .filter((l) => l.data.unit > 0)
    .sort((a, b) => a.data.level.localeCompare(b.data.level) || a.data.unit - b.data.unit || a.data.order - b.data.order);
  const cardOf = new Map((await loadDictionary()).entries.flatMap((e) => e.legacyCardIds.map((id) => [id, e.id] as const)));

  const items: Item[] = [];
  const seen = new Set<string>();
  const add = (it: Item) => {
    if (!it.tg || !it.en || it.tg.includes("...")) return; // incomplete patterns such as "Ako si ..." are not asked
    const key = `${norm(it.tg)}|${norm(it.en)}`;
    if (seen.has(key)) return; // the earliest lesson that teaches an item owns it
    seen.add(key);
    items.push(it);
  };
  for (const l of course) {
    for (const v of l.data.vocabulary) {
      add({ id: `${l.id}:${v.id}`, tg: v.tagalog, en: v.english, l: l.id, k: /\s/.test(v.tagalog.trim()) ? "phrase" : "word", c: cardOf.get(`${l.id}:${v.id}`) });
    }
    for (const d of l.data.dialogues) {
      d.lines.forEach((line, i) => add({ id: `${l.id}#${d.id}-${i}`, tg: line.tagalog, en: line.english, l: l.id, k: "phrase" }));
    }
  }
  const lessons: LessonInfo[] = course.map((l) => ({ id: l.id, title: l.data.title, unit: l.data.unit, level: l.data.level, order: l.data.order }));

  const exams: ExamDef[] = [];
  const units = [...new Set(lessons.map((l) => `${l.level}|${l.unit}`))];
  for (const u of units) {
    const [level, unitText] = u.split("|");
    const unit = Number(unitText);
    const mine = lessons.filter((l) => l.level === level && l.unit === unit);
    const firstIn = (list: LessonInfo[]) => lessons.findIndex((l) => l.id === list[0].id);
    const slice = (from: number, to: number) => mine.slice(from, to);
    const named = (list: LessonInfo[]) => (list.length === 1 ? `lesson ${mine.indexOf(list[0]) + 1}` : `lessons ${mine.indexOf(list[0]) + 1} to ${mine.indexOf(list[list.length - 1]) + 1}`);
    for (let k = 3, c = 1; k <= mine.length; k += 3, c++) {
      const target = slice(k - 3, k);
      exams.push({ id: `${level}-u${unit}-c${c}`, kind: "checkup", title: `Unit ${unit} check-up ${c}: ${named(target)}`, unit, level, n: 10, target: target.map((t) => t.id), first: firstIn(target) });
    }
    for (let k = 5, m = 1; k <= mine.length; k += 5, m++) {
      const target = slice(k - 5, k);
      exams.push({ id: `${level}-u${unit}-m${m}`, kind: "mid", title: `Unit ${unit} exam ${m}: ${named(target)}`, unit, level, n: 20, target: target.map((t) => t.id), first: firstIn(target) });
    }
    exams.push({ id: `${level}-u${unit}-t`, kind: "unit", title: `Unit ${unit} test: all ${mine.length} lessons`, unit, level, n: 30, target: mine.map((t) => t.id), first: firstIn(mine) });
  }
  return { lessons, items, exams };
}
