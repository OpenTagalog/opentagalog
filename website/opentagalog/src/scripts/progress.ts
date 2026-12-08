// Learner progress, stored only in this browser (no account, no server).
// Shape is versioned so a future optional sync can reuse it.
const KEY = "opentagalog.progress.v1";

export type ExerciseResult = { correct: boolean; at: number };
export type LessonProgress = { completed?: boolean; exercises: Record<string, ExerciseResult> };
export type Progress = { version: 1; lessons: Record<string, LessonProgress> };

const empty = (): Progress => ({ version: 1, lessons: {} });

export function load(): Progress {
    try {
        const p = JSON.parse(localStorage.getItem(KEY) ?? "");
        if (p && typeof p === "object" && p.lessons && typeof p.lessons === "object") return p;
    } catch {
        /* missing, corrupt or storage unavailable */
    }
    return empty();
}

export function save(p: Progress): void {
    try {
        localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
        /* storage unavailable (private mode): progress just won't persist */
    }
}

function lesson(p: Progress, id: string): LessonProgress {
    return (p.lessons[id] ??= { exercises: {} });
}

export function recordExercise(lessonId: string, exerciseId: string, correct: boolean): void {
    const p = load();
    lesson(p, lessonId).exercises[exerciseId] = { correct, at: Date.now() };
    save(p);
}

export function setCompleted(lessonId: string, completed: boolean): void {
    const p = load();
    lesson(p, lessonId).completed = completed;
    save(p);
}

export function reset(): void {
    save(empty());
}

/** Returns an error message, or null on success. */
export function importJson(text: string): string | null {
    try {
        const p = JSON.parse(text);
        if (!p || typeof p !== "object" || p.version !== 1 || typeof p.lessons !== "object") {
            return "This file is not an Open Tagalog progress backup.";
        }
        save(p);
        return null;
    } catch {
        return "This file could not be read.";
    }
}

export function exportJson(): string {
    return JSON.stringify(load(), null, 2);
}
