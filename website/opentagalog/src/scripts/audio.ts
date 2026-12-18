// Native speaker audio: play buttons for everyone, record and re-record buttons for the admin and appointed speakers.
// There is deliberately no computer voice anywhere. Audio exists only where a native speaker recorded it.
//
// A page marks a spot with <span class="audio-slot" data-audio-key="..." data-audio-label="...">.
// refreshAudio() fills each spot with the right buttons for the current visitor.
import { AUDIO_API, GOOGLE_CLIENT_ID, IS_APP } from "../lib/config";
import { nativeLogin } from "./native-google";
import { recordedText } from "../lib/when";
import { assignAuto, chooseVoice, type VoiceInfo } from "../lib/voice-pref";
import type { Profile } from "../lib/voice-labels";
import { loadPref, savePref } from "./voice-store";
export type { Profile };

const SESSION_KEY = "opentagalog.recorder.v1";
const SAMPLE_RATE = 44100; // mono, 16 bit, stored as FLAC (compressed, lossless)
const MAX_SECONDS = 12;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

export type Role = "admin" | "native" | "none";
export type Rights = { record: boolean; files: boolean; delete: boolean; review: boolean; admin: boolean };
export type Session = {
    token: string; email: string; role: Role; rights: Rights; consent: boolean;
    applied?: boolean; count?: number; clearCount?: number; voice?: string | null; profile?: Profile;
    removal?: { requestedAt: number; deleteAt: number; count: number; clear: number; only: number } | null;
};
// One entry per word: v is the version of the first voice (what plays), voices has every voice that recorded it.
type Manifest = Record<string, { v: number; f?: string; voices?: Record<string, { v: number; f: string; t0?: number; c?: { v: number; f: string; t0?: number } }> }>;

export const audioEnabled = (): boolean => AUDIO_API !== "";
export const apiUrl = (path: string): string => `${AUDIO_API}${path}`;

// ------------------------------------------------------------------ session (only for recorders)

export function getSession(): Session | null {
    try {
        const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null");
        return s && typeof s.token === "string" ? s : null;
    } catch {
        return null;
    }
}
export function saveSession(s: Session | null): void {
    try {
        if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
        else localStorage.removeItem(SESSION_KEY);
    } catch {
        /* storage unavailable */
    }
}
const NO_RIGHTS: Rights = { record: false, files: false, delete: false, review: false, admin: false };
export const rightsOf = (s: Session | null): Rights => ({ ...NO_RIGHTS, ...(s?.rights ?? {}) });
/** Can this person see recorder tools at all? */
export const canRecord = (s: Session | null): boolean => !!s && (rightsOf(s).record || rightsOf(s).files);
const LEARNER_KEY = "opentagalog.viewAsLearner.v1";
/** The admin can preview the site as a learner (this device only, never synced): guidance such as "Follow the course" then applies and the review tools are hidden. Ignored for everyone else. */
export const viewingAsLearner = (s: Session | null = getSession()): boolean => {
    try {
        return !!s && rightsOf(s).admin && localStorage.getItem(LEARNER_KEY) === "1";
    } catch {
        return false;
    }
};
export function setViewAsLearner(on: boolean): void {
    try {
        if (on) localStorage.setItem(LEARNER_KEY, "1");
        else localStorage.removeItem(LEARNER_KEY);
    } catch {
        /* storage unavailable */
    }
}
/** Native reviewers (and the admin) check the course texts. */
export const canReview = (s: Session | null): boolean => !!s && rightsOf(s).review;

/** Swaps a Google sign-in token for our own 30 day session. */
export async function startSession(idToken: string): Promise<Session> {
    const res = await fetch(apiUrl("/session"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
    });
    if (!res.ok) throw new Error("Sign-in could not be verified.");
    const s = (await res.json()) as Session;
    saveSession(s);
    return s;
}

