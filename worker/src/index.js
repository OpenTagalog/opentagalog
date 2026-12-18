// Open Tagalog audio service (Cloudflare Worker).
//
// What it does: lets the admin and people the admin trusts upload native speaker recordings, and serves them to everyone.
// Learners are never registered here. Signing in with Google only proves who someone is. A person is listed for the
// admin only after they tick "I want to be a voice recorder" in the Account menu (POST /recorder), with no rights
// until the admin ticks some. They can remove themselves again (DELETE /recorder).
// Every recorder has their own voice (a random code, never their email). A recording lives in the slot of one voice, and
// a person can only ever write to, download from or delete from their own voice. Only the admin can touch other voices.
// The public manifest and voice list never contain an email address; the link from person to voice is private.
// A person can ask to have their recordings removed (POST /removal). They go offline at once, are kept for 4 weeks so the
// person can change their mind (DELETE /removal), and a daily job (scheduled) then deletes them for good. The admin is
// emailed when it starts, 3 days before the end and when it is done.
//
// Bindings and settings (see worker/README.md):
//   AUDIO            KV namespace holding recordings, the manifest and the list of people
//   GOOGLE_CLIENT_ID the public OAuth client ID of the site
//   ADMIN_EMAIL      secret: Google email of the admin
//   SESSION_SECRET   secret: random string used to sign session tokens
//   ALLOWED_ORIGINS  optional, comma separated list of site origins allowed to call the API (https://localhost is the Android app)
//
// Rights, set per person by the admin:
//   record  record and re-record in the browser
//   files   download a recording for editing, and upload an edited file
//   delete  remove a recording
//   admin   manage this list and everyone's rights (implies all the others)
// The admin set on the server always has every right and cannot be edited.
//
// Teachers (optional, GET/POST/DELETE /teacher, GET /teachers, POST /teachers/contact, POST /teachers/report, admin: /teachers/all
// and /teachers/approve): native speakers who offer live lessons apply with a short profile; the admin approves them after
// confirming they are 18 or older (no copy of any ID is kept, only the date of the approval). A signed-in learner can send a
// message to an approved teacher; it is relayed by email with the learner's address as Reply-To and is not stored. Open
// Tagalog does not arrange lessons or payment and never handles money.

const MAX_BYTES = 8 * 1024 * 1024; // a spoken word or sentence as lossless FLAC is far smaller
const SESSION_DAYS = 30;
const MAX_PEOPLE = 200; // stops anyone filling the list by volunteering with many accounts
const KEY_PATTERN = /^[a-z0-9][a-z0-9:_#./-]{0,150}$/i;
const DEFAULT_ORIGINS = "https://opentagalog.github.io,http://localhost:4321,http://localhost:4399,https://localhost";
const RIGHTS = ["record", "files", "delete", "review", "admin"];

// Optional voice details, chosen by the recorder. Only these values are accepted.
const PITCHES = ["higher", "lower"];
const GENDERS = ["female", "male"];
const REGIONS = ["luzon", "visayas", "mindanao"];
// Mother tongue: either a region where Tagalog is the mother tongue, or another language (Tagalog as a second language).
const TONGUES = [
    "manila-ncr", "batangas", "cavite", "laguna-quezon", "bulacan", "tagalog-other",
    "bikol", "cebuano", "hiligaynon", "waray", "ilocano", "kapampangan", "caviteno-chavacano", "zamboangueno-chavacano", "other",
];
const VOICE_PATTERN = /^v[a-z0-9]{3,12}$/;
const MAX_TEACHERS = 100;
const TEACHER_PATTERN = /^t[a-z0-9]{4,12}$/;
const CONTACT_DAY_LIMIT = 100; // contact messages, all learners together, per day
const CONTACT_LEARNER_LIMIT = 5; // per learner, per day
const CONTACT_PAIR_LIMIT = 2; // per learner and teacher, per day
const FEEDBACK_CATEGORIES = ["mistake", "recording", "idea", "other"];
const FEEDBACK_DAY_LIMIT = 40; // all visitors together, per day
const FEEDBACK_IP_LIMIT = 5; // per visitor, per day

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
const putManifest = (env, manifest) => env.AUDIO.put("manifest", JSON.stringify(manifest));
// voice code -> optional public details (pitch, gender, tongue, region). Never contains an email.
const getVoices = async (env) => (await env.AUDIO.get("voices", "json")) ?? {};
const putVoices = (env, voices) => env.AUDIO.put("voices", JSON.stringify(voices));
// email -> teacher profile and approval (see "teachers" below). The public list never contains an email address.
const getTeachers = async (env) => (await env.AUDIO.get("teachers", "json")) ?? {};
const putTeachers = (env, teachers) => env.AUDIO.put("teachers", JSON.stringify(teachers));

// A voice has one natural recording of a word and, for single words, an optional clear one (slow, careful speech).
const STYLES = ["natural", "clear"];
const audioKey = (key, vid, style = "natural") => (style === "clear" ? `a:${key}|${vid}|clear` : `a:${key}|${vid}`);
const countFor = (manifest, vid) => (vid ? Object.values(manifest).filter((e) => e.voices?.[vid]).length : 0);
const clearCountFor = (manifest, vid) => (vid ? Object.values(manifest).filter((e) => e.voices?.[vid]?.c).length : 0);

/** The manifest entry also carries the first voice's version at the top level, so older pages keep working. */
function settle(manifest, key) {
    const entry = manifest[key];
    const first = entry && Object.keys(entry.voices ?? {})[0];
    if (!first) delete manifest[key];
    else {
        entry.v = entry.voices[first].v;
        entry.f = entry.voices[first].f;
    }
}

function newVoiceCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(5));
    return "v" + [...bytes].map((b) => (b % 36).toString(36)).join("");
}

