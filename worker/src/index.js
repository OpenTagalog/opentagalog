// Open Tagalog audio service (Cloudflare Worker).
//
// What it does: lets the admin and people the admin trusts upload native speaker recordings, and serves them to everyone.
// Learners are never registered here. Signing in with Google only proves who someone is. A person is listed for the
// admin only after they tick "I want to be a voice recorder" in the Account menu (POST /recorder), with no rights
// until the admin ticks some. They can remove themselves again (DELETE /recorder).
// Who made each recording is kept in a private "authors" map (never in the public manifest).
//
// Bindings and settings (see worker/README.md):
//   AUDIO            KV namespace holding recordings, the manifest and the list of people
//   GOOGLE_CLIENT_ID the public OAuth client ID of the site
//   ADMIN_EMAIL      secret: Google email of the admin
//   SESSION_SECRET   secret: random string used to sign session tokens
//   ALLOWED_ORIGINS  optional, comma separated list of site origins allowed to call the API
//
// Rights, set per person by the admin:
//   record  record and re-record in the browser
//   files   download a recording for editing, and upload an edited file
//   delete  remove a recording
//   admin   manage this list and everyone's rights (implies all the others)
// The admin set on the server always has every right and cannot be edited.

const MAX_BYTES = 8 * 1024 * 1024; // a spoken word or sentence as lossless FLAC is far smaller
const SESSION_DAYS = 30;
const MAX_PEOPLE = 200; // stops anyone filling the list by volunteering with many accounts
const KEY_PATTERN = /^[a-z0-9][a-z0-9:_#./-]{0,150}$/i;
const DEFAULT_ORIGINS = "https://opentagalog.github.io,http://localhost:4321,http://localhost:4399";
const RIGHTS = ["record", "files", "delete", "admin"];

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

/** What kind of audio a file is, judged from its first bytes (not from what the caller claims). */
function sniff(buffer) {
    const head = new Uint8Array(buffer.slice(0, 12));
    const tag = (from, to) => dec.decode(head.slice(from, to));
    if (tag(0, 4) === "fLaC") return "flac";
    if (tag(0, 4) === "RIFF" && tag(8, 12) === "WAVE") return "wav";
    return null;
}
const MIME = { flac: "audio/flac", wav: "audio/wav" };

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

// ------------------------------------------------------------------ storage and rights

const getPeople = async (env) => (await env.AUDIO.get("people", "json")) ?? {};
const putPeople = (env, people) => env.AUDIO.put("people", JSON.stringify(people));
const getManifest = async (env) => (await env.AUDIO.get("manifest", "json")) ?? {};
// recording key -> email of the person who made it. Private: only counts and the admin's list use it.
const getAuthors = async (env) => (await env.AUDIO.get("authors", "json")) ?? {};
const countIn = (authors, email) => Object.values(authors).filter((a) => a === email).length;

const noRights = () => ({ record: false, files: false, delete: false, admin: false });
const allRights = () => ({ record: true, files: true, delete: true, admin: true });

function cleanRights(input) {
    const out = noRights();
    for (const r of RIGHTS) out[r] = input?.[r] === true;
    // An admin has every right.
    return out.admin ? allRights() : out;
}

function rightsOf(env, people, email) {
    if (email && email === normEmail(env.ADMIN_EMAIL)) return allRights();
    const p = people[email];
    if (!p) return noRights();
    if (p.rights) return cleanRights(p.rights);
    // Entries written before rights existed: speakers could record and use files.
    return p.role === "native" ? { record: true, files: true, delete: false } : noRights();
}

const roleOf = (env, email, rights) =>
    email === normEmail(env.ADMIN_EMAIL) || rights.admin ? "admin" : RIGHTS.some((r) => rights[r]) ? "native" : "none";

async function who(env, request) {
    const header = request.headers.get("Authorization") ?? "";
    const email = await readSession(env, header.replace(/^Bearer\s+/i, ""));
    if (!email) return null;
    const people = await getPeople(env);
    const rights = rightsOf(env, people, email);
    return { email, rights, role: roleOf(env, email, rights), people, consent: !!people[email]?.consentAt };
}

// applied: the person has volunteered as a recorder (is on the admin's list). count: recordings they made.
const summary = (me, env, authors) => ({
    email: me.email,
    role: me.role,
    rights: me.rights,
    consent: me.consent,
    applied: me.email !== normEmail(env.ADMIN_EMAIL) && !!me.people[me.email],
    count: countIn(authors, me.email),
});

// ------------------------------------------------------------------ CORS

function corsFor(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = (env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS).split(",").map((s) => s.trim());
    const headers = { Vary: "Origin" };
    if (origin && allowed.includes(origin)) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Methods"] = "GET,POST,DELETE,OPTIONS";
        headers["Access-Control-Allow-Headers"] = "Authorization,Content-Type";
        headers["Access-Control-Expose-Headers"] = "Content-Disposition";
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
    const badKey = !key || !KEY_PATTERN.test(key);

    if (path === "/" && method === "GET") return json({ service: "opentagalog-audio", ok: true });

    // ----- public: what recordings exist, and the recordings themselves
    if (path === "/manifest" && method === "GET") {
        return json(await getManifest(env), 200, { "Cache-Control": "public, max-age=30" });
    }
    if (path === "/audio" && method === "GET") {
        if (badKey) return json({ error: "Bad key" }, 400);
        const bytes = await env.AUDIO.get(`a:${key}`, "arrayBuffer");
        if (!bytes) return json({ error: "Not found" }, 404);
        // The page asks for ?v=<version>, so a new recording gets a new URL and old ones can be cached for long.
        return new Response(bytes, { headers: { "Content-Type": MIME[sniff(bytes)] ?? "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable" } });
    }

    // ----- sign in: swap a Google sign-in token for a 30 day session token
    if (path === "/session" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = await verifyGoogle(env, body.idToken);
        if (!email) return json({ error: "Sign-in could not be verified" }, 401);
        const people = await getPeople(env);
        // Signing in never adds anyone to the list. Only people who already volunteered get their last-active date updated.
        if (people[email]) {
            people[email].lastAt = Date.now();
            await putPeople(env, people);
        }
        const rights = rightsOf(env, people, email);
        const me = { email, rights, people, role: roleOf(env, email, rights), consent: !!people[email]?.consentAt };
        return json({ token: await makeSession(env, email), ...summary(me, env, await getAuthors(env)) });
    }

    const me = await who(env, request);
    if (!me) return json({ error: "Please sign in" }, 401);

    if (path === "/me" && method === "GET") return json(summary(me, env, await getAuthors(env)));

    // ----- a person volunteers as a recorder, or withdraws
    if (path === "/recorder" && method === "POST") {
        if (me.email === normEmail(env.ADMIN_EMAIL)) return json({ error: "The admin is always a recorder" }, 400);
        if (!me.people[me.email]) {
            if (Object.keys(me.people).length >= MAX_PEOPLE) return json({ error: "The list is full" }, 400);
            me.people[me.email] = { rights: noRights(), addedAt: Date.now(), appliedAt: Date.now(), lastAt: Date.now() };
            await putPeople(env, me.people);
        }
        return json({ ok: true, ...summary(me, env, await getAuthors(env)), applied: true });
    }
    if (path === "/recorder" && method === "DELETE") {
        if (me.email === normEmail(env.ADMIN_EMAIL)) return json({ error: "The admin cannot be removed" }, 400);
        delete me.people[me.email];
        await putPeople(env, me.people);
        return json({ ok: true, applied: false });
    }

    if (path === "/consent" && method === "POST") {
        if (me.role === "none") return json({ error: "No rights yet" }, 403);
        me.people[me.email] = { ...(me.people[me.email] ?? { rights: me.rights, addedAt: Date.now() }), consentAt: Date.now() };
        await putPeople(env, me.people);
        return json({ ok: true });
    }

    if (path === "/upload" && method === "POST") {
        const edited = url.searchParams.get("mode") === "edited";
        if (edited ? !me.rights.files : !(me.rights.record || me.rights.files)) return json({ error: "Not allowed" }, 403);
        if (!me.consent) return json({ error: "Please accept the recording terms first" }, 403);
        if (badKey) return json({ error: "Bad key" }, 400);
        const bytes = await request.arrayBuffer();
        if (bytes.byteLength > MAX_BYTES) return json({ error: "Recording too large" }, 413);
        const format = sniff(bytes);
        if (!format) return json({ error: "Recording must be a FLAC or WAV file" }, 415);
        await env.AUDIO.put(`a:${key}`, bytes);
        const manifest = await getManifest(env);
        const v = Date.now();
        manifest[key] = { v, f: format };
        await env.AUDIO.put("manifest", JSON.stringify(manifest));
        // Remember who made it. An edited file keeps its original author.
        const authors = await getAuthors(env);
        if (!(edited && authors[key])) authors[key] = me.email;
        await env.AUDIO.put("authors", JSON.stringify(authors));
        return json({ ok: true, v, format });
    }

    if (path === "/download" && method === "GET") {
        if (!me.rights.files) return json({ error: "Not allowed" }, 403);
        if (badKey) return json({ error: "Bad key" }, 400);
        const bytes = await env.AUDIO.get(`a:${key}`, "arrayBuffer");
        if (!bytes) return json({ error: "Not found" }, 404);
        const format = sniff(bytes) ?? "bin";
        const name = key.replace(/[^a-z0-9._-]+/gi, "_");
        return new Response(bytes, {
            headers: { "Content-Type": MIME[format] ?? "application/octet-stream", "Content-Disposition": `attachment; filename="${name}.${format}"`, "Cache-Control": "no-store" },
        });
    }

    if (path === "/audio" && method === "DELETE") {
        if (!me.rights.delete) return json({ error: "Not allowed" }, 403);
        if (badKey) return json({ error: "Bad key" }, 400);
        await env.AUDIO.delete(`a:${key}`);
        const manifest = await getManifest(env);
        delete manifest[key];
        await env.AUDIO.put("manifest", JSON.stringify(manifest));
        const authors = await getAuthors(env);
        if (authors[key]) {
            delete authors[key];
            await env.AUDIO.put("authors", JSON.stringify(authors));
        }
        return json({ ok: true });
    }

    // ----- admin only: who is listed and what they may do
    if (me.role !== "admin") return json({ error: "Admin only" }, 403);

    if (path === "/people" && method === "GET") {
        const manifest = await getManifest(env);
        const authors = await getAuthors(env);
        return json({
            recordings: Object.keys(manifest).length,
            people: Object.entries(me.people)
                .filter(([email]) => email !== normEmail(env.ADMIN_EMAIL))
                .map(([email, p]) => ({ email, ...p, rights: rightsOf(env, me.people, email), count: countIn(authors, email) })),
        });
    }
    if (path === "/people" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = normEmail(body.email);
        if (!looksLikeEmail(email)) return json({ error: "That does not look like an email address" }, 400);
        if (email === normEmail(env.ADMIN_EMAIL)) return json({ error: "The admin always has every right" }, 400);
        if (!me.people[email] && Object.keys(me.people).length >= MAX_PEOPLE) return json({ error: "Too many people" }, 400);
        const existing = me.people[email] ?? { addedAt: Date.now() };
        // Without a rights object a new person gets the usual speaker rights; the dashboard sends the full set.
        const rights = body.rights ? cleanRights(body.rights) : me.people[email] ? rightsOf(env, me.people, email) : { record: true, files: true, delete: false };
        me.people[email] = { ...existing, rights };
        delete me.people[email].role;
        await putPeople(env, me.people);
        return json({ ok: true, rights });
    }
    if (path === "/people" && method === "DELETE") {
        const email = normEmail(url.searchParams.get("email"));
        delete me.people[email];
        await putPeople(env, me.people);
        return json({ ok: true });
    }

    return json({ error: "Not found" }, 404);
}
