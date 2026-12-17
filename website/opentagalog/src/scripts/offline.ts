// Offline use: the service worker (sw.js) keeps the site's pages; this file saves recordings on request.
//
// A "group" is whatever a Save button covers (a lesson, a unit, a dictionary topic). Saving fetches every
// recording of the words in the group, for every voice, natural and clear, and stores them in the browser's
// own cache ("ot-audio"). Recordings are stored once, however many groups need them. Nothing leaves the device.
import { apiUrl, audioEnabled, loadManifest } from "./audio";
import { url } from "../lib/url";
import { IS_APP } from "../lib/config";

const CACHE = "ot-audio";
const STORE = "opentagalog.offline.v1";

type Entry = { voices?: Record<string, { v: number; c?: { v: number } }> };
export type Group = { id: string; label: string; keys: string[]; savedAt: number };

export const offlineSupported = (): boolean => "caches" in window && audioEnabled();

// ------------------------------------------------------------------ service worker

export function registerWorker(): void {
    if (IS_APP || !import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
        void navigator.serviceWorker.register(url("/sw.js"), { scope: url("/") }).catch(() => undefined);
    });
}

// ------------------------------------------------------------------ what is saved

const readGroups = (): Group[] => {
    try {
        const g = JSON.parse(localStorage.getItem(STORE) ?? "[]");
        return Array.isArray(g) ? g : [];
    } catch {
        return [];
    }
};
const writeGroups = (g: Group[]) => localStorage.setItem(STORE, JSON.stringify(g));
export const savedGroups = (): Group[] => readGroups();

/** Every recording address for a word: each voice, natural and clear. The version number changes when a recording is replaced. */
function urlsFor(key: string, entry: Entry | undefined): string[] {
    const out: string[] = [];
    for (const [voice, x] of Object.entries(entry?.voices ?? {})) {
        out.push(`${apiUrl("/audio")}?k=${encodeURIComponent(key)}&voice=${voice}&v=${x.v}`);
        if (x.c) out.push(`${apiUrl("/audio")}?k=${encodeURIComponent(key)}&voice=${voice}&style=clear&v=${x.c.v}`);
    }
    return out;
}

async function wanted(keys: string[]): Promise<string[]> {
    const manifest = (await loadManifest()) as Record<string, Entry>;
    return [...new Set(keys.flatMap((k) => urlsFor(k, manifest[k])))];
}

/** How many recordings the group has and how many of them are already saved. */
export async function status(keys: string[]): Promise<{ total: number; saved: number }> {
    const urls = await wanted(keys);
    const cache = await caches.open(CACHE);
    let saved = 0;
    for (const u of urls) if (await cache.match(u, { ignoreVary: true })) saved++;
    return { total: urls.length, saved };
}

