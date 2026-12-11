// Tests for the audio Worker with an in-memory KV and a stubbed Google token check. Run: npm test (in website/opentagalog)
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const worker = (await import(pathToFileURL(join(root, "worker/src/index.js")).href)).default;

// In-memory stand-in for a KV namespace.
const store = new Map();
const KV = {
    async get(key, type) {
        const v = store.get(key);
        if (v === undefined) return null;
        return type === "json" ? JSON.parse(v) : type === "arrayBuffer" ? v.slice(0) : v;
    },
    async put(key, value) {
        store.set(key, typeof value === "string" ? value : value.slice(0));
    },
    async delete(key) {
        store.delete(key);
    },
};
const env = { AUDIO: KV, GOOGLE_CLIENT_ID: "client-123", ADMIN_EMAIL: "Admin@Example.com", SESSION_SECRET: "test-secret" };

// Google's token check is stubbed: the token text decides the answer.
globalThis.fetch = async (url) => {
    const token = new URL(url).searchParams.get("id_token");
    const soon = String(Math.floor(Date.now() / 1000) + 3600);
    if (token.startsWith("good:")) return Response.json({ aud: "client-123", iss: "https://accounts.google.com", email: token.slice(5), email_verified: "true", exp: soon });
    if (token.startsWith("wrongaud:")) return Response.json({ aud: "someone-else", iss: "accounts.google.com", email: token.slice(9), email_verified: "true", exp: soon });
    return new Response("bad", { status: 400 });
};

