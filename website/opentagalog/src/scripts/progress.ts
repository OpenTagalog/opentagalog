// Learner progress, stored only in this browser (no account, no server).
//
// Version 2 keeps full history needed for a scoreboard: every right and wrong answer,
// attempts until first solved, flashcard reviews, and daily activity.
// Counters are kept per device ("tally" by device id) so that syncing two devices can
// merge them without losing or double counting anything.
import { mergePref, type Pref } from "../lib/voice-pref";
import { cleanGuided, mergeGuided, type Guided } from "../lib/guided";

const KEY = "opentagalog.progress.v1"; // storage key kept from version 1; the data inside is versioned
const DEVICE_KEY = "opentagalog.device.v1";
const OLD_FLASHCARD_KEY = "opentagalog.flashcards.v1";

export const CARD_GAPS_DAYS = [0, 1, 3, 7, 14]; // Leitner boxes: days until next review
export const MASTERED_BOX = 3;

export type Tally = { right: number; wrong: number };
export type ExerciseStat = {
    tally: Record<string, Tally>;
    lastCorrect: boolean;
    at: number;
    solvedAfter?: number; // number of attempts when first answered correctly
    solvedAt?: number;
};
export type LessonProgress = {
    completed?: boolean;
    completedAt?: number; // time of the last completed/undo click; the newest wins when merging
    exercises: Record<string, ExerciseStat>;
};
export type CardStat = { tally: Record<string, Tally>; box: number; due: number; at: number };
/** One try at an exam: when, how many right out of how many, and which items were missed. */
export type ExamAttempt = { id: string; exam: string; title: string; at: number; c: number; n: number; miss?: string[] };
export const MAX_ATTEMPTS = 300;

export type Progress = {
    version: 2;
    lessons: Record<string, LessonProgress>;
    cards: Record<string, CardStat>;
    activity: Record<string, Record<string, number>>; // local date -> device -> answers
    settings?: { voice?: Pref; guided?: Guided }; // listening preference and "follow the course", carried in the synced file; the newest change wins
    exams?: ExamAttempt[]; // every try at an exam, newest last
};

const empty = (): Progress => ({ version: 2, lessons: {}, cards: {}, activity: {} });

export function deviceId(): string {
    try {
        let id = localStorage.getItem(DEVICE_KEY);
        if (!id) {
            id = Math.random().toString(36).slice(2, 10);
            localStorage.setItem(DEVICE_KEY, id);
        }
        return id;
    } catch {
        return "session";
    }
}

export const sumTally = (t: Record<string, Tally> | undefined): Tally => {
    let right = 0;
    let wrong = 0;
    for (const v of Object.values(t ?? {})) {
        right += v.right;
        wrong += v.wrong;
    }
    return { right, wrong };
};

export const dateKey = (d = new Date()): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Converts older saved data (version 1) to the current shape. */
export function migrate(raw: any): Progress | null {
    if (!raw || typeof raw !== "object" || typeof raw.lessons !== "object") return null;
    if (raw.version === 2) {
        const p: Progress = { version: 2, lessons: raw.lessons ?? {}, cards: raw.cards ?? {}, activity: raw.activity ?? {} };
        if (Array.isArray(raw.exams)) p.exams = raw.exams.filter((a: any) => a && typeof a.id === "string" && typeof a.exam === "string" && Number.isFinite(a.at) && Number.isFinite(a.c) && Number.isFinite(a.n));
        if (raw.settings && typeof raw.settings === "object") {
            p.settings = { voice: raw.settings.voice };
            if (raw.settings.guided) p.settings.guided = cleanGuided(raw.settings.guided);
        }
        return p;
    }
    if (raw.version === 1) {
        const p = empty();
        for (const [id, l] of Object.entries<any>(raw.lessons)) {
            const exercises: Record<string, ExerciseStat> = {};
            for (const [ex, r] of Object.entries<any>(l.exercises ?? {})) {
                exercises[ex] = {
                    tally: { legacy: { right: r.correct ? 1 : 0, wrong: r.correct ? 0 : 1 } },
                    lastCorrect: !!r.correct,
                    at: r.at ?? 0,
                    ...(r.correct ? { solvedAfter: 1, solvedAt: r.at ?? 0 } : {}),
                };
            }
            p.lessons[id] = { completed: !!l.completed, completedAt: 0, exercises };
        }
        return p;
    }
    return null;
}

