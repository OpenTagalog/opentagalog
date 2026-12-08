// Open Tagalog audio service (Cloudflare Worker).
//
// What it does: lets the admin and appointed native speakers upload recordings, and serves them to everyone.
// Learners never sign in and are never registered here.
//
// Bindings and settings (see worker/README.md):
//   AUDIO            KV namespace holding recordings, the manifest and the list of speakers
//   GOOGLE_CLIENT_ID the public OAuth client ID of the site
//   ADMIN_EMAIL      secret: Google email of the admin
//   SESSION_SECRET   secret: random string used to sign session tokens
//   ALLOWED_ORIGINS  optional, comma separated list of site origins allowed to call the API

const MAX_BYTES = 3 * 1024 * 1024; // a spoken word or sentence as 22 kHz mono WAV is far smaller
const SESSION_DAYS = 30;
const KEY_PATTERN = /^[a-z0-9][a-z0-9:_#./-]{0,150}$/i;
const DEFAULT_ORIGINS = "https://opentagalog.github.io,http://localhost:4321,http://localhost:4399";

const enc = new TextEncoder();
const dec = new TextDecoder();

// ------------------------------------------------------------------ small helpers

const b64u = (bytes) => {
    let s = "";
    for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmac(secret, data) {
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
}

const json = (data, status = 200, headers = {}) =>
    new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });

const normEmail = (e) => String(e ?? "").trim().toLowerCase();
const looksLikeEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;

// ------------------------------------------------------------------ sessions

async function makeSession(env, email) {
    const payload = b64u(enc.encode(JSON.stringify({ e: email, x: Date.now() + SESSION_DAYS * 864e5 })));
    return `${payload}.${b64u(await hmac(env.SESSION_SECRET, payload))}`;
}

async function readSession(env, token) {
    const [payload, sig] = String(token ?? "").split(".");
    if (!payload || !sig) return null;
    try {
        if (!sameBytes(fromB64u(sig), await hmac(env.SESSION_SECRET, payload))) return null;
        const data = JSON.parse(dec.decode(fromB64u(payload)));
        return data.x > Date.now() ? normEmail(data.e) : null;
    } catch {
        return null;
    }
}

/** Checks a Google sign-in token with Google and returns the verified email, or null. */
async function verifyGoogle(env, idToken) {
    if (!idToken) return null;
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    if (!res.ok) return null;
    const t = await res.json();
    const issuerOk = t.iss === "accounts.google.com" || t.iss === "https://accounts.google.com";
    if (t.aud !== env.GOOGLE_CLIENT_ID || !issuerOk) return null;
    if (String(t.email_verified) !== "true" || Number(t.exp) * 1000 < Date.now()) return null;
    return normEmail(t.email);
}

// ------------------------------------------------------------------ storage

const getPeople = async (env) => (await env.AUDIO.get("people", "json")) ?? {};
const putPeople = (env, people) => env.AUDIO.put("people", JSON.stringify(people));
const getManifest = async (env) => (await env.AUDIO.get("manifest", "json")) ?? {};

function roleOf(env, people, email) {
    if (email && email === normEmail(env.ADMIN_EMAIL)) return "admin";
    return people[email]?.role === "native" ? "native" : "none";
}

async function who(env, request) {
    const header = request.headers.get("Authorization") ?? "";
    const email = await readSession(env, header.replace(/^Bearer\s+/i, ""));
    if (!email) return null;
    const people = await getPeople(env);
    const role = roleOf(env, people, email);
    return { email, role, people, consent: !!people[email]?.consentAt };
}

// ------------------------------------------------------------------ CORS

function corsFor(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS).split(",").map((s) => s.trim());
    const headers = { Vary: "Origin" };
    if (origin && allowed.includes(origin)) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Methods"] = "GET,POST,DELETE,OPTIONS";
        headers["Access-Control-Allow-Headers"] = "Authorization,Content-Type";
        headers["Access-Control-Max-Age"] = "86400";
    }
    return headers;
}

// ------------------------------------------------------------------ handler

export default {
    async fetch(request, env) {
        const cors = corsFor(request, env);
        if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
        try {
            const res = await route(request, env);
            for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
            return res;
        } catch (err) {
            return json({ error: "Server error" }, 500, cors);
        }
    },
};

