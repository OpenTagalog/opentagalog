// The exam engine: builds random questions from the lesson items, and marks answers. Pure functions (no browser needed), so
// they are tested in Node (scripts/test-exams.mjs). Questions are generated every time, so an exam can be repeated without
// ever being the same: unlimited practice.

export type Item = {
  id: string;
  tg: string; // Tagalog text
  en: string; // English meaning
  l: string; // id of the lesson that teaches it
  k: "word" | "phrase";
  c?: string; // flashcard (dictionary entry) id, when there is one
};

export type Question =
  | { type: "t2e"; item: Item; options: string[]; answer: string }
  | { type: "e2t"; item: Item; options: string[]; answer: string }
  | { type: "type"; item: Item; accept: string[] }
  | { type: "tiles"; item: Item; tiles: string[]; answer: string[] }
  | { type: "match"; items: Item[]; right: string[] };

export type Rng = () => number;

// ------------------------------------------------------------------ marking

/** Compares answers without caring about capitals, extra spaces, or the punctuation . , ! ? ; : and quotes. */
export const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[.,!?;:"\u201c\u201d]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const isCorrectTyped = (answer: string, accept: string[]): boolean => {
  const a = norm(answer);
  return a !== "" && accept.some((x) => norm(x) === a);
};

export type Segment = { text: string; ok: boolean };

/** The typed answer cut into pieces, the letters that do not belong (compared with the closest correct answer) marked not ok. */
export function diffMarks(answer: string, accept: string[]): Segment[] {
  const typed = answer.trim();
  const a = typed.toLowerCase();
  let bestKeep = -1;
  let bestKeepers: boolean[] = [];
  for (const target of accept) {
    const b = norm(target);
    // longest common subsequence of the typed letters and the correct letters
    const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    const keep = new Array(a.length).fill(false);
    for (let i = a.length, j = b.length; i > 0 && j > 0; ) {
      if (a[i - 1] === b[j - 1]) {
        keep[i - 1] = true;
        i--;
        j--;
      } else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
      else j--;
    }
    if (dp[a.length][b.length] > bestKeep) {
      bestKeep = dp[a.length][b.length];
      bestKeepers = keep;
    }
  }
  const out: Segment[] = [];
  for (let i = 0; i < typed.length; i++) {
    // punctuation is not held against anyone (marking ignores it)
    const ok = (bestKeepers[i] ?? false) || /[.,!?;:"\u201c\u201d]/.test(typed[i]);
    const last = out[out.length - 1];
    if (last && last.ok === ok) last.text += typed[i];
    else out.push({ text: typed[i], ok });
  }
  return out;
}

export const percent = (correct: number, total: number): number => (total === 0 ? 0 : Math.round((correct / total) * 100));
export const STAR_AT = 80;
export const earnsStar = (correct: number, total: number): boolean => total > 0 && percent(correct, total) >= STAR_AT;

// ------------------------------------------------------------------ randomness

export function shuffle<T>(list: T[], rng: Rng = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const pick = <T>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)];
const words = (s: string): string[] => norm(s).split(" ").filter(Boolean);

// ------------------------------------------------------------------ building an exam

export type Params = {
  target: Item[]; // the lessons the exam is about
  earlier: Item[]; // everything taught before them: mixed in so old words come back
  n: number; // number of questions
  missed?: Record<string, number>; // how often each item id was missed before: those come back more often
  stage?: number; // how far in the course (1 = first unit): later stages ask for typing and sentence building more
  rng?: Rng;
};

/** Picks n different items: about 70% from the target lessons and 30% from earlier ones (all from the target when nothing earlier exists). */
export function pickItems({ target, earlier, n, missed = {}, rng = Math.random }: Params): Item[] {
  const chosen: Item[] = [];
  const seen = new Set<string>();
  const weightOf = (it: Item) => 1 + 2 * Math.min(missed[it.id] ?? 0, 3);
  const draw = (pool: Item[]): Item | null => {
    const free = pool.filter((it) => !seen.has(norm(it.tg)));
    if (free.length === 0) return null;
    const total = free.reduce((s, it) => s + weightOf(it), 0);
    let r = rng() * total;
    for (const it of free) {
      r -= weightOf(it);
      if (r <= 0) return it;
    }
    return free[free.length - 1];
  };
  while (chosen.length < n) {
    const useEarlier = earlier.length > 0 && rng() < 0.3;
    const it = draw(useEarlier ? earlier : target) ?? draw(useEarlier ? target : earlier) ?? draw([...target, ...earlier]);
    if (!it) break;
    seen.add(norm(it.tg));
    chosen.push(it);
  }
  return chosen;
}