/** Volunteer as a voice recorder (on) or withdraw (off). The admin sees the person in the people list only while this is on. */
export async function setRecorder(on: boolean): Promise<Session | null> {
    const s = getSession();
    if (!s) return null;
    const res = await fetch(apiUrl("/recorder"), { method: on ? "POST" : "DELETE", headers: { Authorization: `Bearer ${s.token}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not change that. Please try again.");
    return refreshSession();
}

/** Asks for one's own recordings to be removed: they go offline now and are deleted for good after 4 weeks. */
export async function requestRemoval(): Promise<Session | null> {
    const s = getSession();
    if (!s) return null;
    const res = await fetch(apiUrl("/removal"), { method: "POST", headers: { Authorization: `Bearer ${s.token}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not start the removal. Please try again.");
    return refreshSession();
}

/** Cancels a pending removal; the recordings come back online. */
export async function cancelRemoval(): Promise<Session | null> {
    const s = getSession();
    if (!s) return null;
    const res = await fetch(apiUrl("/removal"), { method: "DELETE", headers: { Authorization: `Bearer ${s.token}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not cancel the removal. Please try again.");
    await loadManifest(true);
    return refreshSession();
}

/** Saves the optional public details of one's own voice (or clears them with null). */
export async function setProfile(profile: Profile | null): Promise<Session | null> {
    const s = getSession();
    if (!s) return null;
    const res = await fetch(apiUrl("/profile"), {
        method: profile ? "POST" : "DELETE",
        headers: { Authorization: `Bearer ${s.token}`, "Content-Type": "application/json" },
        body: profile ? JSON.stringify(profile) : undefined,
    });
    if (!res.ok) throw new Error("Could not save your voice details. Please try again.");
    return refreshSession();
}

/** Asks the service for the current role (it can change when the admin adds or removes speakers). */
export async function refreshSession(): Promise<Session | null> {
    const s = getSession();
    if (!s) return null;
    // A service that cannot be reached must not break the page: keep what we know.
    const res = await fetch(apiUrl("/me"), { headers: { Authorization: `Bearer ${s.token}` } }).catch(() => null);
    if (!res) return s;
    if (res.status === 401) {
        saveSession(null);
        return null;
    }
    if (!res.ok) return s;
    const me = await res.json();
    const next = { ...s, role: me.role, email: me.email, consent: me.consent, rights: me.rights, applied: me.applied, count: me.count, clearCount: me.clearCount, voice: me.voice, profile: me.profile, removal: me.removal };
    saveSession(next);
    return next;
}

export async function authed(path: string, init: RequestInit = {}): Promise<Response> {
    const s = getSession();
    return fetch(apiUrl(path), { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${s?.token ?? ""}` } });
}

// ------------------------------------------------------------------ manifest

let manifestPromise: Promise<Manifest> | null = null;
export function loadManifest(force = false): Promise<Manifest> {
    if (force || !manifestPromise) {
        // After a save, bypass the browser's short cache so the new play button appears at once.
        manifestPromise = fetchKept<Manifest>("/manifest", "opentagalog.manifest.v1", force);
    }
    return manifestPromise;
}

// ------------------------------------------------------------------ playback

let playing: HTMLAudioElement | null = null;
export async function play(key: string, v: number, voice?: string, clear = false): Promise<void> {
    playing?.pause();
    const address = `${apiUrl("/audio")}?k=${encodeURIComponent(key)}${voice ? `&voice=${voice}` : ""}${clear ? "&style=clear" : ""}&v=${v}`;
    // A recording saved with "Save audio for offline" is played from the device (the Android app has no service worker to do it).
    const saved = await savedCopy(address);
    const audio = new Audio(saved ?? address);
    if (saved) audio.addEventListener("ended", () => URL.revokeObjectURL(saved));
    playing = audio;
    void audio.play().catch(() => undefined);
}

async function savedCopy(address: string): Promise<string | null> {
    try {
        if (!("caches" in window)) return null;
        const hit = await (await caches.open("ot-audio")).match(address, { ignoreVary: true });
        return hit ? URL.createObjectURL(await hit.blob()) : null;
    } catch {
        return null;
    }
}

/** Fetches a list from the audio service and keeps the last good copy, so play buttons also show without a connection. */
async function fetchKept<T extends object>(path: string, storeKey: string, fresh: boolean): Promise<T> {
    try {
        const r = await fetch(apiUrl(path), fresh ? { cache: "reload" } : undefined);
        if (r.ok) {
            const data = (await r.json()) as T;
            try {
                localStorage.setItem(storeKey, JSON.stringify(data));
            } catch {
                /* storage full: carry on without keeping it */
            }
            return data;
        }
    } catch {
        /* offline or unreachable: use the kept copy */
    }
    try {
        return JSON.parse(localStorage.getItem(storeKey) ?? "{}") as T;
    } catch {
        return {} as T;
    }
}

// ------------------------------------------------------------------ which voice a learner hears

let profilesPromise: Promise<Record<string, Profile>> | null = null;
/** Public voice details (never an email), keyed by voice code. */
export function loadProfiles(): Promise<Record<string, Profile>> {
    profilesPromise ??= fetchKept<Record<string, Profile>>("/voices", "opentagalog.voices.v1", false);
    return profilesPromise;
}

/** Every voice with its details and how many words it has recorded. */
export async function voiceInfos(): Promise<Record<string, VoiceInfo>> {
    const [profiles, manifest] = await Promise.all([loadProfiles(), loadManifest()]);
    const infos: Record<string, VoiceInfo> = {};
    for (const id of Object.keys(profiles)) infos[id] = { profile: profiles[id], count: 0 };
    for (const entry of Object.values(manifest)) {
        for (const id of Object.keys(entry.voices ?? {})) {
            infos[id] ??= { profile: {}, count: 0 };
            infos[id].count++;
        }
    }
    return infos;
}

const lastHeard = new Map<string, string>();
/** The voice and version to play for one word, following the learner's preference (a preference only: gaps fall back). */
async function pickFor(key: string, entry: Manifest[string]): Promise<{ v: number; voice?: string }> {
    const available = Object.keys(entry.voices ?? {});
    if (available.length <= 1) return { v: entry.v, voice: available[0] }; // nothing to choose from
    const infos = await voiceInfos();
    let pref = loadPref();
    const withRecordings = Object.keys(infos).filter((id) => infos[id].count > 0);
    const assigned = assignAuto(pref, withRecordings, infos);
    if (assigned !== pref) {
        pref = assigned;
        savePref(pref);
    }
    const voice = chooseVoice(available, pref, infos, Math.random, lastHeard.get(key));
    if (!voice) return { v: entry.v };
    lastHeard.set(key, voice);
    return { v: entry.voices![voice].v, voice };
}

/** The clear (slow, careful) version: from the voice just heard if it has one, else from another voice that does. */
async function pickClearFor(key: string, entry: Manifest[string]): Promise<{ v: number; voice: string } | null> {
    const withClear = Object.keys(entry.voices ?? {}).filter((id) => entry.voices![id].c);
    if (withClear.length === 0) return null;
    let voice = lastHeard.get(key);
    if (!voice || !withClear.includes(voice)) {
        if (withClear.length === 1) voice = withClear[0];
        else {
            const infos = await voiceInfos();
            voice = chooseVoice(withClear, loadPref(), infos, Math.random) ?? withClear[0];
        }
    }
    return { v: entry.voices![voice].c!.v, voice };
}

/** Only individual words have clear versions, never phrases or dialogue lines. */
const isSingleWord = (key: string, label: string): boolean => !key.startsWith("line/") && label.trim() !== "" && !/\s/.test(label.trim());

const CLEAR_ICON =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M4 3l9 5-9 5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

// ------------------------------------------------------------------ practice (learner's own voice, memory only)

const MIC_ICON =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><rect x="5.5" y="1.5" width="5" height="8" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5M5.5 14.5h5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const STOP_ICON =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/></svg>';
const YOURS_ICON =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M4 3l9 5-9 5z" fill="currentColor"/><circle cx="3" cy="13.5" r="1.5" fill="currentColor"/></svg>';
const PRACTICE_SECONDS = 5;

/** The learner's last attempt for each word. Lives in memory only: never uploaded, never saved, gone when the page closes. */
const attempts = new Map<string, string>();
let practiceStop: (() => void) | null = null;
let practicePlayback: HTMLAudioElement | null = null;

export const canPractice = (): boolean =>
    typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

function practiceButtons(key: string, label: string, redraw: () => void): HTMLElement[] {
    const mic = button("", `Record yourself saying ${label}`, "Record yourself (kept only on this device, only until you leave the page)");
    mic.innerHTML = MIC_ICON;
    mic.classList.add("audio-practice");
    mic.addEventListener("click", async () => {
        if (practiceStop) {
            practiceStop(); // second click on the same or another mic ends the running recording
            return;
        }
        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
            mic.title = "The microphone is blocked. Allow it for this site in your browser, or try another browser.";
            window.alert("The microphone is blocked or missing. Allow microphone access for this site in your browser settings, or try another browser or device.");
            return;
        }
        playing?.pause();
        practicePlayback?.pause();
        const mime = pickMime();
        const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks: Blob[] = [];
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        let timer = 0;
        const finish = () => {
            window.clearTimeout(timer);
            practiceStop = null;
            stream.getTracks().forEach((t) => t.stop());
        };
        rec.onstop = () => {
            finish();
            if (chunks.length) {
                const old = attempts.get(key);
                if (old) URL.revokeObjectURL(old); // overwrite: the previous attempt is dropped
                attempts.set(key, URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" })));
            }
            redraw();
        };
        practiceStop = () => { if (rec.state !== "inactive") rec.stop(); };
        rec.start();
        timer = window.setTimeout(() => practiceStop?.(), PRACTICE_SECONDS * 1000);
        mic.innerHTML = STOP_ICON;
        mic.classList.add("recording");
        mic.title = "Stop recording";
        mic.setAttribute("aria-label", `Stop recording ${label}`);
    });
    const nodes: HTMLElement[] = [mic];
    const url = attempts.get(key);
    if (url) {
        const again = button("", `Play your recording of ${label}`, "Play your own recording");
        again.innerHTML = YOURS_ICON;
        again.classList.add("audio-practice");
        again.addEventListener("click", () => {
            playing?.pause();
            practicePlayback?.pause();
            practicePlayback = new Audio(url);
            void practicePlayback.play();
        });
        nodes.push(again);
    }
    return nodes;
}

// ------------------------------------------------------------------ slots

function button(text: string, label: string, title: string): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.title = title;
    b.setAttribute("aria-label", label);
    b.className = "audio-btn";
    return b;
}

export async function refreshAudio(root: ParentNode = document): Promise<void> {
    if (!audioEnabled()) return;
    const slots = [...root.querySelectorAll<HTMLElement>("[data-audio-key]")];
    if (slots.length === 0) return;
    const manifest = await loadManifest();
    const session = getSession();
    const rights = rightsOf(session);

    for (const slot of slots) {
        const key = slot.dataset.audioKey!;
        const label = slot.dataset.audioLabel ?? key;
        const entry = manifest[key];
        // Recorders work on their own voice only: a word counts as recorded for them when their own voice has it.
        const mine = !!(session?.voice && entry?.voices?.[session.voice]);
        const nodes: HTMLElement[] = [];
        if (entry) {
            const p = button("\u25B6", `Play ${label}`, "Play the speaker");
            p.addEventListener("click", async () => {
                const choice = await pickFor(key, entry);
                play(key, choice.v, choice.voice);
            });
            nodes.push(p);
            // The second button: the same word said clearly, slowly and carefully (only where someone recorded it).
            if (Object.values(entry.voices ?? {}).some((x) => x.c)) {
                const c = button("", `Play the clear version of ${label}`, "Clear, slow and careful version");
                c.innerHTML = CLEAR_ICON;
                c.addEventListener("click", async () => {
                    const choice = await pickClearFor(key, entry);
                    if (choice) play(key, choice.v, choice.voice, true);
                });
                nodes.push(c);
            }
        }
        // Practice: only single words that have a native recording, and only where the browser can record.
        if (entry && isSingleWord(key, label) && canPractice()) {
            nodes.push(...practiceButtons(key, label, () => void refreshAudio(root)));
        }
        // Recorder tools: only people with a right to record or to use files see them.
        if (rights.record || rights.files) {
            const r = button(
                mine ? "\u270E" : "+",
                `${mine ? "Manage your recording of" : "Record your voice for"} ${label}`,
                mine ? "Re-record, download, upload or delete your recording" : entry ? "Add your own voice" : "Record this",
            );
            r.classList.add("audio-rec");
            const mineEntry = session?.voice ? entry?.voices?.[session.voice] : undefined;
            const state = { natural: mine, clear: !!mineEntry?.c, word: isSingleWord(key, label) };
            r.addEventListener("click", () => openRecorder(key, label, slot.dataset.audioDetail ?? "", state, async () => {
                await loadManifest(true);
                await refreshAudio(root);
            }));
            nodes.push(r);
        }
        slot.replaceChildren(...nodes);
    }
}

// ------------------------------------------------------------------ recording

function pickMime(): string {
    for (const t of ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"]) {
        if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) return t;
    }
    return "";
}

/** Turns whatever the phone recorded into mono 44.1 kHz samples, silence trimmed and level raised. */
async function toSamples(blob: Blob): Promise<Float32Array> {
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    void ctx.close();
    const frames = Math.max(1, Math.ceil(decoded.duration * SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, frames, SAMPLE_RATE); // mixes to mono and resamples
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const data = (await offline.startRendering()).getChannelData(0);

    let peak = 0;
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    if (peak < 0.005) throw new Error("The recording is silent. Check the microphone and try again.");
    // Trim silence at both ends (keep a little air), then raise the level.
    const gate = peak * 0.06;
    let start = 0;
    let end = data.length - 1;
    while (start < end && Math.abs(data[start]) < gate) start++;
    while (end > start && Math.abs(data[end]) < gate) end--;
    const pad = Math.floor(SAMPLE_RATE * 0.12);
    start = Math.max(0, start - pad);
    end = Math.min(data.length - 1, end + pad);
    const gain = 0.9 / peak;
    const out = new Float32Array(end - start + 1);
    for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, data[start + i] * gain));
    return out;
}