async function route(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method;
    const key = url.searchParams.get("k");

    if (path === "/" && method === "GET") return json({ service: "opentagalog-audio", ok: true });

    // ----- public: what recordings exist, and the recordings themselves
    if (path === "/manifest" && method === "GET") {
        return json(await getManifest(env), 200, { "Cache-Control": "public, max-age=30" });
    }
    if (path === "/audio" && method === "GET") {
        if (!key || !KEY_PATTERN.test(key)) return json({ error: "Bad key" }, 400);
        const bytes = await env.AUDIO.get(`a:${key}`, "arrayBuffer");
        if (!bytes) return json({ error: "Not found" }, 404);
        // The page asks for ?v=<version>, so a new recording gets a new URL and old ones can be cached for long.
        return new Response(bytes, { headers: { "Content-Type": "audio/wav", "Cache-Control": "public, max-age=31536000, immutable" } });
    }

    // ----- sign in: swap a Google sign-in token for a 30 day session token
    if (path === "/session" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = await verifyGoogle(env, body.idToken);
        if (!email) return json({ error: "Sign-in could not be verified" }, 401);
        const people = await getPeople(env);
        const role = roleOf(env, people, email);
        if (role !== "none") {
            people[email] = { ...(people[email] ?? { role: "native", addedAt: Date.now() }), lastAt: Date.now() };
            await putPeople(env, people);
        }
        return json({ token: await makeSession(env, email), email, role, consent: !!people[email]?.consentAt });
    }

    const me = await who(env, request);
    if (!me) return json({ error: "Please sign in" }, 401);

    if (path === "/me" && method === "GET") return json({ email: me.email, role: me.role, consent: me.consent });

    if (path === "/consent" && method === "POST") {
        if (me.role === "none") return json({ error: "Not a recorder" }, 403);
        me.people[me.email] = { ...(me.people[me.email] ?? { role: "native", addedAt: Date.now() }), consentAt: Date.now() };
        await putPeople(env, me.people);
        return json({ ok: true });
    }

    if (path === "/upload" && method === "POST") {
        if (me.role === "none") return json({ error: "Not a recorder" }, 403);
        if (!me.consent) return json({ error: "Please accept the recording terms first" }, 403);
        if (!key || !KEY_PATTERN.test(key)) return json({ error: "Bad key" }, 400);
        const bytes = await request.arrayBuffer();
        if (bytes.byteLength > MAX_BYTES) return json({ error: "Recording too large" }, 413);
        const head = new Uint8Array(bytes.slice(0, 12));
        const isWav = dec.decode(head.slice(0, 4)) === "RIFF" && dec.decode(head.slice(8, 12)) === "WAVE";
        if (!isWav) return json({ error: "Recording must be a WAV file" }, 415);
        await env.AUDIO.put(`a:${key}`, bytes);
        const manifest = await getManifest(env);
        const v = Date.now();
        manifest[key] = { v };
        await env.AUDIO.put("manifest", JSON.stringify(manifest));
        if (me.role === "native") {
            me.people[me.email].count = (me.people[me.email].count ?? 0) + 1;
            await putPeople(env, me.people);
        }
        return json({ ok: true, v });
    }

    // ----- admin only
    if (me.role !== "admin") return json({ error: "Admin only" }, 403);

    if (path === "/audio" && method === "DELETE") {
        if (!key || !KEY_PATTERN.test(key)) return json({ error: "Bad key" }, 400);
        await env.AUDIO.delete(`a:${key}`);
        const manifest = await getManifest(env);
        delete manifest[key];
        await env.AUDIO.put("manifest", JSON.stringify(manifest));
        return json({ ok: true });
    }

    if (path === "/people" && method === "GET") {
        return json({ people: Object.entries(me.people).map(([email, p]) => ({ email, ...p })) });
    }
    if (path === "/people" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = normEmail(body.email);
        if (!looksLikeEmail(email)) return json({ error: "That does not look like an email address" }, 400);
        if (Object.keys(me.people).length >= 50) return json({ error: "Too many speakers" }, 400);
        me.people[email] = { ...(me.people[email] ?? {}), role: "native", addedAt: me.people[email]?.addedAt ?? Date.now() };
        await putPeople(env, me.people);
        return json({ ok: true });
    }
    if (path === "/people" && method === "DELETE") {
        const email = normEmail(url.searchParams.get("email"));
        delete me.people[email];
        await putPeople(env, me.people);
        return json({ ok: true });
    }

    return json({ error: "Not found" }, 404);
}