export async function save(group: Omit<Group, "savedAt">, onProgress: (done: number, total: number) => void): Promise<void> {
    const urls = await wanted(group.keys);
    const cache = await caches.open(CACHE);
    const todo: string[] = [];
    for (const u of urls) if (!(await cache.match(u, { ignoreVary: true }))) todo.push(u);
    // Ask the browser to keep the saved recordings even when the phone is short of space (it may say no).
    void navigator.storage?.persist?.().catch(() => undefined);
    let done = urls.length - todo.length;
    onProgress(done, urls.length);
    const queue = [...todo];
    const worker = async () => {
        for (let u = queue.shift(); u !== undefined; u = queue.shift()) {
            const res = await fetch(u);
            if (!res.ok) throw new Error("A recording could not be downloaded.");
            await cache.put(u, res);
            onProgress(++done, urls.length);
        }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    // Drop older versions of the same words (a recording that was replaced since an earlier save).
    const keep = new Set(urls);
    const mine = new Set(group.keys);
    for (const req of await cache.keys()) {
        if (!keep.has(req.url) && mine.has(new URL(req.url).searchParams.get("k") ?? "")) await cache.delete(req, { ignoreVary: true });
    }
    writeGroups([...readGroups().filter((g) => g.id !== group.id), { ...group, savedAt: Date.now() }]);
}

/** Removes the group's recordings, except those another saved group still needs. */
export async function remove(id: string): Promise<void> {
    const groups = readGroups();
    const gone = groups.find((g) => g.id === id);
    const rest = groups.filter((g) => g.id !== id);
    writeGroups(rest);
    if (!gone) return;
    const needed = new Set(rest.flatMap((g) => g.keys));
    const drop = new Set(gone.keys.filter((k) => !needed.has(k)));
    const cache = await caches.open(CACHE);
    for (const req of await cache.keys()) {
        if (drop.has(new URL(req.url).searchParams.get("k") ?? "")) await cache.delete(req, { ignoreVary: true });
    }
}

/** Size of the saved recordings in bytes (exact: counts the stored bodies). */
export async function savedBytes(keys?: string[]): Promise<number> {
    const cache = await caches.open(CACHE);
    const only = keys ? new Set(keys) : null;
    let total = 0;
    for (const req of await cache.keys()) {
        if (only && !only.has(new URL(req.url).searchParams.get("k") ?? "")) continue;
        const res = await cache.match(req, { ignoreVary: true });
        if (res) total += (await res.clone().arrayBuffer()).byteLength;
    }
    return total;
}

export const prettySize = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// ------------------------------------------------------------------ the buttons

/** The audio keys a Save button covers: the pages it names, or else the words on this page (within its scope). */
async function keysFor(el: HTMLElement): Promise<string[]> {
    const pages = el.dataset.offlinePages?.split(",").filter(Boolean);
    const found = new Set<string>();
    if (pages?.length) {
        for (const p of pages) {
            const html = await fetch(p).then((r) => (r.ok ? r.text() : "")).catch(() => "");
            for (const m of html.matchAll(/data-audio-key="([^"]+)"/g)) found.add(m[1]);
        }
    } else {
        const scope = el.closest(el.dataset.offlineScope ?? "body") ?? document.body;
        scope.querySelectorAll<HTMLElement>("[data-audio-key]").forEach((s) => found.add(s.dataset.audioKey!));
    }
    return [...found];
}

/** Turns an element with data-offline-id and data-offline-label into a "Save for offline" control. */
export async function mountOffline(el: HTMLElement): Promise<void> {
    if (!offlineSupported() || el.dataset.mounted) return;
    el.dataset.mounted = "1";
    const id = el.dataset.offlineId!;
    const label = el.dataset.offlineLabel ?? id;
    const keys = await keysFor(el);
    const first = await status(keys);
    if (first.total === 0) return; // nothing recorded yet: no button

    const btn = document.createElement("button");
    btn.type = "button";
    const note = document.createElement("span");
    note.className = "muted offline-note";
    note.setAttribute("role", "status");
    el.classList.add("offline-control");
    el.replaceChildren(btn, " ", note);

    const show = async () => {
        const s = await status(keys);
        if (s.saved === s.total) {
            btn.textContent = "Remove from this device";
            btn.dataset.mode = "remove";
            note.textContent = `Saved for offline: ${s.total} recording${s.total === 1 ? "" : "s"}, ${prettySize(await savedBytes(keys))}.`;
        } else {
            btn.textContent = s.saved ? "Save the rest for offline" : "Save audio for offline";
            btn.dataset.mode = "save";
            note.textContent = s.saved ? `${s.saved} of ${s.total} recordings saved.` : `${s.total} recording${s.total === 1 ? "" : "s"} available.`;
        }
        btn.disabled = false;
    };
    btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
            if (btn.dataset.mode === "remove") await remove(id);
            else {
                await save({ id, label, keys }, (d, t) => (note.textContent = `Saving ${d} of ${t}...`));
            }
        } catch (e) {
            note.textContent = e instanceof DOMException && e.name === "QuotaExceededError" ? "Your device has no space left for this. Free some space and try again." : "Saving failed. Check your connection and try again.";
            btn.disabled = false;
            return;
        }
        await show();
    });
    await show();
}

export function mountAll(root: ParentNode = document): void {
    root.querySelectorAll<HTMLElement>("[data-offline-id]").forEach((el) => void mountOffline(el));
}