/** Compressed lossless FLAC (16 bit). The encoder is only loaded when someone records. */
async function toFlac(samples: Float32Array): Promise<Blob> {
    const { default: flac } = await import("@audio/encode-flac");
    const encoder = await flac({ sampleRate: SAMPLE_RATE, channels: 1, bitDepth: 16, compression: 8 });
    const a = encoder.encode([samples]);
    const b = encoder.flush();
    encoder.free();
    return new Blob([a, b], { type: "audio/flac" });
}

const TERMS =
    "I agree that my recordings are published on Open Tagalog under the Creative Commons Attribution-ShareAlike 4.0 licence (CC BY-SA 4.0), that anyone may listen to and reuse them under that licence, and that I can ask the admin to remove them at any time.";

/** A file picked from disk must really be FLAC or WAV, and small enough. Returns an error message or null. */
async function checkFile(file: File): Promise<string | null> {
    if (file.size > MAX_FILE_BYTES) return "That file is larger than 8 MB.";
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const tag = (a: number, b: number) => String.fromCharCode(...head.slice(a, b));
    if (!(tag(0, 4) === "fLaC" || (tag(0, 4) === "RIFF" && tag(8, 12) === "WAVE"))) return "Please choose a FLAC or WAV file.";
    try {
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
        void ctx.close();
        if (decoded.duration > 30) return "That recording is longer than 30 seconds.";
    } catch {
        return "That file could not be read as audio.";
    }
    return null;
}