let fails = 0;
const ok = (c, m) => {
    if (!c) {
        fails++;
        console.log("FAIL", m);
    } else console.log("ok  ", m);
};
const call = (path, { method = "GET", token, body, headers = {} } = {}) =>
    worker.fetch(
        new Request(`https://audio.test${path}`, {
            method,
            headers: { Origin: "https://opentagalog.github.io", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
            body,
        }),
        env,
    );
const signIn = async (email) => await (await call("/session", { method: "POST", body: JSON.stringify({ idToken: `good:${email}` }) })).json();
const setRights = (admin, email, rights) => call("/people", { method: "POST", token: admin.token, body: JSON.stringify({ email, rights }) });

function wav(seconds = 0.2) {
    const n = Math.floor(22050 * seconds);
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 22050, true); v.setUint32(28, 44100, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
    return buf;
}
// Only the first bytes matter to the service ("fLaC"), the rest stands in for the audio.
const flac = (size = 5000) => {
    const b = new Uint8Array(size);
    b.set([0x66, 0x4c, 0x61, 0x43]);
    return b;
};

// ----- public endpoints
let r = await call("/manifest");
ok(r.status === 200 && JSON.stringify(await r.json()) === "{}", "manifest starts empty and is public");
ok(r.headers.get("Access-Control-Allow-Origin") === "https://opentagalog.github.io", "CORS allows the site origin");
r = await worker.fetch(new Request("https://audio.test/manifest", { headers: { Origin: "https://evil.example" } }), env);
ok(!r.headers.get("Access-Control-Allow-Origin"), "CORS does not allow other origins");

// ----- sign in
r = await call("/session", { method: "POST", body: JSON.stringify({ idToken: "nonsense" }) });
ok(r.status === 401, "bad Google token is refused");
r = await call("/session", { method: "POST", body: JSON.stringify({ idToken: "wrongaud:a@x.com" }) });
ok(r.status === 401, "token for another client id is refused");
const admin = await signIn("admin@example.com");
ok(admin.role === "admin" && admin.rights.record && admin.rights.files && admin.rights.delete, "admin (any letter case) has every right");

// ----- signing in alone lists nobody; volunteering as a recorder does
const newcomer = await signIn("Newcomer@Example.com");
ok(newcomer.role === "none" && !newcomer.rights.record && !newcomer.rights.files && !newcomer.rights.delete, "a person signing in gets no rights");
ok(newcomer.applied === false && newcomer.count === 0, "signing in alone does not make anyone a recorder");
r = await call("/people", { token: newcomer.token });
ok(r.status === 403, "non-admin cannot see the people list");
r = await call("/people", { token: admin.token });
let list = await r.json();
ok(!list.people.some((p) => p.email === "newcomer@example.com"), "a person who only signed in is NOT on the admin's list");
r = await call("/recorder", { method: "POST", token: newcomer.token });
ok(r.status === 200 && (await r.json()).applied === true, "a person volunteers as a recorder");
r = await call("/recorder", { method: "POST", token: newcomer.token });
ok(r.status === 200, "volunteering twice is harmless");
list = await (await call("/people", { token: admin.token })).json();
const row = list.people.find((p) => p.email === "newcomer@example.com");
ok(row && !row.rights.record && row.lastAt > 0 && row.appliedAt > 0, "admin now sees the volunteer, waiting for rights");
ok((await (await call("/me", { token: newcomer.token })).json()).applied === true, "the volunteer sees that they are listed");
r = await call("/recorder", { method: "POST", token: admin.token });
ok(r.status === 400, "the admin does not volunteer");
r = await call("/recorder", { method: "POST" });
ok(r.status === 401, "volunteering needs a sign-in");
const drop = await signIn("dropout@example.com");
await call("/recorder", { method: "POST", token: drop.token });
await setRights(admin, "dropout@example.com", { record: true, files: false, delete: false });
r = await call("/recorder", { method: "DELETE", token: drop.token });
list = await (await call("/people", { token: admin.token })).json();
const back = await signIn("dropout@example.com");
ok(r.status === 200 && !list.people.some((p) => p.email === "dropout@example.com") && back.applied === false && !back.rights.record, "withdrawing removes the person and their rights at once");
ok(!list.people.some((p) => p.email === "admin@example.com"), "admin is not listed as a person to manage");
r = await call("/upload?k=dict-baka", { method: "POST", token: newcomer.token, body: flac() });
ok(r.status === 403, "newcomer cannot upload");

// ----- rights
r = await call("/people", { method: "POST", token: admin.token, body: JSON.stringify({ email: "not-an-email" }) });
ok(r.status === 400, "invalid email is refused");
r = await call("/people", { method: "POST", token: admin.token, body: JSON.stringify({ email: "admin@example.com", rights: { record: false } }) });
ok(r.status === 400, "admin rights cannot be edited");
r = await call("/people", { method: "POST", token: admin.token, body: JSON.stringify({ email: "friend@example.com" }) });
ok((await r.json()).rights.record === true, "adding by email gives the usual speaker rights (record and files)");

r = await setRights(admin, "newcomer@example.com", { record: true, files: false, delete: false });
ok(r.status === 200, "admin ticks only 'record' for the newcomer");
let speaker = await signIn("newcomer@example.com");
ok(speaker.role === "native" && speaker.rights.record && !speaker.rights.files && speaker.consent === false, "newcomer now has record only, and has not agreed to the terms");
r = await call("/upload?k=dict-baka", { method: "POST", token: speaker.token, body: flac() });
ok(r.status === 403, "must accept the terms before the first upload");
r = await call("/consent", { method: "POST", token: speaker.token });
ok(r.status === 200, "speaker accepts the terms");

// ----- uploads and formats
r = await call("/upload?k=dict-baka", { method: "POST", token: speaker.token, body: new TextEncoder().encode("not audio") });
ok(r.status === 415, "a file that is neither FLAC nor WAV is refused");
r = await call("/upload?k=bad key!", { method: "POST", token: speaker.token, body: flac() });
ok(r.status === 400, "bad key is refused");
r = await call("/upload?k=dict-baka", { method: "POST", token: speaker.token, body: new ArrayBuffer(9 * 1024 * 1024) });
ok(r.status === 413, "oversize upload is refused");
r = await call("/upload?k=dict-baka", { method: "POST", token: speaker.token, body: flac(6000) });
const first = await r.json();
ok(r.status === 200 && first.format === "flac" && first.v > 0, "speaker uploads a FLAC recording");
ok((await (await call("/manifest")).json())["dict-baka"]?.f === "flac", "manifest lists the recording and its format");
r = await call("/audio?k=dict-baka");
ok(r.status === 200 && r.headers.get("Content-Type") === "audio/flac" && (await r.arrayBuffer()).byteLength === 6000, "everyone can play it without signing in, served as FLAC");
r = await call("/upload?k=dict-wavtest", { method: "POST", token: speaker.token, body: wav() });
ok(r.status === 200 && (await call("/audio?k=dict-wavtest")).headers.get("Content-Type") === "audio/wav", "WAV is still accepted and served as WAV");
r = await call("/audio?k=missing");
ok(r.status === 404, "unknown recording is 404");

// ----- files rights: download and edited upload
r = await call("/download?k=dict-baka", { token: speaker.token });
ok(r.status === 403, "'record' alone does not allow downloading");
r = await call("/upload?k=dict-baka&mode=edited", { method: "POST", token: speaker.token, body: flac(4000) });
ok(r.status === 403, "'record' alone does not allow uploading an edited file");
r = await call("/download?k=dict-baka", { token: newcomer.token });
ok(r.status === 403, "an old session with no matching rights is refused too");
await setRights(admin, "newcomer@example.com", { record: true, files: true, delete: false });
r = await call("/download?k=dict-baka", { token: speaker.token });
ok(r.status === 200 && r.headers.get("Content-Disposition") === 'attachment; filename="dict-baka.flac"' && (await r.arrayBuffer()).byteLength === 6000, "with 'files' the recording downloads as a FLAC file (rights apply at once)");
r = await call("/download?k=nothing-here", { token: speaker.token });
ok(r.status === 404, "downloading a missing recording is 404");
await new Promise((res) => setTimeout(res, 5));
r = await call("/upload?k=dict-baka&mode=edited", { method: "POST", token: speaker.token, body: flac(4000) });
const second = await r.json();
ok(r.status === 200 && second.v > first.v, "with 'files' an edited file replaces the recording and gets a newer version");
ok((await (await call("/audio?k=dict-baka")).arrayBuffer()).byteLength === 4000, "the edited file is what everyone now hears");

// ----- authors and counts
const ana = await signIn("ana@example.com");
await setRights(admin, "ana@example.com", { record: true, files: true, delete: false });
await call("/consent", { method: "POST", token: ana.token });
await call("/upload?k=dict-aso", { method: "POST", token: ana.token, body: flac() });
await call("/upload?k=dict-bahay", { method: "POST", token: ana.token, body: flac() });
let anaMe = await (await call("/me", { token: ana.token })).json();
ok(anaMe.count === 2, "a person's count is the recordings they made");
await call("/upload?k=dict-aso&mode=edited", { method: "POST", token: speaker.token, body: flac(4100) });
anaMe = await (await call("/me", { token: ana.token })).json();
ok(anaMe.count === 2, "an edited file keeps the original author");
await call("/upload?k=dict-aso", { method: "POST", token: speaker.token, body: flac(4200) });
anaMe = await (await call("/me", { token: ana.token })).json();
ok(anaMe.count === 1, "a re-record by someone else makes them the author");
r = await call("/manifest");
ok(!JSON.stringify(await r.json()).includes("@"), "the public manifest never contains an email address");
r = await call("/audio?k=dict-aso");
ok(!JSON.stringify([...r.headers]).includes("@"), "audio responses carry no email address");

// ----- delete right
r = await call("/audio?k=dict-baka", { method: "DELETE", token: speaker.token });
ok(r.status === 403, "'delete' is a separate right");
await setRights(admin, "newcomer@example.com", { record: true, files: true, delete: true });
r = await call("/audio?k=dict-baka", { method: "DELETE", token: speaker.token });
ok(r.status === 200 && (await (await call("/manifest")).json())["dict-baka"] === undefined, "with 'delete' a recording can be removed");

// ----- dashboard data
r = await call("/people", { token: admin.token });
list = await r.json();
const me2 = list.people.find((p) => p.email === "newcomer@example.com");
ok(me2.count === 2 && me2.consentAt > 0 && me2.rights.delete, "the count is the recordings a person made that still exist (a deleted one is not counted)");
ok(list.recordings === 3, "admin sees the total number of recordings");

// ----- removing and unticking
await setRights(admin, "newcomer@example.com", { record: false, files: false, delete: false });
r = await call("/upload?k=x", { method: "POST", token: speaker.token, body: flac() });
ok(r.status === 403, "unticking every right stops uploads at once");
r = await call("/people?email=newcomer@example.com", { method: "DELETE", token: admin.token });
list = await (await call("/people", { token: admin.token })).json();
ok(!list.people.some((p) => p.email === "newcomer@example.com"), "admin removes a person from the list");

// ----- old data (before rights existed) keeps working
store.set("people", JSON.stringify({ ...JSON.parse(store.get("people")), "legacy@example.com": { role: "native", consentAt: 1 } }));
const legacy = await signIn("legacy@example.com");
ok(legacy.rights.record && legacy.rights.files && !legacy.rights.delete, "entries from before rights existed still work");

// ----- appointing a second admin
await setRights(admin, "second@example.com", { record: false, files: false, delete: false, admin: true });
const second_ = await signIn("second@example.com");
ok(second_.role === "admin" && second_.rights.admin && second_.rights.record && second_.rights.files && second_.rights.delete, "a person given the admin right is an admin with every right");
r = await call("/people", { token: second_.token });
list = await r.json();
ok(r.status === 200 && !list.people.some((p) => p.email === "admin@example.com"), "the second admin sees the list, without the server admin in it");
r = await setRights(second_, "helper@example.com", { record: true, files: false, delete: false });
ok(r.status === 200, "the second admin can give others rights");
r = await setRights(second_, "admin@example.com", { record: false });
ok(r.status === 400, "nobody can edit the server admin");
await setRights(admin, "second@example.com", { record: true, files: false, delete: false, admin: false });
r = await call("/people", { token: second_.token });
ok(r.status === 403, "taking the admin right away ends list access at once");
r = await call("/people", { token: newcomer.token });
ok(r.status === 403, "a speaker without the admin right still cannot see the list");

// ----- limits
for (let i = 0; i < 230; i++) {
    const t = await signIn(`stranger${i}@example.com`);
    await call("/recorder", { method: "POST", token: t.token });
}
list = await (await call("/people", { token: admin.token })).json();
ok(list.people.length <= 200, "the list cannot be filled beyond 200 people by volunteering");

// ----- tokens
r = await call("/me", { token: "garbage.token" });
ok(r.status === 401, "forged session token is refused");
const [payload] = admin.token.split(".");
r = await call("/me", { token: `${payload}.AAAA` });
ok(r.status === 401, "tampered signature is refused");
const realNow = Date.now;
Date.now = () => realNow() + 31 * 864e5;
r = await call("/me", { token: admin.token });
Date.now = realNow;
ok(r.status === 401, "expired session is refused");

process.exit(fails ? 1 : 0);
