// Optional progress sync through the learner's own Google Drive.
// Only the hidden "appDataFolder" is used: a private file that only this app can see.
// No server of ours is involved; the browser talks to Google directly.
import { load, save, type Progress } from "./progress";
import { GOOGLE_CLIENT_ID } from "../lib/config";

const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const FILE_NAME = "opentagalog-progress.json";
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

let token: string | null = null;

export const syncAvailable = (): boolean => GOOGLE_CLIENT_ID !== "";
export const signedIn = (): boolean => token !== null;

function loadGoogleScript(): Promise<void> {
    if ((window as any).google?.accounts?.oauth2) return Promise.resolve();
    // Loaded only when the learner clicks sign in, never on page load.
    return new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.onload = () => resolve();
        s.onerror = () => reject(new Error("Could not load Google sign-in."));
        document.head.appendChild(s);
    });
}

export async function signIn(): Promise<void> {
    await loadGoogleScript();
    await new Promise<void>((resolve, reject) => {
        const client = (window as any).google.accounts.oauth2.initTokenClient({
            client_id: GOOGLE_CLIENT_ID,
            scope: SCOPE,
            callback: (r: any) => {
                if (r.error) return reject(new Error(r.error));
                token = r.access_token;
                resolve();
            },
            error_callback: (e: any) => reject(new Error(e?.type ?? "sign-in cancelled")),
        });
        client.requestAccessToken();
    });
}

export function signOut(): void {
    if (token) (window as any).google?.accounts?.oauth2?.revoke(token, () => {});
    token = null;
}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`Google Drive error ${res.status}`);
    return res;
}

async function findFileId(): Promise<string | null> {
    const q = encodeURIComponent(`name='${FILE_NAME}'`);
    const res = await call(`${DRIVE}/files?spaces=appDataFolder&q=${q}&fields=files(id)`);
    return (await res.json()).files?.[0]?.id ?? null;
}

/** Newest answer wins per exercise; a lesson counts as completed if completed on either side. */
export function merge(a: Progress, b: Progress): Progress {
    const out: Progress = { version: 1, lessons: {} };
    for (const id of new Set([...Object.keys(a.lessons), ...Object.keys(b.lessons)])) {
        const x = a.lessons[id];
        const y = b.lessons[id];
        const exercises = { ...(x?.exercises ?? {}) };
        for (const [ex, r] of Object.entries(y?.exercises ?? {})) {
            if (!exercises[ex] || r.at > exercises[ex].at) exercises[ex] = r;
        }
        out.lessons[id] = { completed: !!(x?.completed || y?.completed), exercises };
    }
    return out;
}

/** Downloads, merges with local progress, saves locally and uploads. Returns a status message. */
export async function syncNow(): Promise<string> {
    const id = await findFileId();
    let remote: Progress = { version: 1, lessons: {} };
    if (id) {
        const text = await (await call(`${DRIVE}/files/${id}?alt=media`)).text();
        try {
            const p = JSON.parse(text);
            if (p?.version === 1 && typeof p.lessons === "object") remote = p;
        } catch {
            /* corrupt remote file: it will be replaced by the merged result */
        }
    }
    const merged = merge(load(), remote);
    save(merged);
    const body = JSON.stringify(merged);
    if (id) {
        await call(`${UPLOAD}/files/${id}?uploadType=media`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body,
        });
    } else {
        const boundary = "opentagalog" + Date.now();
        const metadata = JSON.stringify({ name: FILE_NAME, parents: ["appDataFolder"] });
        await call(`${UPLOAD}/files?uploadType=multipart`, {
            method: "POST",
            headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
            body:
                `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
                `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`,
        });
    }
    return "Synced with your Google Drive.";
}
