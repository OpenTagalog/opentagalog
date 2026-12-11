// Which voice a learner hears. Pure logic (no browser APIs) so it can be tested.
// A preference is only a preference: when the chosen voice has no recording of a word, another voice plays.
import { isMotherTagalog, shortName, type Profile } from "./voice-labels";

export type VoiceInfo = { profile: Profile; count: number };
export type Pref = {
    mode: "auto" | "voice" | "mixed";
    voice?: string; // mode "voice": the chosen voice
    assigned?: string; // mode "auto": the voice picked for this learner once and kept
    pitch?: string; // mode "mixed": optional filters
    gender?: string;
    tongue?: string; // a mother tongue id, or "tagalog" for any Tagalog mother tongue
    at: number; // when it was last changed, so the newest wins when two devices disagree
};

export const defaultPref = (): Pref => ({ mode: "auto", at: 0 });

const clean = (s: unknown): string | undefined => (typeof s === "string" && /^[a-z-]{1,40}$/.test(s) ? s : undefined);

/** Accepts whatever was stored or synced and returns a safe preference. */
export function cleanPref(raw: any): Pref {
    if (!raw || typeof raw !== "object") return defaultPref();
    const mode = raw.mode === "voice" || raw.mode === "mixed" ? raw.mode : "auto";
    const voice = typeof raw.voice === "string" && /^v[a-z0-9]{3,12}$/.test(raw.voice) ? raw.voice : undefined;
    const assigned = typeof raw.assigned === "string" && /^v[a-z0-9]{3,12}$/.test(raw.assigned) ? raw.assigned : undefined;
    return {
        mode: mode === "voice" && !voice ? "auto" : mode,
        voice,
        assigned,
        pitch: clean(raw.pitch),
        gender: clean(raw.gender),
        tongue: clean(raw.tongue),
        at: Number.isFinite(raw.at) ? Number(raw.at) : 0,
    };
}

/** Two devices: the newer preference wins. */
export const mergePref = (a: Pref | undefined, b: Pref | undefined): Pref => {
    const x = a ? cleanPref(a) : defaultPref();
    const y = b ? cleanPref(b) : defaultPref();
    return y.at > x.at ? y : x;
};

const motherFirst = (ids: string[], infos: Record<string, VoiceInfo>) => {
    const mother = ids.filter((id) => isMotherTagalog(infos[id]?.profile));
    return mother.length ? mother : ids;
};

/** Voices a learner may be given by default: those with Tagalog as a mother tongue, else all. */
export const autoPool = (ids: string[], infos: Record<string, VoiceInfo>): string[] => motherFirst(ids, infos);

/** For "automatic": pick a voice once, at random, and keep it while it still has recordings. Returns the preference to store. */
export function assignAuto(pref: Pref, voicesWithRecordings: string[], infos: Record<string, VoiceInfo>, rand: () => number = Math.random): Pref {
    if (pref.mode !== "auto" || voicesWithRecordings.length === 0) return pref;
    if (pref.assigned && voicesWithRecordings.includes(pref.assigned)) return pref;
    const pool = autoPool(voicesWithRecordings, infos);
    return { ...pref, assigned: pool[Math.floor(rand() * pool.length)] };
}

const matches = (p: Profile, f: Pref): boolean =>
    (!f.pitch || p.pitch === f.pitch) &&
    (!f.gender || p.gender === f.gender) &&
    (!f.tongue || (f.tongue === "tagalog" ? isMotherTagalog(p) : p.tongue === f.tongue));

/** The voice to play for one word, from the voices that recorded it. Null when nobody did. */
export function chooseVoice(
    available: string[],
    pref: Pref,
    infos: Record<string, VoiceInfo>,
    rand: () => number = Math.random,
    last?: string,
): string | null {
    if (available.length === 0) return null;
    if (pref.mode === "voice" && pref.voice && available.includes(pref.voice)) return pref.voice;
    if (pref.mode === "mixed") {
        const fit = available.filter((id) => matches(infos[id]?.profile ?? {}, pref));
        const pool = fit.length ? fit : available; // a filter that leaves nothing falls back to anyone
        const choices = pool.length > 1 && last ? pool.filter((id) => id !== last) : pool;
        return choices[Math.floor(rand() * choices.length)];
    }
    // automatic, or the chosen voice has no recording of this word
    if (pref.assigned && available.includes(pref.assigned)) return pref.assigned;
    return motherFirst(available, infos)[0];
}

/** Learner-facing names: the speaker's details if given, else "Voice 1", "Voice 2". Duplicates get (2), (3). */
export function voiceNames(ids: string[], infos: Record<string, VoiceInfo>): Record<string, string> {
    const seen: Record<string, number> = {};
    const out: Record<string, string> = {};
    ids.forEach((id, i) => {
        const base = shortName(infos[id]?.profile ?? {}) ?? `Voice ${i + 1}`;
        seen[base] = (seen[base] ?? 0) + 1;
        out[id] = seen[base] > 1 ? `${base} (${seen[base]})` : base;
    });
    return out;
}