/** The person's own voice code. Created the first time it is needed. */
async function ensureVoice(env, people, email) {
    if (people[email]?.voice) return people[email].voice;
    const voices = await getVoices(env);
    let vid = newVoiceCode();
    while (voices[vid]) vid = newVoiceCode();
    voices[vid] = {};
    people[email] = { ...(people[email] ?? { rights: email === normEmail(env.ADMIN_EMAIL) ? allRights() : noRights(), addedAt: Date.now() }), voice: vid };
    await putVoices(env, voices);
    await putPeople(env, people);
    return vid;
}

/** Cleans optional voice details; anything not on the allowed lists is dropped. */
function cleanProfile(input) {
    const out = {};
    if (PITCHES.includes(input?.pitch)) out.pitch = input.pitch;
    if (GENDERS.includes(input?.gender)) out.gender = input.gender;
    if (REGIONS.includes(input?.region)) out.region = input.region;
    if (TONGUES.includes(input?.tongue)) out.tongue = input.tongue;
    return out;
}

/** Deletes every recording of one voice and its details. Returns how many recordings were removed. */
async function purgeVoice(env, vid) {
    const manifest = await getManifest(env);
    let n = 0;
    for (const key of Object.keys(manifest)) {
        if (!manifest[key].voices?.[vid]) continue;
        await env.AUDIO.delete(audioKey(key, vid));
        if (manifest[key].voices[vid].c) await env.AUDIO.delete(audioKey(key, vid, "clear"));
        delete manifest[key].voices[vid];
        settle(manifest, key);
        n++;
    }
    await putManifest(env, manifest);
    const voices = await getVoices(env);
    if (voices[vid]) {
        voices[vid] = {};
        await putVoices(env, voices);
    }
    return n;
}

// ------------------------------------------------------------------ removal requests (offline now, deleted after 4 weeks)

const REMOVAL_DAYS = 28;
const REMINDER_DAYS = 3;
const RECORDERS_URL = "https://opentagalog.github.io/opentagalog/record/";
const getRemovals = async (env) => (await env.AUDIO.get("removals", "json")) ?? {};
const putRemovals = (env, removals) => env.AUDIO.put("removals", JSON.stringify(removals));
const dateOf = (t) => new Date(t).toISOString().slice(0, 10);

/** Emails the admin (or the feedback address). Returns false when email is not set up or sending failed. */
async function sendMail(env, { subject, text, replyTo, to }) {
    if (!feedbackOn(env)) return false;
    // Mail goes to the admin address unless a single recipient is named (a reviewer hearing about their own suggestion).
    const mail = { sender: env.FEEDBACK_FROM, to: [to ?? env.FEEDBACK_TO], subject, text_body: text };
    if (replyTo) mail.custom_headers = [{ header: "Reply-To", value: replyTo }];
    try {
        const res = await fetch("https://api.smtp2go.com/v3/email/send", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json", "X-Smtp2go-Api-Key": env.SMTP2GO_API_KEY },
            body: JSON.stringify(mail),
        });
        const result = await res.json().catch(() => ({}));
        return res.ok && !(Number(result?.data?.failed ?? 0) > 0);
    } catch {
        return false;
    }
}

/** Takes a voice's recordings offline now and schedules their deletion. Nothing is deleted yet. */
async function takeOffline(env, people, email) {
    const vid = people[email]?.voice;
    if (!vid) return { error: "You have no recordings to remove", status: 400 };
    const removals = await getRemovals(env);
    if (removals[vid]) return { ok: true, ...removalInfo(removals[vid]) };
    const manifest = await getManifest(env);
    const entries = {};
    let only = 0;
    let clear = 0;
    for (const key of Object.keys(manifest)) {
        const mine = manifest[key].voices?.[vid];
        if (!mine) continue;
        if (Object.keys(manifest[key].voices).length === 1) only++; // words that would have no recording at all
        if (mine.c) clear++;
        entries[key] = mine;
        delete manifest[key].voices[vid];
        settle(manifest, key);
    }
    const count = Object.keys(entries).length;
    if (count === 0) return { error: "You have no recordings to remove", status: 400 };
    await putManifest(env, manifest);
    const now = Date.now();
    removals[vid] = { email, requestedAt: now, deleteAt: now + REMOVAL_DAYS * 864e5, count, clear, only, entries };
    await putRemovals(env, removals);
    await sendMail(env, {
        subject: `[Open Tagalog] Removal requested: voice ${vid}`,
        text: [
            `${email} asked to remove their recordings.`,
            "",
            `Voice code: ${vid}`,
            `Recordings taken offline now: ${count} (${clear} with a clear version)`,
            `Words that now have no recording at all: ${only}`,
            `Requested: ${dateOf(now)}`,
            `They will be deleted for good on: ${dateOf(removals[vid].deleteAt)}`,
            "",
            "You can still talk to them. Restore or delete now at: " + RECORDERS_URL,
        ].join("\n"),
    });
    return { ok: true, ...removalInfo(removals[vid]) };
}

const removalInfo = (r) => ({ requestedAt: r.requestedAt, deleteAt: r.deleteAt, count: r.count, clear: r.clear, only: r.only });

/** Puts the recordings of a voice back online. */
async function restoreRemoval(env, vid) {
    const removals = await getRemovals(env);
    const r = removals[vid];
    if (!r) return false;
    const manifest = await getManifest(env);
    for (const [key, mine] of Object.entries(r.entries)) {
        manifest[key] = { ...(manifest[key] ?? {}), voices: { ...(manifest[key]?.voices ?? {}), [vid]: mine } };
        settle(manifest, key);
    }
    await putManifest(env, manifest);
    delete removals[vid];
    await putRemovals(env, removals);
    return true;
}

