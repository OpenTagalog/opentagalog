// Optional progress sync through the learner's own Google Drive.
// Only the hidden "appDataFolder" is used: a private file that only this app can see.
// No server of ours is involved; the browser talks to Google directly.
import { load, save, migrate, mergeProgress, type Progress } from "./progress";
import { GOOGLE_CLIENT_ID, IS_APP, NATIVE_GOOGLE_CLIENT_ID } from "../lib/config";
import { loadPref, savePref } from "./voice-store";

const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const FILE_NAME = "opentagalog-progress.json";
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

// The Drive access token lives for about an hour. It is kept in this tab's session storage only, so moving between pages
// does not ask again, and closing the tab forgets it.
const TOKEN_KEY = "opentagalog.drive.token";
function restoreToken(): string | null {
    try {
        const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? "null");
        if (t && typeof t.token === "string" && t.exp > Date.now()) return t.token;
    } catch {
        /* storage unavailable */
    }
    return null;
}
let token: string | null = restoreToken();

export const syncAvailable = (): boolean => GOOGLE_CLIENT_ID !== "" || IS_APP;
// In the Android app "signed in" means: the learner switched sync on. It is remembered on the phone; the short-lived Google
// access token is renewed by the phone's account picker whenever it is needed (see ensureToken).
const APP_FLAG = "opentagalog.sync.app";
const appSyncOn = (): boolean => {
    try {
        return localStorage.getItem(APP_FLAG) === "1";
    } catch {
        return false;
    }
};
const setAppSyncOn = (on: boolean): void => {
    try {
        if (on) localStorage.setItem(APP_FLAG, "1");
        else localStorage.removeItem(APP_FLAG);
    } catch {
        /* storage unavailable */
    }
};
export const signedIn = (): boolean => (IS_APP ? appSyncOn() : token !== null);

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

function setToken(value: string, expiresInSeconds: number): void {
    token = value;
    try {
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + (expiresInSeconds - 60) * 1000 }));
    } catch {
        /* storage unavailable */
    }
}

// In the Android app Google's browser sign-in does not work, so the phone's own account picker is used through the
// "SocialLogin" plugin, reached through the app's own bridge object (the website carries no copy of the plugin's code).
let nativeReady = false;
function nativePlugin(): any {
    const plugin = (window as any).Capacitor?.Plugins?.SocialLogin;
    if (!plugin) throw new Error("Google sign-in is not available in this app.");
    return plugin;
}
/** quiet: pick the phone's account without asking when there is only one (a window still appears if Google needs one). */
async function nativeSignIn(quiet = false): Promise<void> {
    const plugin = nativePlugin();
    if (!nativeReady) {
        await plugin.initialize({ google: { webClientId: NATIVE_GOOGLE_CLIENT_ID } });
        nativeReady = true;
    }
    const options = quiet ? { scopes: [SCOPE], style: "bottom", autoSelectEnabled: true } : { scopes: [SCOPE] };
    const res = await plugin.login({ provider: "google", options });
    const value = res?.result?.accessToken?.token;
    if (!value) throw new Error("Google did not give access to your Drive.");
    setToken(value, 3600);
    setAppSyncOn(true);
}

/** In the app: makes sure there is a usable access token (after a restart or an hour there is none). */
async function ensureToken(): Promise<void> {
    if (IS_APP && token === null && appSyncOn()) await nativeSignIn(true);
}

export async function signIn(): Promise<void> {
    if (IS_APP) return nativeSignIn();
    await loadGoogleScript();
    await new Promise<void>((resolve, reject) => {
        const client = (window as any).google.accounts.oauth2.initTokenClient({
            client_id: GOOGLE_CLIENT_ID,
            scope: SCOPE,
            callback: (r: any) => {
                if (r.error) return reject(new Error(r.error));
                token = r.access_token;
                try {
                    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + ((Number(r.expires_in) || 3600) - 60) * 1000 }));
                } catch {
                    /* storage unavailable */
                }
                resolve();
            },
            error_callback: (e: any) => reject(new Error(e?.type ?? "sign-in cancelled")),
        });
        client.requestAccessToken();
    });
}

export function signOut(): void {
    if (IS_APP) {
        setAppSyncOn(false);
        void nativePlugin().logout({ provider: "google" }).catch(() => undefined);
    }
    if (token) (window as any).google?.accounts?.oauth2?.revoke(token, () => {});
    token = null;
    try {
        sessionStorage.removeItem(TOKEN_KEY);
    } catch {
        /* storage unavailable */
    }
}

async function call(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    await ensureToken();
    const res = await fetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    });
    // The app's token lasts about an hour; ask the phone for a new one (no window if the account is already chosen) and retry once.
    if (res.status === 401 && IS_APP && !retried) {
        token = null;
        await nativeSignIn(true);
        return call(url, init, true);
    }
    if (!res.ok) throw new Error(`Google Drive error ${res.status}`);
    return res;
}

async function findFileId(): Promise<string | null> {
    const q = encodeURIComponent(`name='${FILE_NAME}'`);
    const res = await call(`${DRIVE}/files?spaces=appDataFolder&q=${q}&fields=files(id)`);
    return (await res.json()).files?.[0]?.id ?? null;
}

/** Downloads, merges with local progress, saves locally and uploads. Returns a status message. */
let busy = false;
export const isSyncing = (): boolean => busy;

export async function syncNow(): Promise<string> {
    busy = true;
    try {
        return await syncOnce();
    } finally {
        busy = false;
        try {
            localStorage.setItem("opentagalog.sync.last", String(Date.now()));
        } catch {
            /* storage unavailable */
        }
    }
}

/** For the app: a sync shortly after progress changed (several changes in a row become one), errors ignored. */
let soon: number | undefined;
export function syncSoon(): void {
    if (!IS_APP || !appSyncOn() || busy) return;
    window.clearTimeout(soon);
    soon = window.setTimeout(() => void syncNow().catch(() => undefined), 3000);
}

/** For the app: a sync when it is opened, at most every ten minutes. */
export function syncOnOpen(): Promise<string | null> {
    if (!IS_APP || !appSyncOn()) return Promise.resolve(null);
    const last = Number(localStorage.getItem("opentagalog.sync.last") ?? 0);
    if (Date.now() - last < 10 * 60 * 1000) return Promise.resolve(null);
    return syncNow().catch(() => null);
}

async function syncOnce(): Promise<string> {
    const id = await findFileId();
    let remote: Progress | null = null;
    if (id) {
        const text = await (await call(`${DRIVE}/files/${id}?alt=media`)).text();
        try {
            remote = migrate(JSON.parse(text));
        } catch {
            /* corrupt remote file: it will be replaced by the merged result */
        }
    }
    // The listening preference travels in the same file; whichever device changed it last wins.
    const local = load();
    local.settings = { voice: loadPref() };
    const merged = remote ? mergeProgress(local, remote) : local;
    save(merged);
    if (merged.settings?.voice) savePref(merged.settings.voice);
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
