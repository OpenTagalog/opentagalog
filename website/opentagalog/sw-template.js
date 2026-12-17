// Open Tagalog service worker. make-sw.mjs fills in the placeholders after every build and writes dist/sw.js.
//
// What it does:
//  - keeps every page of the site (text, styles, scripts) for offline use, replaced on every new release;
//  - answers the audio service's recording requests from the copies a learner saved with "Save for offline"
//    (Range requests included, which Safari needs);
//  - keeps the last list of recordings and voices, so play buttons still appear without a connection.
// Nothing is ever sent anywhere by it, and it never touches sign-in, uploads or other requests.

const VERSION = "__VERSION__";
const BASE = "__BASE__";
const API_ORIGIN = "__API_ORIGIN__";
const PRECACHE = __PRECACHE__;

const STATIC = `ot-static-${VERSION}`;
const AUDIO = "ot-audio"; // saved recordings, written by the page (scripts/offline.ts)
const API = "ot-api"; // last manifest and voices lists

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(STATIC)
            .then((cache) => cache.addAll(PRECACHE))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((names) => Promise.all(names.filter((n) => n.startsWith("ot-static-") && n !== STATIC).map((n) => caches.delete(n))))
            .then(() => self.clients.claim()),
    );
});

async function networkFirst(request, cacheName, ms) {
    const cache = await caches.open(cacheName);
    const net = fetch(request);
    try {
        const res = await Promise.race([net, new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), ms))]);
        if (res.ok) void cache.put(request, res.clone());
        return res;
    } catch {
        const hit = await cache.match(request, { ignoreSearch: cacheName === STATIC, ignoreVary: true });
        if (hit) return hit;
        if (request.mode === "navigate") {
            const home = await cache.match(`${BASE}/`);
            if (home) return home;
        }
        return net; // nothing saved: let the real answer or error through
    }
}

async function cacheFirst(request) {
    const cache = await caches.open(STATIC);
    const hit = await cache.match(request);
    if (hit) return hit;
    const res = await fetch(request);
    if (res.ok) void cache.put(request, res.clone());
    return res;
}

async function audio(request) {
    const cache = await caches.open(AUDIO);
    const hit = await cache.match(request.url, { ignoreVary: true });
    if (!hit) return fetch(request);
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
    if (!range) return hit;
    const bytes = await hit.arrayBuffer();
    const size = bytes.byteLength;
    let start = range[1] === "" ? Math.max(0, size - Number(range[2])) : Number(range[1]);
    let end = range[1] === "" || range[2] === "" ? size - 1 : Math.min(Number(range[2]), size - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(bytes.slice(start, end + 1), {
        status: 206,
        headers: {
            "Content-Type": hit.headers.get("Content-Type") ?? "audio/flac",
            "Content-Range": `bytes ${start}-${end}/${size}`,
            "Content-Length": String(end - start + 1),
            "Accept-Ranges": "bytes",
        },
    });
}

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);

    if (API_ORIGIN && url.origin === API_ORIGIN) {
        if (url.pathname === "/audio") event.respondWith(audio(request));
        else if (url.pathname === "/manifest" || url.pathname === "/voices") event.respondWith(networkFirst(request, API, 4000));
        return; // everything else (sign-in, uploads, feedback) goes straight to the network
    }

    if (url.origin !== self.location.origin || !url.pathname.startsWith(`${BASE}/`)) return;
    if (url.pathname.startsWith(`${BASE}/_astro/`)) event.respondWith(cacheFirst(request));
    else event.respondWith(networkFirst(request, STATIC, 3000));
});