/** Deletes the offline recordings for good, retires the voice code and unlinks it from the person. */
async function finalizeRemoval(env, people, vid) {
    const removals = await getRemovals(env);
    const r = removals[vid];
    if (!r) return 0;
    let n = 0;
    for (const [key, mine] of Object.entries(r.entries)) {
        await env.AUDIO.delete(audioKey(key, vid));
        if (mine.c) await env.AUDIO.delete(audioKey(key, vid, "clear"));
        n++;
    }
    delete removals[vid];
    await putRemovals(env, removals);
    const voices = await getVoices(env);
    delete voices[vid];
    await putVoices(env, voices);
    const owner = people[r.email];
    if (owner && owner.voice === vid) {
        delete owner.voice;
        await putPeople(env, people);
    }
    return n;
}

/** The daily job: remind the admin 3 days before, and delete what is due. */
async function runRemovals(env) {
    const people = await getPeople(env);
    const now = Date.now();
    for (const [vid, r] of Object.entries(await getRemovals(env))) {
        if (now >= r.deleteAt) {
            const n = await finalizeRemoval(env, people, vid);
            await sendMail(env, { subject: `[Open Tagalog] Removal finished: voice ${vid}`, text: `The ${n} recordings of voice ${vid} (${r.email}) were deleted for good, as requested on ${dateOf(r.requestedAt)}.` });
        } else if (r.deleteAt - now <= REMINDER_DAYS * 864e5 && !r.remindedAt) {
            await sendMail(env, {
                subject: `[Open Tagalog] Removal in ${REMINDER_DAYS} days: voice ${vid}`,
                text: `The recordings of voice ${vid} (${r.email}, ${r.count} recordings) will be deleted for good on ${dateOf(r.deleteAt)}.\nIf they changed their mind you can restore them at ${RECORDERS_URL}`,
            });
            const fresh = await getRemovals(env);
            if (fresh[vid]) {
                fresh[vid].remindedAt = now;
                await putRemovals(env, fresh);
            }
        }
    }
}

const noRights = () => ({ record: false, files: false, delete: false, review: false, admin: false });
const allRights = () => ({ record: true, files: true, delete: true, review: true, admin: true });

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

// applied: the person has volunteered as a recorder (is on the admin's list). count: recordings made in their own voice.
async function summaryFor(env, me) {
    const manifest = await getManifest(env);
    const voices = await getVoices(env);
    const removals = await getRemovals(env);
    const vid = me.people[me.email]?.voice ?? null;
    return {
        email: me.email,
        role: me.role,
        rights: me.rights,
        consent: me.consent,
        applied: me.email !== normEmail(env.ADMIN_EMAIL) && !!me.people[me.email],
        voice: vid,
        profile: vid ? (voices[vid] ?? {}) : {},
        count: countFor(manifest, vid),
        clearCount: clearCountFor(manifest, vid),
        removal: vid && removals[vid] ? removalInfo(removals[vid]) : null,
    };
}

// ------------------------------------------------------------------ teachers

/** Text with control characters removed (line breaks kept when `lines` is true), trimmed and cut to a length. */
const cleanText = (t, max, lines = false) =>
    String(t ?? "").replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f]+/g : /[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

/** The profile fields a teacher may set. Anything else is dropped. */
function cleanTeacher(input) {
    const out = {
        name: cleanText(input?.name, 60),
        intro: cleanText(input?.intro, 600, true),
        lessons: cleanText(input?.lessons, 400, true),
        paused: input?.paused === true,
    };
    if (TONGUES.includes(input?.tongue)) out.tongue = input.tongue;
    if (REGIONS.includes(input?.region)) out.region = input.region;
    return out;
}

const newTeacherId = () => "t" + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
/** What everyone may see of a teacher: never the email. */
const publicTeacher = (t) => ({ id: t.id, name: t.name, intro: t.intro, lessons: t.lessons, tongue: t.tongue ?? null, region: t.region ?? null });
const ownTeacher = (t) => ({ ...publicTeacher(t), paused: !!t.paused, approved: !!t.approved, appliedAt: t.appliedAt, approvedAt: t.approvedAt ?? null });

/** Counts one use of a daily limit. Returns false when the limit is reached. */
async function underLimit(env, key, max) {
    const used = Number(await env.AUDIO.get(key)) || 0;
    if (used >= max) return false;
    await env.AUDIO.put(key, String(used + 1), { expirationTtl: 172800 });
    return true;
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
        headers["Access-Control-Expose-Headers"] = "Content-Disposition";
        headers["Access-Control-Max-Age"] = "86400";
    }
    return headers;
}

// ------------------------------------------------------------------ handler

