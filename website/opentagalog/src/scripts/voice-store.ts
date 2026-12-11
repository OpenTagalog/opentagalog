// The learner's listening preference, kept in this browser only (and copied into the Drive progress file when sync is on).
import { cleanPref, defaultPref, type Pref } from "../lib/voice-pref";

const KEY = "opentagalog.voice.v1";

export function loadPref(): Pref {
    try {
        return cleanPref(JSON.parse(localStorage.getItem(KEY) ?? "null"));
    } catch {
        return defaultPref();
    }
}

export function savePref(p: Pref): void {
    try {
        localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
        /* storage unavailable */
    }
}
