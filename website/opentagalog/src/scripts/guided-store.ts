// The "Follow the course" setting in this browser (see lib/guided.ts). Also copied into the Drive progress file and the backup file.
import { cleanGuided, type Guided } from "../lib/guided";

const KEY = "opentagalog.guided.v1";

export function loadGuided(): Guided {
    try {
        return cleanGuided(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    } catch {
        return { on: false, at: 0 };
    }
}

/** Stores a setting without changing its time (used when it arrives from a synced file or a backup). */
export function saveGuidedRaw(g: Guided): void {
    try {
        localStorage.setItem(KEY, JSON.stringify(g));
    } catch {
        /* storage unavailable */
    }
    window.dispatchEvent(new Event("opentagalog:guided"));
}

/** The learner switches it on or off. */
export function setGuided(on: boolean): void {
    saveGuidedRaw({ on, at: Date.now() });
}