export default {
    async scheduled(event, env) {
        await runRemovals(env);
    },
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

async function sha256Hex(text) {
    const d = await crypto.subtle.digest("SHA-256", enc.encode(text));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const feedbackOn = (env) => !!(env.SMTP2GO_API_KEY && env.FEEDBACK_TO && env.FEEDBACK_FROM);
const oneLine = (t, max) => String(t ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

/** Visitor feedback, sent to the admin by email (smtp2go). Nothing is stored. */
async function handleFeedback(request, env) {
    if (!feedbackOn(env)) return json({ error: "Feedback is not switched on yet." }, 503);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "Bad request" }, 400);
    // A hidden field that only robots fill in: pretend it worked.
    if (String(body.website ?? "").trim() !== "") return json({ ok: true });
    const message = String(body.message ?? "").trim();
    if (message.length < 5) return json({ error: "Please write a little more." }, 400);
    if (message.length > 2000) return json({ error: "Please keep it under 2000 characters." }, 413);
    const category = FEEDBACK_CATEGORIES.includes(body.category) ? body.category : "other";
    const replyTo = normEmail(body.replyTo);
    if (replyTo && !looksLikeEmail(replyTo)) return json({ error: "That reply address does not look right." }, 400);

    // Limits: everyone together, and each visitor, per day. The visitor is only a one-way hash that expires.
    const day = new Date().toISOString().slice(0, 10);
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const dayKey = `fb:day:${day}`;
    const ipKey = `fb:ip:${(await sha256Hex(`${env.SESSION_SECRET}|${ip}`)).slice(0, 24)}:${day}`;
    const total = Number(await env.AUDIO.get(dayKey)) || 0;
    const mine = Number(await env.AUDIO.get(ipKey)) || 0;
    if (total >= FEEDBACK_DAY_LIMIT || mine >= FEEDBACK_IP_LIMIT) return json({ error: "Too many messages today. Please try again tomorrow." }, 429);

    const page = oneLine(body.page, 200);
    const title = oneLine(body.title, 120);
    const subject = oneLine(`[Open Tagalog feedback] ${category}: ${title || page || "site"}`, 150);
    const text = [`Category: ${category}`, `Page: ${page || "(not given)"}${title ? ` (${title})` : ""}`, replyTo ? `Reply to: ${replyTo}` : "Reply to: (not given)", "", message].join("\n");
    const sent = await sendMail(env, { subject, text, replyTo });
    if (!sent) return json({ error: "The message could not be sent. Please try again later." }, 502);
    const ttl = { expirationTtl: 172800 };
    await env.AUDIO.put(dayKey, String(total + 1), ttl);
    await env.AUDIO.put(ipKey, String(mine + 1), ttl);
    return json({ ok: true });
}

// ------------------------------------------------------------------ native review of the course texts
// An item (a vocabulary row, a dialogue, an exercise, a lesson text) is reviewed when a reviewer marked it correct and no
// suggestion for it is open. A mark belongs to the exact text it was given for (a short hash made when the site is built),
// so editing the text reopens the review. Reviewers appear only as a pseudonymous code; their email is kept for the
// notification about their own suggestion and is shown to the admin only.
const REVIEW_ID = /^[a-z0-9/_.#:-]{1,120}$/i;
const REVIEW_HASH = /^[a-f0-9]{6,20}$/;
const MAX_SUGGESTION = 1000;
const MAX_OPEN_PER_ITEM = 10;
const REVIEWER_DAY_LIMIT = 300;
const SITE = "https://opentagalog.github.io/opentagalog";

const getReviews = async (env) => JSON.parse((await env.AUDIO.get("reviews")) ?? "{}");
const putReviews = (env, reviews) => env.AUDIO.put("reviews", JSON.stringify(reviews));
const reviewerCode = async (env, email) => `r${(await sha256Hex(`${env.SESSION_SECRET}|reviewer|${email}`)).slice(0, 5)}`;
const openSuggestions = (entry) => (entry?.s ?? []).filter((x) => x.status === "open");
/** The page of the site an item belongs to (item ids look like a1/005-please#v:x or episode/a0/001-meeting#x:q1). */
function pageOfItem(id) {
    const base = id.split("#")[0];
    return base.startsWith("episode/") ? `${SITE}/episodes/${base.slice(8)}/` : `${SITE}/course/${base}/`;
}

async function route(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method;
    const key = url.searchParams.get("k");
    const badKey = !key || !KEY_PATTERN.test(key);
    const voiceParam = url.searchParams.get("voice");
    const badVoice = voiceParam !== null && !VOICE_PATTERN.test(voiceParam);
    const style = url.searchParams.get("style") ?? "natural";
    const badStyle = !STYLES.includes(style);

    if (path === "/" && method === "GET") return json({ service: "opentagalog-audio", ok: true, feedback: feedbackOn(env) });

    // ----- public: what recordings exist, who recorded them (voice codes only), and the recordings themselves
    if (path === "/manifest" && method === "GET") {
        return json(await getManifest(env), 200, { "Cache-Control": "public, max-age=30" });
    }
    if (path === "/voices" && method === "GET") {
        return json(await getVoices(env), 200, { "Cache-Control": "public, max-age=30" });
    }
    // ----- public: approved teachers (no email addresses)
    if (path === "/teachers" && method === "GET") {
        const teachers = Object.values(await getTeachers(env)).filter((x) => x.approved && !x.paused).map(publicTeacher);
        return json({ teachers }, 200, { "Cache-Control": "public, max-age=30" });
    }
    if (path === "/audio" && method === "GET") {
        if (badKey || badVoice || badStyle) return json({ error: "Bad key" }, 400);
        const manifest = await getManifest(env);
        const have = Object.entries(manifest[key]?.voices ?? {}).filter(([, x]) => (style === "clear" ? x.c : true)).map(([id]) => id);
        const vid = voiceParam ?? have[0];
        if (voiceParam && (await getRemovals(env))[voiceParam]) return json({ error: "Not found" }, 404); // offline while a removal is pending
        const bytes = vid ? await env.AUDIO.get(audioKey(key, vid, style), "arrayBuffer") : null;
        if (!bytes) return json({ error: "Not found" }, 404);
        // The page asks for ?v=<version>, so a new recording gets a new URL and old ones can be cached for long.
        return new Response(bytes, { headers: { "Content-Type": MIME[sniff(bytes)] ?? "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable" } });
    }

    // ----- public: which items have been reviewed by a native speaker (item id -> hash of the reviewed text)
    if (path === "/reviews" && method === "GET") {
        const reviews = await getReviews(env);
        const ok = {};
        for (const [id, e] of Object.entries(reviews)) if (e.ok && openSuggestions(e).length === 0) ok[id] = e.ok.h;
        return json({ ok }, 200, { "Cache-Control": "public, max-age=60" });
    }

    // ----- public: visitor feedback by email
    if (path === "/feedback" && method === "POST") return handleFeedback(request, env);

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
        return json({ token: await makeSession(env, email), ...(await summaryFor(env, me)) });
    }

    const me = await who(env, request);
    if (!me) return json({ error: "Please sign in" }, 401);
    const isAdmin = me.role === "admin";

    if (path === "/me" && method === "GET") return json(await summaryFor(env, me));

    // ----- native reviewers: mark an item correct, or suggest a change
    if (path === "/review/mine" && method === "GET") {
        if (!me.rights.review) return json({ error: "Not allowed" }, 403);
        const code = await reviewerCode(env, me.email);
        const out = {};
        for (const [id, e] of Object.entries(await getReviews(env))) {
            const mine = (e.s ?? []).filter((x) => x.by === code).map((x) => ({ sid: x.sid, h: x.h, text: x.text, status: x.status, note: x.note ?? null, at: x.at, resolvedAt: x.resolvedAt ?? null }));
            const ok = e.ok?.by === code ? e.ok.h : null;
            if (ok || mine.length) out[id] = { ok, okAt: ok ? e.ok.at : null, s: mine };
        }
        return json(out);
    }
    if (path === "/review" && method === "POST") {
        if (!me.rights.review) return json({ error: "Not allowed" }, 403);
        const body = await request.json().catch(() => ({}));
        const id = String(body.id ?? "");
        const h = String(body.h ?? "");
        if (!REVIEW_ID.test(id) || !REVIEW_HASH.test(h)) return json({ error: "Bad item" }, 400);
        if (body.verdict !== "ok" && body.verdict !== "change") return json({ error: "Bad verdict" }, 400);
        const text = body.verdict === "change" ? String(body.text ?? "").trim().slice(0, MAX_SUGGESTION) : "";
        if (body.verdict === "change" && text.length < 2) return json({ error: "Please write what should change" }, 400);
        const code = await reviewerCode(env, me.email);
        const dayKey = `rv:day:${code}:${new Date().toISOString().slice(0, 10)}`;
        const used = Number(await env.AUDIO.get(dayKey)) || 0;
        if (used >= REVIEWER_DAY_LIMIT) return json({ error: "Too many reviews today. Please continue tomorrow." }, 429);
        const reviews = await getReviews(env);
        const entry = (reviews[id] ??= {});
        if (body.verdict === "ok") {
            entry.ok = { h, by: code, at: Date.now() };
        } else {
            entry.s ??= [];
            if (openSuggestions(entry).length >= MAX_OPEN_PER_ITEM) return json({ error: "This item already has several open suggestions" }, 429);
            entry.s.push({ sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), h, text, by: code, email: me.email, at: Date.now(), status: "open" });
        }
        await putReviews(env, reviews);
        await env.AUDIO.put(dayKey, String(used + 1), { expirationTtl: 172800 });
        return json({ ok: true });
    }

    // ----- a person volunteers as a recorder, or withdraws (optionally taking their recordings with them)
    if (path === "/recorder" && method === "POST") {
        if (me.email === normEmail(env.ADMIN_EMAIL)) return json({ error: "The admin is always a recorder" }, 400);
        if (!me.people[me.email]) {
            if (Object.keys(me.people).length >= MAX_PEOPLE) return json({ error: "The list is full" }, 400);
            me.people[me.email] = { rights: noRights(), addedAt: Date.now(), appliedAt: Date.now(), lastAt: Date.now() };
            await putPeople(env, me.people);
        }
        return json({ ok: true, ...(await summaryFor(env, me)), applied: true });
    }
    if (path === "/recorder" && method === "DELETE") {
        if (me.email === normEmail(env.ADMIN_EMAIL)) return json({ error: "The admin cannot be removed" }, 400);
        const vid = me.people[me.email]?.voice;
        if (vid && (await getRemovals(env))[vid]) return json({ error: "A removal of your recordings is pending. Cancel it first, or wait until it is finished." }, 409);
        // Leaving the list never deletes recordings. Removing them is a separate, deliberate request (POST /removal).
        delete me.people[me.email];
        await putPeople(env, me.people);
        return json({ ok: true, applied: false });
    }

    // ----- optional public details of one's own voice (pitch, gender, mother tongue, island group)
    if (path === "/profile" && (method === "POST" || method === "DELETE")) {
        if (!me.people[me.email] && !isAdmin) return json({ error: "Volunteer as a recorder first" }, 403);
        const vid = await ensureVoice(env, me.people, me.email);
        const voices = await getVoices(env);
        if (method === "DELETE") voices[vid] = {};
        else voices[vid] = cleanProfile(await request.json().catch(() => ({})));
        await putVoices(env, voices);
        return json({ ok: true, voice: vid, profile: voices[vid] });
    }

    // ----- ask to remove one's own recordings: offline now, deleted after 4 weeks unless cancelled
    if (path === "/removal" && method === "POST") {
        if (isAdmin && me.email === normEmail(env.ADMIN_EMAIL)) return json({ error: "The admin removes recordings directly" }, 400);
        const result = await takeOffline(env, me.people, me.email);
        if (result.error) return json({ error: result.error }, result.status);
        return json(result);
    }
    if (path === "/removal" && method === "DELETE") {
        const vid = me.people[me.email]?.voice;
        const restored = vid ? await restoreRemoval(env, vid) : false;
        return restored ? json({ ok: true }) : json({ error: "No removal is pending" }, 404);
    }

    // ----- teachers: apply and edit one's own profile, withdraw
    if (path === "/teacher" && method === "GET") {
        const mine = (await getTeachers(env))[me.email];
        return json({ teacher: mine ? ownTeacher(mine) : null });
    }
    if (path === "/teacher" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const clean = cleanTeacher(body);
        if (clean.name.length < 2) return json({ error: "Please give a name to show (at least 2 letters)" }, 400);
        if (clean.intro.length < 20) return json({ error: "Please write a short introduction (at least 20 characters)" }, 400);
        if (body.adult !== true) return json({ error: "Please confirm that you are 18 or older" }, 400);
        const teachers = await getTeachers(env);
        const existing = teachers[me.email];
        if (!existing && Object.keys(teachers).length >= MAX_TEACHERS) return json({ error: "The list of teachers is full" }, 400);
        teachers[me.email] = existing
            ? { ...existing, ...clean, updatedAt: Date.now() }
            : { ...clean, id: newTeacherId(), approved: false, appliedAt: Date.now(), updatedAt: Date.now() };
        await putTeachers(env, teachers);
        if (!existing) {
            await sendMail(env, { subject: "[Open Tagalog] New teacher application", text: `${me.email} applied to be listed as a teacher (${clean.name}).\n\nTalk to them, confirm they are 18 or older, then approve them on ${RECORDERS_URL} (Teachers).` });
        }
        return json({ ok: true, teacher: ownTeacher(teachers[me.email]) });
    }
    if (path === "/teacher" && method === "DELETE") {
        const teachers = await getTeachers(env);
        delete teachers[me.email];
        await putTeachers(env, teachers);
        return json({ ok: true });
    }

    // ----- a learner writes to a teacher: relayed by email (Reply-To is the learner), never stored
    if (path === "/teachers/contact" && method === "POST") {
        if (!feedbackOn(env)) return json({ error: "Messages are not switched on yet." }, 503);
        const body = await request.json().catch(() => ({}));
        const id = String(body.id ?? "");
        if (!TEACHER_PATTERN.test(id)) return json({ error: "Bad teacher" }, 400);
        const found = Object.entries(await getTeachers(env)).find(([, x]) => x.id === id);
        if (!found || !found[1].approved || found[1].paused) return json({ error: "This teacher is not available" }, 404);
        const [teacherEmail, teacher] = found;
        if (teacherEmail === me.email) return json({ error: "That is you" }, 400);
        if (body.adult !== true || body.understood !== true) return json({ error: "Please tick both boxes first" }, 400);
        const message = cleanText(body.message, 1500, true);
        if (message.length < 10) return json({ error: "Please write a little more." }, 400);
        const day = new Date().toISOString().slice(0, 10);
        const learner = (await sha256Hex(`${env.SESSION_SECRET}|tc|${me.email}`)).slice(0, 20);
        const pair = (await sha256Hex(`${env.SESSION_SECRET}|tc|${me.email}|${id}`)).slice(0, 20);
        if (!(await underLimit(env, `tc:day:${day}`, CONTACT_DAY_LIMIT)) || !(await underLimit(env, `tc:u:${learner}:${day}`, CONTACT_LEARNER_LIMIT)) || !(await underLimit(env, `tc:p:${pair}:${day}`, CONTACT_PAIR_LIMIT))) {
            return json({ error: "Too many messages today. Please try again tomorrow." }, 429);
        }
        const text = [
            `Hello ${teacher.name},`,
            "",
            `A learner who signed in with Google (${me.email}) would like to contact you through Open Tagalog. They confirmed they are 18 or older. Press Reply to answer them directly. Open Tagalog does not arrange lessons or payment and does not keep this message.`,
            "",
            "----",
            message,
            "----",
            "",
            "You do not have to answer. If the message is rude or asks for something inappropriate, report it from the Teachers page or write to the admin.",
        ].join("\n");
        const sent = await sendMail(env, { to: teacherEmail, replyTo: me.email, subject: "[Open Tagalog] A learner would like to contact you", text });
        if (!sent) return json({ error: "The message could not be sent. Please try again later." }, 502);
        return json({ ok: true });
    }
    if (path === "/teachers/report" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const id = String(body.id ?? "");
        const reason = cleanText(body.reason, 1000, true);
        if (!TEACHER_PATTERN.test(id) || reason.length < 5) return json({ error: "Please say what the problem is." }, 400);
        const found = Object.entries(await getTeachers(env)).find(([, x]) => x.id === id);
        if (!found) return json({ error: "Not found" }, 404);
        const day = new Date().toISOString().slice(0, 10);
        const reporter = (await sha256Hex(`${env.SESSION_SECRET}|tr|${me.email}`)).slice(0, 20);
        if (!(await underLimit(env, `tr:u:${reporter}:${day}`, 5))) return json({ error: "Too many reports today." }, 429);
        const sent = await sendMail(env, { subject: `[Open Tagalog] Report about teacher ${found[1].name}`, replyTo: me.email, text: `Reported by ${me.email}\nTeacher: ${found[1].name} (${found[0]}, ${id})\n\n${reason}` });
        if (!sent) return json({ error: "The report could not be sent. Please try again later." }, 502);
        return json({ ok: true });
    }

    if (path === "/consent" && method === "POST") {
        if (me.role === "none") return json({ error: "No rights yet" }, 403);
        me.people[me.email] = { ...(me.people[me.email] ?? { rights: me.rights, addedAt: Date.now() }), consentAt: Date.now() };
        await putPeople(env, me.people);
        return json({ ok: true });
    }

    // Recorders only ever act on their own voice. Only the admin may name another voice.
    const ownVoice = me.people[me.email]?.voice ?? null;
    const targetVoice = async (create) => {
        if (voiceParam && voiceParam !== ownVoice) return isAdmin ? voiceParam : null;
        return ownVoice ?? (create ? await ensureVoice(env, me.people, me.email) : null);
    };

    if (path === "/upload" && method === "POST") {
        const edited = url.searchParams.get("mode") === "edited";
        if (edited ? !me.rights.files : !(me.rights.record || me.rights.files)) return json({ error: "Not allowed" }, 403);
        // The recording terms are for people who record. The admin repairing someone else's file does not need them.
        if (!me.consent && !(isAdmin && edited)) return json({ error: "Please accept the recording terms first" }, 403);
        if (badKey || badVoice || badStyle) return json({ error: "Bad key" }, 400);
        if (style === "clear" && key.startsWith("line/")) return json({ error: "Clear versions are for single words only" }, 400);
        if (voiceParam && voiceParam !== ownVoice && !(isAdmin && edited)) return json({ error: "You can only change your own voice" }, 403);
        const pendingFor = voiceParam ?? ownVoice;
        if (pendingFor && (await getRemovals(env))[pendingFor]) return json({ error: "A removal of these recordings is pending. Cancel it first." }, 409);
        const bytes = await request.arrayBuffer();
        if (bytes.byteLength > MAX_BYTES) return json({ error: "Recording too large" }, 413);
        const format = sniff(bytes);
        if (!format) return json({ error: "Recording must be a FLAC or WAV file" }, 415);
        const vid = await targetVoice(true);
        const manifest = await getManifest(env);
        const v = Date.now();
        const mine = manifest[key]?.voices?.[vid];
        // A clear version only makes sense next to a natural one, and only for single words (the page decides which).
        if (style === "clear" && !mine) return json({ error: "Record the natural version first" }, 409);
        await env.AUDIO.put(audioKey(key, vid, style), bytes);
        // v is the time of the latest recording (it is also the version in the audio address); t0 is the time of the first
        // one and survives re-recording. Recordings made before t0 existed only have v.
        const voiceEntry =
            style === "clear"
                ? { ...mine, c: { v, f: format, ...(mine?.c?.t0 || mine?.c?.v ? { t0: mine.c.t0 ?? mine.c.v } : { t0: v }) } }
                : { v, f: format, t0: mine?.t0 ?? v, ...(mine?.c ? { c: mine.c } : {}) };
        manifest[key] = { ...(manifest[key] ?? {}), voices: { ...(manifest[key]?.voices ?? {}), [vid]: voiceEntry } };
        settle(manifest, key);
        await putManifest(env, manifest);
        return json({ ok: true, v, format, voice: vid, style });
    }

    if (path === "/download" && method === "GET") {
        if (!me.rights.files) return json({ error: "Not allowed" }, 403);
        if (badKey || badVoice || badStyle) return json({ error: "Bad key" }, 400);
        if (voiceParam && voiceParam !== ownVoice && !isAdmin) return json({ error: "You can only download your own voice" }, 403);
        const manifest = await getManifest(env);
        // The admin without a recording of their own gets the first voice.
        const vid = voiceParam ?? (ownVoice && manifest[key]?.voices?.[ownVoice] ? ownVoice : isAdmin ? Object.keys(manifest[key]?.voices ?? {})[0] : null);
        const bytes = vid ? await env.AUDIO.get(audioKey(key, vid, style), "arrayBuffer") : null;
        if (!bytes) return json({ error: "Not found" }, 404);
        const format = sniff(bytes) ?? "bin";
        const name = key.replace(/[^a-z0-9._-]+/gi, "_") + (style === "clear" ? "-clear" : "");
        return new Response(bytes, {
            headers: { "Content-Type": MIME[format] ?? "application/octet-stream", "Content-Disposition": `attachment; filename="${name}.${format}"`, "Cache-Control": "no-store" },
        });
    }

    if (path === "/audio" && method === "DELETE") {
        if (!me.rights.delete) return json({ error: "Not allowed" }, 403);
        if (badKey || badVoice || badStyle) return json({ error: "Bad key" }, 400);
        if (voiceParam && voiceParam !== ownVoice && !isAdmin) return json({ error: "You can only delete your own recordings" }, 403);
        const vid = await targetVoice(false);
        const manifest = await getManifest(env);
        const mine = vid ? manifest[key]?.voices?.[vid] : null;
        if (!mine || (style === "clear" && !mine.c)) return json({ error: "Not found" }, 404);
        if (style === "clear") {
            // Only the clear version goes.
            await env.AUDIO.delete(audioKey(key, vid, "clear"));
            delete mine.c;
        } else {
            // Deleting the natural version takes the clear one with it.
            await env.AUDIO.delete(audioKey(key, vid));
            if (mine.c) await env.AUDIO.delete(audioKey(key, vid, "clear"));
            delete manifest[key].voices[vid];
            settle(manifest, key);
        }
        await putManifest(env, manifest);
        return json({ ok: true });
    }

    // ----- admin only: who is listed, what they may do, and every voice
    if (!isAdmin) return json({ error: "Admin only" }, 403);

    // ----- admin: the suggestions reviewers made, and what became of them
    if (path === "/suggestions" && method === "GET") {
        const out = [];
        for (const [id, e] of Object.entries(await getReviews(env))) {
            for (const x of e.s ?? []) out.push({ id, page: pageOfItem(id), sid: x.sid, h: x.h, text: x.text, by: x.by, email: x.email, at: x.at, status: x.status, note: x.note ?? null, resolvedAt: x.resolvedAt ?? null });
        }
        out.sort((a, b) => b.at - a.at);
        return json({ suggestions: out });
    }
    if (path === "/review/approvals" && method === "GET") {
        // Items a reviewer marked correct (the latest mark per item), with the reviewer's email taken from the people list.
        const emailOf = {};
        for (const email of Object.keys(me.people)) emailOf[await reviewerCode(env, email)] = email;
        emailOf[await reviewerCode(env, normEmail(env.ADMIN_EMAIL))] = normEmail(env.ADMIN_EMAIL);
        const out = [];
        for (const [id, e] of Object.entries(await getReviews(env))) {
            if (e.ok) out.push({ id, page: pageOfItem(id), h: e.ok.h, by: e.ok.by, email: emailOf[e.ok.by] ?? null, at: e.ok.at });
        }
        out.sort((a, b) => b.at - a.at);
        return json({ approvals: out });
    }
    if (path === "/suggestions/resolve" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const id = String(body.id ?? "");
        const status = body.status;
        if (!REVIEW_ID.test(id) || (status !== "applied" && status !== "dismissed" && status !== "open")) return json({ error: "Bad request" }, 400);
        const note = String(body.note ?? "").trim().slice(0, 500);
        const reviews = await getReviews(env);
        const x = (reviews[id]?.s ?? []).find((y) => y.sid === body.sid);
        if (!x) return json({ error: "Not found" }, 404);
        x.status = status;
        x.note = note || null;
        x.resolvedAt = status === "open" ? null : Date.now();
        await putReviews(env, reviews);
        // Tell the reviewer what became of their own suggestion (never anything about anyone else).
        let mailed = false;
        if (status !== "open" && x.email) {
            mailed = await sendMail(env, {
                to: x.email,
                subject: status === "applied" ? "Your Open Tagalog suggestion was used" : "About your Open Tagalog suggestion",
                text: [
                    "Thank you for reviewing Open Tagalog.",
                    "",
                    `Your suggestion for ${pageOfItem(id)} (item ${id}):`,
                    `"${x.text}"`,
                    "",
                    status === "applied" ? "was used. The change is part of the course now or will be in the next update." : "was not used this time.",
                    note ? `Note from the admin: ${note}` : "",
                    "",
                    "This message was sent because you made the suggestion while signed in as a native reviewer. You can answer it by replying to the admin through the feedback link on the site.",
                ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n"),
            });
        }
        return json({ ok: true, mailed });
    }

    // ----- admin: teacher applications and approval
    if (path === "/teachers/all" && method === "GET") {
        const list = Object.entries(await getTeachers(env)).map(([email, x]) => ({ email, ...ownTeacher(x), adultCheckedAt: x.adultCheckedAt ?? null }));
        list.sort((a, b) => Number(a.approved) - Number(b.approved) || b.appliedAt - a.appliedAt);
        return json({ teachers: list });
    }
    if (path === "/teachers/approve" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const email = normEmail(body.email);
        const teachers = await getTeachers(env);
        if (!teachers[email]) return json({ error: "No such application" }, 404);
        if (body.approved === true) {
            // The page tells learners that every teacher is 18 or older, so approval needs the admin's explicit confirmation.
            if (body.adult !== true) return json({ error: "Confirm that you checked this person is 18 or older" }, 400);
            teachers[email] = { ...teachers[email], approved: true, approvedAt: Date.now(), adultCheckedAt: Date.now() };
        } else {
            teachers[email] = { ...teachers[email], approved: false };
            delete teachers[email].adultCheckedAt;
        }
        await putTeachers(env, teachers);
        let mailed = false;
        if (body.approved === true) mailed = await sendMail(env, { to: email, subject: "[Open Tagalog] You are listed as a teacher", text: `Hello ${teachers[email].name},\n\nYour teacher profile is approved and now shown on the Teachers page of Open Tagalog. Learners write to you through the site; the message arrives in this mailbox and you answer them directly. You agree the lessons, the price and the video tool with each learner yourselves: Open Tagalog does not arrange lessons or payment.\n\nYou can pause or change your profile in the Account menu, or on the Teachers page.` });
        return json({ ok: true, mailed });
    }
    if (path === "/teachers" && method === "DELETE") {
        const email = normEmail(url.searchParams.get("email"));
        const teachers = await getTeachers(env);
        delete teachers[email];
        await putTeachers(env, teachers);
        return json({ ok: true });
    }

    if (path === "/people" && method === "GET") {
        const manifest = await getManifest(env);
        const voices = await getVoices(env);
        const removals = await getRemovals(env);
        const adminEmail = normEmail(env.ADMIN_EMAIL);
        const owners = Object.fromEntries(Object.entries(me.people).filter(([, p]) => p.voice).map(([email, p]) => [p.voice, email]));
        return json({
            recordings: Object.keys(manifest).length,
            people: Object.entries(me.people)
                .filter(([email]) => email !== adminEmail)
                .map(([email, p]) => ({ email, ...p, rights: rightsOf(env, me.people, email), count: countFor(manifest, p.voice), clearCount: clearCountFor(manifest, p.voice), profile: p.voice ? (voices[p.voice] ?? {}) : {}, removal: p.voice && removals[p.voice] ? removalInfo(removals[p.voice]) : null })),
            // Every voice, including ones whose owner has withdrawn (owner is then null).
            voices: Object.keys(voices).map((vid) => ({ voice: vid, profile: voices[vid], count: countFor(manifest, vid), clearCount: clearCountFor(manifest, vid), owner: owners[vid] === adminEmail ? "admin" : (owners[vid] ?? null), removal: removals[vid] ? removalInfo(removals[vid]) : null })),
        });
    }
    if (path === "/voices" && method === "DELETE") {
        if (badVoice || !voiceParam) return json({ error: "Bad voice" }, 400);
        // A voice with a pending removal is finished now (delete now); any other voice is purged straight away.
        const deleted = (await getRemovals(env))[voiceParam] ? await finalizeRemoval(env, me.people, voiceParam) : await purgeVoice(env, voiceParam);
        return json({ ok: true, deleted });
    }
    if (path === "/removal/restore" && method === "POST") {
        if (badVoice || !voiceParam) return json({ error: "Bad voice" }, 400);
        return (await restoreRemoval(env, voiceParam)) ? json({ ok: true }) : json({ error: "No removal is pending" }, 404);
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
