// Native speaker audio: play buttons for everyone, record and re-record buttons for the admin and appointed speakers.
// There is deliberately no computer voice anywhere. Audio exists only where a native speaker recorded it.
//
// A page marks a spot with <span class="audio-slot" data-audio-key="..." data-audio-label="...">.
// refreshAudio() fills each spot with the right buttons for the current visitor.
import { AUDIO_API, GOOGLE_CLIENT_ID } from "../lib/config";

const SESSION_KEY = "opentagalog.recorder.v1";
const SAMPLE_RATE = 22050;
const MAX_SECONDS = 12;

export type Role = "admin" | "native" | "none";
export type Session = { token: string; email: string; role: Role; consent: boolean };
type Manifest = Record<string, { v: number }>;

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
export const canRecord = (s: Session | null): boolean => !!s && (s.role === "admin" || s.role === "native");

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

/** Asks the service for the current role (it can change when the admin adds or removes speakers). */
export async function refreshSession(): Promise<Session | null> {
    const s = getSession();
    if (!s) return null;
    const res = await fetch(apiUrl("/me"), { headers: { Authorization: `Bearer ${s.token}` } });
    if (res.status === 401) {
        saveSession(null);
        return null;
    }
    if (!res.ok) return s;
    const me = await res.json();
    const next = { ...s, role: me.role, email: me.email, consent: me.consent };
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
        manifestPromise = fetch(apiUrl("/manifest"), force ? { cache: "reload" } : undefined)
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({}));
    }
    return manifestPromise;
}

// ------------------------------------------------------------------ playback

let playing: HTMLAudioElement | null = null;
function play(key: string, v: number) {
    playing?.pause();
    playing = new Audio(`${apiUrl("/audio")}?k=${encodeURIComponent(key)}&v=${v}`);
    void playing.play();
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
    const recorder = canRecord(session);

    for (const slot of slots) {
        const key = slot.dataset.audioKey!;
        const label = slot.dataset.audioLabel ?? key;
        const entry = manifest[key];
        const nodes: HTMLElement[] = [];
        if (entry) {
            const p = button("▶", `Play ${label}`, "Play the native speaker");
            p.addEventListener("click", () => play(key, entry.v));
            nodes.push(p);
        }
        if (recorder) {
            const r = button(entry ? "↻" : "+", `${entry ? "Re-record" : "Record"} ${label}`, entry ? "Re-record this" : "Record this");
            r.classList.add("audio-rec");
            r.addEventListener("click", () => openRecorder(key, label, slot.dataset.audioDetail ?? "", async () => {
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

/** Turns whatever the phone recorded into a small mono WAV that plays in every browser. */
async function toWav(blob: Blob): Promise<Blob> {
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

    const n = end - start + 1;
    const out = new DataView(new ArrayBuffer(44 + n * 2));
    const text = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    text(0, "RIFF");
    out.setUint32(4, 36 + n * 2, true);
    text(8, "WAVEfmt ");
    out.setUint32(16, 16, true);
    out.setUint16(20, 1, true);
    out.setUint16(22, 1, true);
    out.setUint32(24, SAMPLE_RATE, true);
    out.setUint32(28, SAMPLE_RATE * 2, true);
    out.setUint16(32, 2, true);
    out.setUint16(34, 16, true);
    text(36, "data");
    out.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
        const s = Math.max(-1, Math.min(1, data[start + i] * gain));
        out.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([out.buffer], { type: "audio/wav" });
}

const TERMS =
    "I agree that my recordings are published on Open Tagalog under the Creative Commons Attribution-ShareAlike 4.0 licence (CC BY-SA 4.0), that anyone may listen to and reuse them under that licence, and that I can ask the admin to remove them at any time.";

export function openRecorder(key: string, label: string, detail: string, onSaved: () => void | Promise<void>): void {
    const dialog = document.createElement("dialog");
    dialog.style.cssText = "max-width:min(32rem,92vw);border:1px solid var(--border);border-radius:12px;background:var(--bg);color:var(--fg);padding:1.25rem";
    const session = getSession();
    dialog.innerHTML = `
      <h2 style="margin-top:0"></h2>
      <p class="muted" data-detail></p>
      <p class="muted">Say it naturally, as you would to a learner. One word or phrase only.</p>
      <div data-consent hidden>
        <p class="muted" data-terms></p>
        <label><input type="checkbox" data-agree /> I agree</label>
      </div>
      <p><button type="button" data-rec class="audio-btn" style="min-width:8rem">Record</button>
         <span data-timer class="muted"></span></p>
      <audio controls hidden data-preview style="width:100%"></audio>
      <p data-msg role="status" class="muted"></p>
      <p><button type="button" data-save hidden>Save recording</button>
         <button type="button" data-close>Close</button></p>`;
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
    let wav: Blob | null = null;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let tick: number | undefined;

    const needsConsent = !session?.consent;
    consent.hidden = !needsConsent;
    rec.disabled = needsConsent;
    agree.addEventListener("change", () => (rec.disabled = !agree.checked));

    const cleanup = () => {
        clearInterval(tick);
        stream?.getTracks().forEach((t) => t.stop());
    };
    q("[data-close]").addEventListener("click", () => {
        cleanup();
        dialog.close();
        dialog.remove();
    });
    dialog.addEventListener("cancel", () => {
        cleanup();
        dialog.remove();
    });

    async function stopped(chunks: Blob[], mime: string) {
        cleanup();
        rec.textContent = "Record again";
        try {
            msg.textContent = "Processing...";
            wav = await toWav(new Blob(chunks, { type: mime || "audio/webm" }));
            preview.src = URL.createObjectURL(wav);
            preview.hidden = false;
            save.hidden = false;
            msg.textContent = "Listen back. Happy with it? Save it. If not, record again.";
        } catch (e) {
            wav = null;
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
            if (needsConsent && !getSession()?.consent) {
                const r = await authed("/consent", { method: "POST" });
                if (!r.ok) throw new Error("Could not save your agreement.");
                const s = getSession();
                if (s) saveSession({ ...s, consent: true });
                consent.hidden = true;
            }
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

    save.addEventListener("click", async () => {
        if (!wav) return;
        save.disabled = true;
        msg.textContent = "Saving...";
        const res = await authed(`/upload?k=${encodeURIComponent(key)}`, { method: "POST", body: wav, headers: { "Content-Type": "audio/wav" } });
        if (res.ok) {
            msg.textContent = "Saved. Thank you!";
            await onSaved();
            setTimeout(() => {
                dialog.close();
                dialog.remove();
            }, 700);
        } else {
            save.disabled = false;
            msg.textContent =
                res.status === 401 ? "Your session expired. Please sign in again on the Recorders page." : `Could not save (${res.status}).`;
        }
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
