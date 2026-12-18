// Latest app version: read from the GitHub release of the project (public, no account, nothing about the learner is sent).
// Used by the download page (shows latest version and date) and by the app at start (tells the learner a newer version exists).
export const RELEASE_API = "https://api.github.com/repos/OpenTagalog/opentagalog/releases/latest";
export const RELEASES_PAGE = "https://github.com/OpenTagalog/opentagalog/releases/latest";
export const APK_URL = "https://github.com/OpenTagalog/opentagalog/releases/latest/download/opentagalog.apk";

export interface LatestRelease {
    version: string; // "0.4.0"
    published: string; // ISO date from GitHub
}

/** "v0.4.0" or "0.4.0" to [0, 4, 0]; null if it is not a plain dotted number. */
export function parseVersion(s: string): number[] | null {
    const m = /^v?(\d+(?:\.\d+)*)$/.exec(String(s).trim());
    return m ? m[1].split(".").map(Number) : null;
}

/** True when `latest` is a higher version than `current`. Unreadable versions are never "newer". */
export function isNewer(latest: string, current: string): boolean {
    const a = parseVersion(latest);
    const b = parseVersion(current);
    if (!a || !b) return false;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const x = a[i] ?? 0;
        const y = b[i] ?? 0;
        if (x !== y) return x > y;
    }
    return false;
}

/** Reads the latest release; null when offline, rate-limited or the answer looks wrong. Never throws. */
export async function fetchLatest(fetcher: typeof fetch = fetch): Promise<LatestRelease | null> {
    try {
        const r = await fetcher(RELEASE_API, { headers: { Accept: "application/vnd.github+json" } });
        if (!r.ok) return null;
        const j = await r.json();
        const version = String(j.tag_name ?? "").replace(/^v/, "");
        if (!parseVersion(version) || !j.published_at) return null;
        return { version, published: String(j.published_at) };
    } catch {
        return null;
    }
}

/** "18 December 2026" (English, independent of the phone's language so the page reads the same everywhere). */
export function prettyDate(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}
