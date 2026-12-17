// Tests the service worker logic (website/opentagalog/sw-template.js) with a fake browser environment.
import { readFileSync } from "node:fs";
import vm from "node:vm";

let failed = 0;
const ok = (name, cond) => {
    console.log(`${cond ? "ok  " : "FAIL"} ${name}`);
    if (!cond) failed++;
};

const API = "https://api.example";
const src = readFileSync(new URL("../website/opentagalog/sw-template.js", import.meta.url), "utf8")
    .replace("__VERSION__", "v1").replace("__BASE__", "/site").replace("__API_ORIGIN__", API)
    .replace("__PRECACHE__", JSON.stringify(["/site/", "/site/course/"]));

function makeWorld({ online = true } = {}) {
    const stores = new Map();
    const open = async (name) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const m = stores.get(name);
        const key = (r) => new URL(typeof r === "string" ? r : r.url, "https://site.test").href.split("#")[0];
        const strip = (u) => u.split("?")[0];
        return {
            match: async (r, o = {}) => {
                const k = key(r);
                const hit = o.ignoreSearch ? [...m].find(([u]) => strip(u) === strip(k)) : [k, m.get(k)];
                return hit?.[1]?.clone();
            },
            put: async (r, res) => void m.set(key(r), res),
            add: async (u) => void m.set(new URL(u, "https://x.test").pathname, new Response("page " + u)),
            addAll: async (us) => us.forEach((u) => m.set(key(u), new Response("page " + u))),
        };
    };
    const listeners = {};
    const fetched = [];
    const self = {
        location: { origin: "https://site.test" },
        addEventListener: (t, f) => (listeners[t] = f),
        skipWaiting: async () => {},
        clients: { claim: async () => {} },
    };
    const caches = {
        open,
        keys: async () => [...stores.keys()],
        delete: async (n) => stores.delete(n),
    };
    const world = { self, caches, stores, listeners, fetched, online };
    const fetchFn = async (req) => {
        fetched.push(typeof req === "string" ? req : req.url);
        if (!world.online) throw new TypeError("offline");
        return new Response("net " + (typeof req === "string" ? req : req.url));
    };
    vm.runInNewContext(src, { self, caches, fetch: fetchFn, Response, URL, Promise, setTimeout, clearTimeout, console });
    return world;
}

async function dispatch(world, request) {
    let result;
    const event = { request, respondWith: (p) => (result = p) };
    world.listeners.fetch(event);
    return result;
}
const req = (url, init = {}) => new Request(url, init);

// install and activate
{
    const w = makeWorld();
    let wait;
    w.listeners.install({ waitUntil: (p) => (wait = p) });
    await wait;
    ok("install keeps the listed pages", w.stores.get("ot-static-v1")?.size === 2);
    w.stores.set("ot-static-old", new Map());
    w.stores.set("ot-audio", new Map([["a", new Response("x")]]));
    w.listeners.activate({ waitUntil: (p) => (wait = p) });
    await wait;
    ok("activate removes old page copies", !w.stores.has("ot-static-old"));
    ok("activate keeps saved recordings", w.stores.has("ot-audio"));
}

// audio from the saved copy
{
    const w = makeWorld({ online: false });
    const u = `${API}/audio?k=umaga&voice=v1&v=5`;
    const audio = await w.caches.open("ot-audio");
    await audio.put(u, new Response(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), { headers: { "Content-Type": "audio/flac" } }));
    let r = await (await dispatch(w, req(u)));
    ok("saved audio plays offline", r.status === 200 && (await r.arrayBuffer()).byteLength === 10);
    r = await dispatch(w, req(u, { headers: { Range: "bytes=2-5" } }));
    const part = new Uint8Array(await r.arrayBuffer());
    ok("range request gets 206 with the right bytes", r.status === 206 && part.length === 4 && part[0] === 2 && r.headers.get("Content-Range") === "bytes 2-5/10");
    r = await dispatch(w, req(u, { headers: { Range: "bytes=0-" } }));
    ok("open-ended range works", r.status === 206 && r.headers.get("Content-Range") === "bytes 0-9/10");
    r = await dispatch(w, req(u, { headers: { Range: "bytes=-3" } }));
    ok("suffix range works", r.status === 206 && r.headers.get("Content-Range") === "bytes 7-9/10");
    r = await dispatch(w, req(u, { headers: { Range: "bytes=50-60" } }));
    ok("range past the end gets 416", r.status === 416);
}
{
    const w = makeWorld();
    const r = await dispatch(w, req(`${API}/audio?k=other&voice=v1&v=1`));
    ok("unsaved audio comes from the network", (await r.text()).startsWith("net "));
}

// api lists and everything else
{
    const w = makeWorld();
    const m = `${API}/manifest`;
    await (await dispatch(w, req(m))).text();
    await new Promise((r) => setTimeout(r, 10));
    w.online = false;
    const r = await dispatch(w, req(m));
    ok("last manifest is kept for offline use", (await r.text()) === "net " + m);
    ok("sign-in and the rest are never handled", (await dispatch(w, req(`${API}/me`))) === undefined);
    ok("posts are never handled", (await dispatch(w, req(`${API}/upload`, { method: "POST" }))) === undefined);
    ok("other sites are never handled", (await dispatch(w, req("https://elsewhere.test/x"))) === undefined);
}

// pages
{
    const w = makeWorld();
    let wait;
    w.listeners.install({ waitUntil: (p) => (wait = p) });
    await wait;
    w.online = false;
    let r = await dispatch(w, req("https://site.test/site/course/"));
    ok("a page works offline", (await r.text()) === "page /site/course/");
    r = await dispatch(w, req("https://site.test/site/course/?x=1"));
    ok("a page with a query works offline", (await r.text()) === "page /site/course/");
    w.online = true;
    r = await dispatch(w, req("https://site.test/site/course/"));
    ok("online, the newest page is used", (await r.text()).startsWith("net "));
}

console.log(failed ? `\n${failed} failed` : "\nAll service worker tests passed");
process.exit(failed ? 1 : 0);
