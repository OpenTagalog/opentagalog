// Turns saved progress plus the course catalog into the numbers shown on the scoreboard.
import { MASTERED_BOX, dateKey, sumTally, type Progress } from "./progress";

export type CatalogItem = {
    id: string; // progress id, for example "a0/001-greetings" or "episode/a0/001-meeting-someone-new"
    kind: "lesson" | "episode";
    title: string;
    href: string;
    exercises: string[];
};

export type ItemRow = {
    item: CatalogItem;
    completed: boolean;
    solved: number;
    total: number;
    right: number;
    wrong: number;
    avgAttempts: number | null;
    status: "completed" | "in-progress" | "not-started";
};

export type Stats = {
    lessons: { done: number; total: number };
    episodes: { done: number; total: number };
    exercises: { solved: number; total: number; firstTry: number; right: number; wrong: number; accuracy: number | null; avgAttempts: number | null };
    cards: { total: number; seen: number; mastered: number; due: number; reviews: number; accuracy: number | null };
    streak: { current: number; best: number; activeDays: number };
    last14: { date: string; count: number }[];
    rows: ItemRow[];
    needsPractice: { item: CatalogItem; exercise: string; wrong: number }[];
};

const pct = (r: number, w: number) => (r + w === 0 ? null : Math.round((100 * r) / (r + w)));

export function computeStats(p: Progress, catalog: CatalogItem[], cardIds: string[], now = new Date()): Stats {
    const rows: ItemRow[] = [];
    const needsPractice: Stats["needsPractice"] = [];
    let right = 0;
    let wrong = 0;
    let solvedTotal = 0;
    let exerciseTotal = 0;
    let firstTry = 0;
    let attemptsSum = 0;

    for (const item of catalog) {
        const lp = p.lessons[item.id];
        let r = 0;
        let w = 0;
        let solved = 0;
        let aSum = 0;
        for (const ex of item.exercises) {
            const s = lp?.exercises[ex];
            exerciseTotal++;
            if (!s) continue;
            const t = sumTally(s.tally);
            r += t.right;
            w += t.wrong;
            if (s.solvedAfter !== undefined) {
                solved++;
                aSum += s.solvedAfter;
                if (s.solvedAfter === 1) firstTry++;
            }
            if (t.wrong > 0 && !s.lastCorrect) needsPractice.push({ item, exercise: ex, wrong: t.wrong });
        }
        right += r;
        wrong += w;
        solvedTotal += solved;
        attemptsSum += aSum;
        const completed = !!lp?.completed;
        rows.push({
            item,
            completed,
            solved,
            total: item.exercises.length,
            right: r,
            wrong: w,
            avgAttempts: solved ? Math.round((10 * aSum) / solved) / 10 : null,
            status: completed ? "completed" : r + w > 0 || solved > 0 ? "in-progress" : "not-started",
        });
    }
    needsPractice.sort((a, b) => b.wrong - a.wrong);

    const now_ms = now.getTime();
    let seen = 0;
    let mastered = 0;
    let due = 0;
    let cr = 0;
    let cw = 0;
    for (const id of cardIds) {
        const c = p.cards[id];
        if (!c) {
            due++;
            continue;
        }
        seen++;
        if (c.box >= MASTERED_BOX) mastered++;
        if (c.due <= now_ms) due++;
        const t = sumTally(c.tally);
        cr += t.right;
        cw += t.wrong;
    }

    const count = (d: Date) => Object.values(p.activity[dateKey(d)] ?? {}).reduce((a, b) => a + b, 0);
    const day = (offset: number) => {
        const d = new Date(now);
        d.setDate(d.getDate() - offset);
        return d;
    };
    const last14 = Array.from({ length: 14 }, (_, i) => day(13 - i)).map((d) => ({ date: dateKey(d), count: count(d) }));

    const active = Object.keys(p.activity).filter((k) => Object.values(p.activity[k]).some((n) => n > 0)).sort();
    let best = 0;
    let run = 0;
    let prev: Date | null = null;
    for (const k of active) {
        const [y, m, d] = k.split("-").map(Number);
        const cur = new Date(y, m - 1, d);
        run = prev && Math.round((cur.getTime() - prev.getTime()) / 86400000) === 1 ? run + 1 : 1;
        best = Math.max(best, run);
        prev = cur;
    }
    // Current streak counts back from today, or from yesterday if nothing was done yet today.
    let current = 0;
    let offset = count(day(0)) > 0 ? 0 : 1;
    while (count(day(offset)) > 0) {
        current++;
        offset++;
    }

    const lessonRows = rows.filter((r) => r.item.kind === "lesson");
    const episodeRows = rows.filter((r) => r.item.kind === "episode");
    return {
        lessons: { done: lessonRows.filter((r) => r.completed).length, total: lessonRows.length },
        episodes: { done: episodeRows.filter((r) => r.completed).length, total: episodeRows.length },
        exercises: {
            solved: solvedTotal,
            total: exerciseTotal,
            firstTry,
            right,
            wrong,
            accuracy: pct(right, wrong),
            avgAttempts: solvedTotal ? Math.round((10 * attemptsSum) / solvedTotal) / 10 : null,
        },
        cards: { total: cardIds.length, seen, mastered, due, reviews: cr + cw, accuracy: pct(cr, cw) },
        streak: { current, best, activeDays: active.length },
        last14,
        rows,
        needsPractice,
    };
}
