// Review and recording progress per lesson, for the Course overview page.
// The build embeds, per lesson, the review items that are still draft in the files (id suffix and text hash), how many
// items the files already mark reviewed, and the recording keys of its words and dialogue lines. In the browser the
// stored reviews and the recordings list (both kept for offline use) are compared against that.

/** Built per lesson at build time. `r` holds [id without the "<lesson>#" prefix, hash] of each item still draft in the files. */
export type LessonInfo = { t: number; d: number; r: [string, string][]; k: string[] };

export type Progress = { total: number; reviewed: number; keys: number; recorded: number; keyList?: string[]; recordedList?: string[] };

/** How far one lesson is: reviewed items (in the files, or a stored review of the exact current text) and recorded keys. */
export function lessonProgress(lesson: string, info: LessonInfo, reviewed: Record<string, string>, recorded: Record<string, unknown>): Progress {
    let ok = info.d;
    for (const [id, h] of info.r) if (reviewed[`${lesson}#${id}`] === h) ok++;
    const rec = info.k.filter((k) => recorded[k]);
    return { total: info.t, reviewed: ok, keys: info.k.length, recorded: rec.length, keyList: info.k, recordedList: rec };
}

export const fullyReviewed = (p: Progress): boolean => p.total > 0 && p.reviewed === p.total;

/** Totals for a unit or the whole course. A word taught in several lessons is one recording, so keys are counted once. */
export function addUp(list: Progress[]): Progress & { lessons: number; lessonsReviewed: number } {
    const sum = { total: 0, reviewed: 0, keys: 0, recorded: 0, lessons: list.length, lessonsReviewed: 0 };
    const keys = new Set<string>();
    const recorded = new Set<string>();
    for (const p of list) {
        sum.total += p.total;
        sum.reviewed += p.reviewed;
        (p.keyList ?? []).forEach((k) => keys.add(k));
        (p.recordedList ?? []).forEach((k) => recorded.add(k));
        if (fullyReviewed(p)) sum.lessonsReviewed++;
    }
    sum.keys = keys.size;
    sum.recorded = recorded.size;
    return sum;
}

/** "9/14 reviewed · 6/20 recorded" */
export const progressLine = (p: Progress): string => `${p.reviewed}/${p.total} reviewed \u00b7 ${p.recorded}/${p.keys} recorded`;