export type RecorderState = { natural: boolean; clear: boolean; word: boolean };

export function openRecorder(key: string, label: string, detail: string, state: RecorderState, onSaved: () => void | Promise<void>): void {
    const rights = rightsOf(getSession());
    const dialog = document.createElement("dialog");
    dialog.style.cssText = "max-width:min(34rem,94vw);border:1px solid var(--border);border-radius:12px;background:var(--bg);color:var(--fg);padding:1.25rem";
    dialog.innerHTML = `
      <h2 style="margin-top:0"></h2>
      <p class="muted" data-detail></p>
      <div data-consent hidden>
        <p class="muted" data-terms></p>
        <label><input type="checkbox" data-agree /> I agree</label>
      </div>
      <fieldset data-style-box hidden style="border:1px solid var(--border);border-radius:8px;margin:0 0 0.75rem">
        <legend>Which version?</legend>
        <label style="display:block"><input type="radio" name="style" value="natural" checked /> <strong>Natural</strong>: say it the way you really say it</label>
        <label style="display:block"><input type="radio" name="style" value="clear" /> <strong>Clear</strong>: slow and careful, the stressed syllable clearly stronger, still a believable pronunciation (not exaggerated)</label>
      </fieldset>
      <section data-saved-section hidden>
        <h3>Your saved recordings</h3>
        <p class="muted">Listen to what is already saved in your voice for this word.</p>
        <p><button type="button" data-play-natural class="audio-btn" hidden>Play natural</button>
           <button type="button" data-play-clear class="audio-btn" hidden>Play clear</button></p>
        <p class="muted" data-saved-times></p>
      </section>
      <section data-record-section hidden>
        <h3>Record</h3>
        <p class="muted" data-record-note>Say it naturally, as you would to a learner. One word or phrase only. This is saved in your own voice and never replaces anyone else's recording.</p>
        <p><button type="button" data-rec class="audio-btn" style="min-width:8rem">Record</button>
           <span data-timer class="muted"></span></p>
        <audio controls hidden data-preview style="width:100%"></audio>
        <p><button type="button" data-save hidden>Save recording</button></p>
      </section>
      <section data-files-section hidden>
        <h3>Files</h3>
        <p class="muted">Download the FLAC file, edit it (for example cut out silence) in any audio editor such as Audacity, then upload it again. Only FLAC or WAV, up to 8 MB.</p>
        <p><button type="button" data-download hidden>Download for editing</button></p>
        <p><label>Upload an edited file <input type="file" data-file accept=".flac,.wav,audio/flac,audio/wav" /></label></p>
        <audio controls hidden data-file-preview style="width:100%"></audio>
        <p><button type="button" data-save-file hidden>Save edited file</button></p>
      </section>
      <section data-delete-section hidden>
        <h3>Remove</h3>
        <p><button type="button" data-delete>Delete this recording</button></p>
      </section>
      <p data-msg role="status" class="muted"></p>
      <p><button type="button" data-close>Close</button></p>`;
    (dialog.querySelector("h2") as HTMLElement).textContent = label;
    (dialog.querySelector("[data-detail]") as HTMLElement).textContent = detail;
    (dialog.querySelector("[data-terms]") as HTMLElement).textContent = TERMS;
    document.body.append(dialog);

    const q = <T extends HTMLElement>(s: string) => dialog.querySelector(s) as T;
    const rec = q<HTMLButtonElement>("[data-rec]");
    const save = q<HTMLButtonElement>("[data-save]");
    const preview = q<HTMLAudioElement>("[data-preview]");
    const msg = q("[data-msg]");
    const timer = q("[data-timer]");
    const consent = q("[data-consent]");
    const agree = q<HTMLInputElement>("[data-agree]");
    const fileInput = q<HTMLInputElement>("[data-file]");
    const filePreview = q<HTMLAudioElement>("[data-file-preview]");
    const saveFile = q<HTMLButtonElement>("[data-save-file]");
    let flacBlob: Blob | null = null;
    let pickedFile: File | null = null;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let tick: number | undefined;

    // Playback of what this person has already saved (their own voice only), natural and clear, so they can compare the two.
    const own = getSession()?.voice;
    if (own && (state.natural || state.clear)) {
        void loadManifest().then((manifest) => {
            const mine = manifest[key]?.voices?.[own];
            if (!mine) return;
            q("[data-saved-section]").hidden = false;
            const natural = q<HTMLButtonElement>("[data-play-natural]");
            const clear = q<HTMLButtonElement>("[data-play-clear]");
            natural.hidden = false;
            natural.addEventListener("click", () => void play(key, mine.v, own, false));
            const lines = [`Natural: ${recordedText(mine.v, mine.t0)}`];
            if (mine.c) lines.push(`Clear: ${recordedText(mine.c.v, mine.c.t0)}`);
            q("[data-saved-times]").textContent = lines.join(". ") + ".";
            if (state.word) {
                clear.hidden = false;
                clear.disabled = !mine.c;
                clear.title = mine.c ? "" : "No clear version recorded yet";
                clear.addEventListener("click", () => mine.c && void play(key, mine.c.v, own, true));
            }
        });
    }

    q("[data-record-section]").hidden = !rights.record;
    q("[data-files-section]").hidden = !rights.files;
    // Which version is being worked on. Only single words have a clear version.
    let style: "natural" | "clear" = "natural";
    const exists = () => state[style];
    const applyStyle = () => {
        q("[data-download]").hidden = !(rights.files && exists());
        q("[data-delete-section]").hidden = !(rights.delete && exists());
        q("[data-record-note]").textContent =
            style === "clear"
                ? "Say it slowly and carefully, with the stressed syllable clearly stronger, as you would to someone learning. It must still sound like real Tagalog, not a caricature. This is saved in your own voice."
                : "Say it naturally, as you would to a learner. One word or phrase only. This is saved in your own voice and never replaces anyone else's recording.";
        const blocked = style === "clear" && !state.natural;
        if (blocked) msg.textContent = "Record the natural version first, then add the clear version.";
        rec.disabled = blocked || !allowed();
        fileInput.disabled = blocked || !allowed();
    };
    q("[data-style-box]").hidden = !state.word;
    dialog.querySelectorAll<HTMLInputElement>('input[name="style"]').forEach((r) =>
        r.addEventListener("change", () => {
            style = r.value as "natural" | "clear";
            flacBlob = null;
            preview.hidden = true;
            save.hidden = true;
            msg.textContent = "";
            applyStyle();
        }),
    );

    const needsConsent = !getSession()?.consent;
    const allowed = () => !needsConsent || agree.checked;
    consent.hidden = !needsConsent;
    agree.addEventListener("change", applyStyle);
    applyStyle();

    const cleanup = () => {
        clearInterval(tick);
        stream?.getTracks().forEach((t) => t.stop());
    };
    const close = () => {
        cleanup();
        dialog.close();
        dialog.remove();
    };
    q("[data-close]").addEventListener("click", close);
    dialog.addEventListener("cancel", () => {
        cleanup();
        dialog.remove();
    });

    async function ensureConsent() {
        if (!needsConsent || getSession()?.consent) return;
        const r = await authed("/consent", { method: "POST" });
        if (!r.ok) throw new Error("Could not save your agreement.");
        const s = getSession();
        if (s) saveSession({ ...s, consent: true });
        consent.hidden = true;
    }

    const failText = (status: number) =>
        status === 401 ? "Your session expired. Please sign in again on the Recorders page." : status === 403 ? "You are not allowed to do that." : `Could not save (${status}).`;

    // ----- record in the browser, store as FLAC
    async function stopped(chunks: Blob[], mime: string) {
        cleanup();
        rec.textContent = "Record again";
        try {
            msg.textContent = "Processing...";
            flacBlob = await toFlac(await toSamples(new Blob(chunks, { type: mime || "audio/webm" })));
            preview.src = URL.createObjectURL(flacBlob);
            preview.hidden = false;
            save.hidden = false;
            msg.textContent = "Listen back. Happy with it? Save it. If not, record again.";
        } catch (e) {
            flacBlob = null;
            save.hidden = true;
            msg.textContent = (e as Error).message || "That recording could not be processed.";
        }
    }

    rec.addEventListener("click", async () => {
        if (recorder && recorder.state === "recording") {
            recorder.stop();
            return;
        }
        try {
            await ensureConsent();
            stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
            const mime = pickMime();
            const chunks: Blob[] = [];
            recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
            recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
            recorder.onstop = () => void stopped(chunks, recorder?.mimeType ?? mime);
            recorder.start();
            preview.hidden = true;
            save.hidden = true;
            msg.textContent = "Recording... tap Stop when you are done.";
            rec.textContent = "Stop";
            const began = Date.now();
            tick = window.setInterval(() => {
                const s = (Date.now() - began) / 1000;
                timer.textContent = `${s.toFixed(1)} s`;
                if (s >= MAX_SECONDS) recorder?.stop();
            }, 100);
        } catch (e) {
            msg.textContent = (e as Error).message.includes("Permission")
                ? "The microphone is blocked. Allow it in your browser settings and try again."
                : `Could not start recording: ${(e as Error).message}`;
        }
    });

    async function upload(body: Blob, type: string, edited: boolean, button: HTMLButtonElement) {
        button.disabled = true;
        msg.textContent = "Saving...";
        const res = await authed(`/upload?k=${encodeURIComponent(key)}${edited ? "&mode=edited" : ""}${style === "clear" ? "&style=clear" : ""}`, { method: "POST", body, headers: { "Content-Type": type } });
        if (res.ok) {
            // The first recording gives a person their voice code; remember it so their buttons are right at once.
            const done = (await res.json().catch(() => ({}))) as { voice?: string };
            const s = getSession();
            if (s && done.voice) saveSession({ ...s, voice: done.voice });
            state[style] = true;
            msg.textContent = "Saved. Thank you!";
            await onSaved();
            setTimeout(close, 700);
        } else {
            button.disabled = false;
            msg.textContent = failText(res.status);
        }
    }
    save.addEventListener("click", () => flacBlob && void upload(flacBlob, "audio/flac", false, save));

    // ----- files: download for editing, upload an edited file
    q("[data-download]").addEventListener("click", async () => {
        msg.textContent = "Preparing the file...";
        const res = await authed(`/download?k=${encodeURIComponent(key)}${style === "clear" ? "&style=clear" : ""}`);
        if (!res.ok) {
            msg.textContent = failText(res.status);
            return;
        }
        const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `${key.replace(/[^a-z0-9._-]+/gi, "_")}${style === "clear" ? "-clear" : ""}.flac`;
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
        msg.textContent = `Downloaded ${name}. Edit it, then upload it below.`;
    });

    fileInput.addEventListener("change", async () => {
        pickedFile = fileInput.files?.[0] ?? null;
        saveFile.hidden = true;
        filePreview.hidden = true;
        if (!pickedFile) return;
        try {
            await ensureConsent();
        } catch (e) {
            msg.textContent = (e as Error).message;
            return;
        }
        msg.textContent = "Checking the file...";
        const problem = await checkFile(pickedFile);
        if (problem) {
            pickedFile = null;
            msg.textContent = problem;
            return;
        }
        filePreview.src = URL.createObjectURL(pickedFile);
        filePreview.hidden = false;
        saveFile.hidden = false;
        msg.textContent = "Listen to the edited file. Happy with it? Save it.";
    });
    saveFile.addEventListener("click", () => pickedFile && void upload(pickedFile, pickedFile.type || "application/octet-stream", true, saveFile));

    // ----- delete
    q("[data-delete]").addEventListener("click", async () => {
        if (!confirm(style === "clear" ? `Delete your clear version of "${label}"? This cannot be undone.` : `Delete your recording of "${label}"${state.clear ? ", including your clear version" : ""}? This cannot be undone.`)) return;
        const res = await authed(`/audio?k=${encodeURIComponent(key)}${style === "clear" ? "&style=clear" : ""}`, { method: "DELETE" });
        if (res.ok) {
            state[style] = false;
            if (style === "natural") state.clear = false;
            msg.textContent = "Deleted.";
            await onSaved();
            setTimeout(close, 500);
        } else msg.textContent = failText(res.status);
    });

    dialog.showModal();
}