export function load(): Progress {
    let p = empty();
    try {
        const parsed = migrate(JSON.parse(localStorage.getItem(KEY) ?? ""));
        if (parsed) p = parsed;
    } catch {
        /* missing, corrupt or storage unavailable */
    }
    // One-time move of the old separate flashcard store into the progress record.
    try {
        const old = localStorage.getItem(OLD_FLASHCARD_KEY);
        if (old) {
            for (const [id, s] of Object.entries<any>(JSON.parse(old))) {
                p.cards[id] ??= { tally: {}, box: s.box ?? 0, due: s.due ?? 0, at: 0 };
            }
            localStorage.removeItem(OLD_FLASHCARD_KEY);
            save(p);
        }
    } catch {
        /* ignore */
    }
    return p;
}

export function save(p: Progress): void {
    try {
        localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
        /* storage unavailable (private mode): progress just won't persist */
    }
    // Lets the Android app sync soon after a change (listened to in the menu script).
    if (typeof window !== "undefined") window.dispatchEvent(new Event("opentagalog:progress"));
}

function lessonOf(p: Progress, id: string): LessonProgress {
    return (p.lessons[id] ??= { exercises: {} });
}

function bumpActivity(p: Progress): void {
    const day = (p.activity[dateKey()] ??= {});
    day[deviceId()] = (day[deviceId()] ?? 0) + 1;
}

/** scored=false is for exercises that cannot be answered wrong (for example show-the-answer matching). */
export function recordExercise(lessonId: string, exerciseId: string, correct: boolean, scored = true): void {
    const p = load();
    const s = (lessonOf(p, lessonId).exercises[exerciseId] ??= { tally: {}, lastCorrect: false, at: 0 });
    if (scored) {
        const t = (s.tally[deviceId()] ??= { right: 0, wrong: 0 });
        if (correct) t.right++;
        else t.wrong++;
        bumpActivity(p);
    }
    s.lastCorrect = correct;
    s.at = Date.now();
    if (correct && s.solvedAfter === undefined) {
        const total = sumTally(s.tally);
        s.solvedAfter = Math.max(1, total.right + total.wrong);
        s.solvedAt = s.at;
    }
    save(p);
}

export function setCompleted(lessonId: string, completed: boolean): void {
    const p = load();
    const l = lessonOf(p, lessonId);
    l.completed = completed;
    l.completedAt = Date.now();
    save(p);
}

export function getCard(p: Progress, id: string): CardStat | undefined {
    return p.cards[id];
}

/** Leitner box update after a flashcard review. */
export function recordCard(id: string, good: boolean): void {
    const p = load();
    const c = (p.cards[id] ??= { tally: {}, box: 0, due: 0, at: 0 });
    const t = (c.tally[deviceId()] ??= { right: 0, wrong: 0 });
    if (good) t.right++;
    else t.wrong++;
    c.box = good ? Math.min(c.box + 1, CARD_GAPS_DAYS.length - 1) : 0;
    c.at = Date.now();
    c.due = c.at + CARD_GAPS_DAYS[c.box] * 86400000;
    bumpActivity(p);
    save(p);
}

/** Moves progress from an old card id to a new one (cards are now keyed by dictionary entry). */
export function renameCard(oldId: string, newId: string): void {
    const p = load();
    const c = p.cards[oldId];
    if (!c) return;
    if (!p.cards[newId]) p.cards[newId] = c;
    delete p.cards[oldId];
    save(p);
}

export function resetCards(): void {
    const p = load();
    p.cards = {};
    save(p);
}

/** Keeps the result of one exam try with the progress (it is merged, synced and backed up like the rest). */
export function recordExam(attempt: ExamAttempt): void {
    const p = load();
    p.exams = mergeExams(p.exams, [attempt]);
    save(p);
}

export function reset(): void {
    save(empty());
}

// ---------------------------------------------------------------- merging (import and sync)