const sameLengthFirst = (it: Item, pool: Item[], rng: Rng): Item[] =>
  shuffle(pool, rng).sort((a, b) => Math.abs(words(a.tg).length - words(it.tg).length) - Math.abs(words(b.tg).length - words(it.tg).length));

function distractors(it: Item, pool: Item[], field: "tg" | "en", rng: Rng): string[] {
  const own = norm(it[field]);
  const ownOther = norm(field === "tg" ? it.en : it.tg);
  const candidates = pool.filter((x) => x.k === it.k && norm(x[field]) !== own && norm(field === "tg" ? x.en : x.tg) !== ownOther);
  const wider = pool.filter((x) => norm(x[field]) !== own && norm(field === "tg" ? x.en : x.tg) !== ownOther);
  const out: string[] = [];
  for (const c of [...sameLengthFirst(it, candidates, rng), ...shuffle(wider, rng)]) {
    if (out.length === 3) break;
    if (!out.some((o) => norm(o) === norm(c[field]))) out.push(c[field]);
  }
  return out;
}

/** The question for one item. kinds: which kinds are allowed for this item and with which weight. */
export function questionFor(it: Item, pool: Item[], stage: number, rng: Rng = Math.random): Question {
  const count = words(it.tg).length;
  const hasOpts = distractors(it, pool, "en", rng).length >= 3;
  // difficulty grows with the course: later units ask more for typing and sentence building than for picking
  const hard = Math.min(1.6, 1 + 0.1 * (stage - 1));
  const choices: [Question["type"], number][] = [];
  if (hasOpts) {
    choices.push(["t2e", 25 / hard], ["e2t", 25 / hard]);
  }
  if (count <= 4) choices.push(["type", (it.k === "word" ? 30 : 15) * hard]);
  if (count >= 2 && count <= 9) choices.push(["tiles", 35 * hard]);
  if (choices.length === 0) choices.push(["type", 1]);
  const total = choices.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  let type = choices[choices.length - 1][0];
  for (const [t, w] of choices) {
    r -= w;
    if (r <= 0) {
      type = t;
      break;
    }
  }
  if (type === "t2e") {
    const options = shuffle([it.en, ...distractors(it, pool, "en", rng)], rng);
    return { type, item: it, options, answer: it.en };
  }
  if (type === "e2t") {
    const options = shuffle([it.tg, ...distractors(it, pool, "tg", rng)], rng);
    return { type, item: it, options, answer: it.tg };
  }
  if (type === "tiles") {
    const answer = it.tg.replace(/[.,!?;:]/g, "").split(/\s+/).filter(Boolean);
    return { type, item: it, tiles: shuffle(answer, rng), answer };
  }
  // typing: any item with the same English meaning is accepted
  const accept = [...new Set(pool.filter((x) => norm(x.en) === norm(it.en)).map((x) => x.tg).concat(it.tg))];
  return { type: "type", item: it, accept };
}

/** A matching question from four items. */
export function matchQuestion(items: Item[], rng: Rng = Math.random): Question {
  return { type: "match", items, right: shuffle(items.map((i) => i.en), rng) };
}

/** Builds the whole exam: n questions, one matching question per ten, the rest chosen by questionFor. */
export function buildExam(params: Params): Question[] {
  const rng = params.rng ?? Math.random;
  const stage = params.stage ?? 1;
  const pool = [...params.target, ...params.earlier];
  const matches = params.n >= 10 ? Math.floor(params.n / 10) : 0;
  // a matching question uses four items, so pick more items than questions
  const items = pickItems({ ...params, n: params.n + matches * 3, rng });
  const out: Question[] = [];
  const singles = items.filter((i) => i.k === "word");
  const used = new Set<string>();
  for (let m = 0; m < matches && singles.length - used.size >= 4; m++) {
    const group = shuffle(singles.filter((i) => !used.has(i.id)), rng).slice(0, 4);
    group.forEach((g) => used.add(g.id));
    out.push(matchQuestion(group, rng));
  }
  for (const it of items) {
    if (used.has(it.id)) continue;
    if (out.length >= params.n) break;
    out.push(questionFor(it, pool, stage, rng));
  }
  return shuffle(out, rng).slice(0, params.n);
}

/** The item ids a question covers (for flashcards and for remembering what was missed). */
export const itemsOf = (q: Question): Item[] => (q.type === "match" ? q.items : [q.item]);