// ------------------------------------------------------------------ Google sign-in for recorders (used on the Recorders page)

export function loadGoogleIdentity(): Promise<void> {
    if ((window as any).google?.accounts?.id) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.onload = () => resolve();
        s.onerror = () => reject(new Error("Could not load Google sign-in."));
        document.head.append(s);
    });
}

export async function renderGoogleButton(target: HTMLElement, onSession: (s: Session) => void, onError: (m: string) => void) {
    if (IS_APP) {
        // The app cannot use Google's browser button: sign in with the phone's own account picker instead.
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = "Sign in as a voice recorder";
        b.addEventListener("click", async () => {
            b.disabled = true;
            try {
                const res = await nativeLogin();
                if (!res?.idToken) throw new Error("Google did not return a sign-in. Try again.");
                onSession(await startSession(res.idToken));
            } catch (e) {
                onError((e as Error).message || "Sign-in was cancelled.");
            }
            b.disabled = false;
        });
        target.replaceChildren(b);
        return;
    }
    await loadGoogleIdentity();
    const id = (window as any).google.accounts.id;
    id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (resp: { credential: string }) => {
            try {
                onSession(await startSession(resp.credential));
            } catch (e) {
                onError((e as Error).message);
            }
        },
    });
    id.renderButton(target, { theme: "outline", size: "large", text: "signin_with" });
}