const maxTally = (a: Record<string, Tally> = {}, b: Record<string, Tally> = {}): Record<string, Tally> => {
    const out: Record<string, Tally> = {};
    for (const d of new Set([...Object.keys(a), ...Object.keys(b)])) {
        out[d] = {
            right: Math.max(a[d]?.right ?? 0, b[d]?.right ?? 0),
            wrong: Math.max(a[d]?.wrong ?? 0, b[d]?.wrong ?? 0),
        };
    }
    return out;
};

function mergeExercise(a?: ExerciseStat, b?: ExerciseStat): ExerciseStat {
    if (!a || !b) return (a ?? b)!;
    const newer = a.at >= b.at ? a : b;
    const solved = [a, b].filter((x) => x.solvedAfter !== undefined);
    const first = solved.sort((x, y) => (x.solvedAt ?? 0) - (y.solvedAt ?? 0))[0];
    return {
        tally: maxTally(a.tally, b.tally),
        lastCorrect: newer.lastCorrect,
        at: newer.at,
        ...(first ? { solvedAfter: first.solvedAfter, solvedAt: first.solvedAt } : {}),
    };
}

/** All tries from both sides, once each, oldest first; only the newest MAX_ATTEMPTS are kept. */
export function mergeExams(a: ExamAttempt[] = [], b: ExamAttempt[] = []): ExamAttempt[] {
    const byId = new Map<string, ExamAttempt>();
    for (const x of [...a, ...b]) byId.set(x.id, x);
    return [...byId.values()].sort((x, y) => x.at - y.at).slice(-MAX_ATTEMPTS);
}

/** Merges two progress records. Counters never go down, and the newest state wins for the rest. */
export function mergeProgress(a: Progress, b: Progress): Progress {
    const out = empty();
    for (const id of new Set([...Object.keys(a.lessons), ...Object.keys(b.lessons)])) {
        const x = a.lessons[id];
        const y = b.lessons[id];
        const exercises: Record<string, ExerciseStat> = {};
        for (const ex of new Set([...Object.keys(x?.exercises ?? {}), ...Object.keys(y?.exercises ?? {})])) {
            exercises[ex] = mergeExercise(x?.exercises[ex], y?.exercises[ex]);
        }
        const xt = x?.completedAt ?? 0;
        const yt = y?.completedAt ?? 0;
        const completed = xt === yt ? !!(x?.completed || y?.completed) : xt > yt ? !!x?.completed : !!y?.completed;
        out.lessons[id] = { completed, completedAt: Math.max(xt, yt), exercises };
    }
    for (const id of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
        const x = a.cards[id];
        const y = b.cards[id];
        if (!x || !y) {
            out.cards[id] = (x ?? y)!;
            continue;
        }
        const newer = x.at >= y.at ? x : y;
        out.cards[id] = { tally: maxTally(x.tally, y.tally), box: newer.box, due: newer.due, at: newer.at };
    }
    for (const day of new Set([...Object.keys(a.activity), ...Object.keys(b.activity)])) {
        const merged: Record<string, number> = {};
        for (const d of new Set([...Object.keys(a.activity[day] ?? {}), ...Object.keys(b.activity[day] ?? {})])) {
            merged[d] = Math.max(a.activity[day]?.[d] ?? 0, b.activity[day]?.[d] ?? 0);
        }
        out.activity[day] = merged;
    }
    const exams = mergeExams(a.exams, b.exams);
    if (exams.length) out.exams = exams;
    const voice = a.settings?.voice || b.settings?.voice ? mergePref(a.settings?.voice, b.settings?.voice) : undefined;
    const guided = a.settings?.guided || b.settings?.guided ? mergeGuided(a.settings?.guided, b.settings?.guided) : undefined;
    if (voice || guided) out.settings = { ...(voice ? { voice } : {}), ...(guided ? { guided } : {}) };
    return out;
}

/** Merges a backup file into the local progress. Returns an error message, or null on success. */
export function importJson(text: string): string | null {
    try {
        const incoming = migrate(JSON.parse(text));
        if (!incoming) return "This file is not an Open Tagalog progress backup.";
        save(mergeProgress(load(), incoming));
        return null;
    } catch {
        return "This file could not be read.";
    }
}

export function exportJson(): string {
    return JSON.stringify(load(), null, 2);
}
