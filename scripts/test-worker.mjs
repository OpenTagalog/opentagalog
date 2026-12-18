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
const mails = [];
let mailFails = false;
globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.smtp2go.com/")) {
        mails.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
        return mailFails ? new Response("no", { status: 500 }) : Response.json({ data: { succeeded: 1, failed: 0 } });
    }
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

// ----- voices: everyone records only into their own voice
const ana = await signIn("ana@example.com");
await setRights(admin, "ana@example.com", { record: true, files: true, delete: true });
await call("/consent", { method: "POST", token: ana.token });
await call("/upload?k=dict-aso", { method: "POST", token: ana.token, body: flac(3000) });
await call("/upload?k=dict-bahay", { method: "POST", token: ana.token, body: flac(3100) });
const anaMe = await (await call("/me", { token: ana.token })).json();
const spkMe = async () => await (await call("/me", { token: speaker.token })).json();
ok(/^v[a-z0-9]+$/.test(anaMe.voice) && anaMe.count === 2, "a recorder gets a voice code of their own, and a count of their recordings");
await call("/upload?k=dict-aso", { method: "POST", token: speaker.token, body: flac(4200) });
const spk = await spkMe();
ok(spk.voice && spk.voice !== anaMe.voice, "a second recorder gets a different voice");
r = await call(`/audio?k=dict-aso&voice=${anaMe.voice}`);
ok((await r.arrayBuffer()).byteLength === 3000, "recording the same word again does NOT overwrite the other person's recording");
r = await call(`/audio?k=dict-aso&voice=${spk.voice}`);
ok((await r.arrayBuffer()).byteLength === 4200, "each voice keeps its own recording of the word");
ok((await (await call("/audio?k=dict-aso")).arrayBuffer()).byteLength === 3000, "without a voice, the first voice plays");
let man = await (await call("/manifest")).json();
ok(Object.keys(man["dict-aso"].voices).length === 2 && man["dict-aso"].f === "flac" && man["dict-aso"].v > 0, "the manifest lists both voices and keeps the top-level fields older pages read");
ok((await (await call("/me", { token: ana.token })).json()).count === 2, "someone else recording the same word does not change a person's count");
r = await call(`/upload?k=dict-aso&voice=${anaMe.voice}`, { method: "POST", token: speaker.token, body: flac(4300) });
ok(r.status === 403, "naming another person's voice on upload is refused");
r = await call(`/upload?k=dict-aso&voice=${anaMe.voice}&mode=edited`, { method: "POST", token: speaker.token, body: flac(4300) });
ok(r.status === 403, "naming another person's voice on an edited upload is refused too");
r = await call(`/download?k=dict-aso&voice=${anaMe.voice}`, { token: speaker.token });
ok(r.status === 403, "downloading another person's recording is refused");
r = await call(`/audio?k=dict-aso&voice=${anaMe.voice}`, { method: "DELETE", token: speaker.token });
ok(r.status === 403, "deleting another person's recording is refused");
r = await call(`/audio?k=dict-aso&voice=${anaMe.voice}`);
ok((await r.arrayBuffer()).byteLength === 3000, "after all those attempts Ana's recording is untouched");
r = await call("/upload?k=dict-aso&mode=edited", { method: "POST", token: speaker.token, body: flac(4400) });
ok((await (await call(`/audio?k=dict-aso&voice=${spk.voice}`)).arrayBuffer()).byteLength === 4400 && (await (await call(`/audio?k=dict-aso&voice=${anaMe.voice}`)).arrayBuffer()).byteLength === 3000, "an edited upload only ever changes the uploader's own voice");
r = await call(`/download?k=dict-aso&voice=${anaMe.voice}`, { token: admin.token });
ok(r.status === 200 && (await r.arrayBuffer()).byteLength === 3000, "the admin can download any voice");
r = await call(`/upload?k=dict-aso&voice=${anaMe.voice}`, { method: "POST", token: admin.token, body: flac(3200) });
ok(r.status === 403, "even the admin does not overwrite someone's voice by recording; only by an edited upload");
r = await call(`/upload?k=dict-aso&voice=${anaMe.voice}&mode=edited`, { method: "POST", token: admin.token, body: flac(3300) });
ok(r.status === 200 && (await (await call(`/audio?k=dict-aso&voice=${anaMe.voice}`)).arrayBuffer()).byteLength === 3300, "the admin can replace any voice with an edited file");

// ----- optional voice details
r = await call("/profile", { method: "POST", token: ana.token, body: JSON.stringify({ pitch: "higher", gender: "female", tongue: "batangas", region: "luzon" }) });
ok(r.status === 200 && (await r.json()).profile.tongue === "batangas", "a recorder can add optional voice details");
r = await call("/profile", { method: "POST", token: ana.token, body: JSON.stringify({ pitch: "squeaky", gender: "other", tongue: "<script>", region: "mars" }) });
ok(Object.keys((await r.json()).profile).length === 0, "values outside the allowed lists are dropped");
await call("/profile", { method: "POST", token: ana.token, body: JSON.stringify({ pitch: "higher", tongue: "waray" }) });
let voices = await (await call("/voices")).json();
ok(voices[anaMe.voice].pitch === "higher" && voices[anaMe.voice].tongue === "waray" && !JSON.stringify(voices).includes("@"), "voice details are public and never contain an email");
r = await call("/profile", { method: "DELETE", token: ana.token });
voices = await (await call("/voices")).json();
ok(r.status === 200 && Object.keys(voices[anaMe.voice]).length === 0, "a recorder can clear their voice details");
const outsider = await signIn("outsider@example.com");
r = await call("/profile", { method: "POST", token: outsider.token, body: "{}" });
ok(r.status === 403, "someone who did not volunteer cannot set voice details");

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

// ----- clear versions (slow, careful) of single words
r = await call("/upload?k=dict-bahay&style=clear", { method: "POST", token: ana.token, body: flac(5100) });
ok(r.status === 200 && (await r.json()).style === "clear", "a recorder adds a clear version next to their natural one");
man = await (await call("/manifest")).json();
ok(man["dict-bahay"].voices[anaMe.voice].c.v > 0 && man["dict-bahay"].voices[anaMe.voice].v > 0, "the manifest lists both versions for the voice");
r = await call(`/audio?k=dict-bahay&voice=${anaMe.voice}&style=clear`);
ok(r.status === 200 && (await r.arrayBuffer()).byteLength === 5100, "everyone can play the clear version");
ok((await (await call(`/audio?k=dict-bahay&voice=${anaMe.voice}`)).arrayBuffer()).byteLength === 3100, "the natural version is still the default");
ok((await call(`/audio?k=dict-bahay&style=clear`)).status === 200 && (await call(`/audio?k=dict-aso&voice=${anaMe.voice}&style=clear`)).status === 404, "without a voice the first clear version plays; a word without one is 404");
r = await call("/upload?k=dict-nonatural&style=clear", { method: "POST", token: ana.token, body: flac() });
ok(r.status === 409, "a clear version needs the natural version first");
r = await call("/upload?k=line/some-dialogue%230&style=clear", { method: "POST", token: ana.token, body: flac() });
ok(r.status === 400, "dialogue lines have no clear versions");
r = await call("/upload?k=dict-bahay&style=loud", { method: "POST", token: ana.token, body: flac() });
ok(r.status === 400, "unknown versions are refused");
r = await call(`/upload?k=dict-bahay&voice=${anaMe.voice}&style=clear`, { method: "POST", token: speaker.token, body: flac() });
ok(r.status === 403, "nobody can add a clear version to someone else's voice");
r = await call("/download?k=dict-bahay&style=clear", { token: ana.token });
ok(r.status === 200 && r.headers.get("Content-Disposition") === 'attachment; filename="dict-bahay-clear.flac"', "the clear version downloads under its own name");
ok((await (await call("/me", { token: ana.token })).json()).clearCount === 1, "the count of clear versions is kept");
r = await call("/audio?k=dict-bahay&style=clear", { method: "DELETE", token: ana.token });
man = await (await call("/manifest")).json();
ok(r.status === 200 && !man["dict-bahay"].voices[anaMe.voice].c && man["dict-bahay"].voices[anaMe.voice].v > 0, "deleting the clear version keeps the natural one");
await call("/upload?k=dict-cascade", { method: "POST", token: ana.token, body: flac() });
await call("/upload?k=dict-cascade&style=clear", { method: "POST", token: ana.token, body: flac() });
await call("/audio?k=dict-cascade", { method: "DELETE", token: ana.token });
ok((await call(`/audio?k=dict-cascade&voice=${anaMe.voice}&style=clear`)).status === 404 && !(await (await call("/manifest")).json())["dict-cascade"], "deleting the natural version takes the clear one with it");
await call("/upload?k=dict-bahay&style=clear", { method: "POST", token: ana.token, body: flac(5200) });

// ----- admin sees every voice and can remove one person's recordings entirely
list = await (await call("/people", { token: admin.token })).json();
const orphan = list.voices.find((v) => v.voice === spk.voice);
ok(orphan && orphan.owner === null && orphan.count === 2, "a voice whose owner was removed from the list is still listed, with no owner");
const anaRow = list.voices.find((v) => v.voice === anaMe.voice);
ok(anaRow.owner === "ana@example.com" && anaRow.count === 2, "the admin sees who owns a voice and how many recordings it has");
r = await call(`/voices?voice=${anaMe.voice}`, { method: "DELETE", token: ana.token });
ok(r.status === 403, "only the admin can purge a voice");
r = await call(`/voices?voice=${anaMe.voice}`, { method: "DELETE", token: admin.token });
const purged = await r.json();
man = await (await call("/manifest")).json();
ok(purged.deleted === 2 && !man["dict-bahay"] && Object.keys(man["dict-aso"].voices).length === 1, "purging a voice removes all its recordings and nothing else");
ok((await call(`/audio?k=dict-bahay&voice=${anaMe.voice}`)).status === 404 && (await call(`/audio?k=dict-bahay&voice=${anaMe.voice}&style=clear`)).status === 404, "the purged recordings, clear versions included, are really gone");
r = await call(`/audio?k=dict-aso&voice=${spk.voice}`, { method: "DELETE", token: admin.token });
ok(r.status === 200 && !(await (await call("/manifest")).json())["dict-aso"], "the admin can delete any single recording");

// leaving the list never deletes recordings, even if someone asks for it that way
const leaver = await signIn("leaver@example.com");
await call("/recorder", { method: "POST", token: leaver.token });
await setRights(admin, "leaver@example.com", { record: true, files: false, delete: false });
await call("/consent", { method: "POST", token: leaver.token });
await call("/upload?k=dict-leaver1", { method: "POST", token: leaver.token, body: flac() });
await call("/upload?k=dict-leaver2", { method: "POST", token: leaver.token, body: flac() });
r = await call("/recorder?purge=1", { method: "DELETE", token: leaver.token });
man = await (await call("/manifest")).json();
ok(r.status === 200 && man["dict-leaver1"] && man["dict-leaver2"], "leaving the list keeps the recordings, and there is no shortcut to delete them");
const stayer = await signIn("stayer@example.com");
await call("/recorder", { method: "POST", token: stayer.token });
await setRights(admin, "stayer@example.com", { record: true, files: false, delete: false });
await call("/consent", { method: "POST", token: stayer.token });
await call("/upload?k=dict-stayer", { method: "POST", token: stayer.token, body: flac() });
await call("/recorder", { method: "DELETE", token: stayer.token });
man = await (await call("/manifest")).json();
list = await (await call("/people", { token: admin.token })).json();
ok(man["dict-stayer"] && list.voices.some((v) => v.count === 1 && v.owner === null), "leaving the list keeps the recordings, which then have no owner");

// ----- removal requests: offline now, kept for 4 weeks, then deleted for good
const callE = (e, path, { method = "GET", token, body } = {}) =>
    worker.fetch(new Request(`https://audio.test${path}`, { method, headers: { Origin: "https://opentagalog.github.io", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body }), e);
const envM = { ...env, SMTP2GO_API_KEY: "secret-key", FEEDBACK_TO: "owner@example.com", FEEDBACK_FROM: "feedback@example.org" };
const recorder = async (email) => {
    const t = await signIn(email);
    await callE(envM, "/recorder", { method: "POST", token: t.token });
    await setRights(admin, email, { record: true, files: true, delete: true });
    await callE(envM, "/consent", { method: "POST", token: t.token });
    return t;
};
const rita = await recorder("rita@example.com");
const tom = await recorder("tom@example.com");
for (const k of ["dict-r1", "dict-r2", "dict-r3"]) await callE(envM, `/upload?k=${k}`, { method: "POST", token: rita.token, body: flac(2000) });
await callE(envM, "/upload?k=dict-r1&style=clear", { method: "POST", token: rita.token, body: flac(2100) });
await callE(envM, "/upload?k=dict-r2", { method: "POST", token: tom.token, body: flac(2200) });
const ritaV = (await (await callE(envM, "/me", { token: rita.token })).json()).voice;
const mailsBefore = mails.length;
r = await callE(envM, "/removal", { method: "POST", token: rita.token });
const rem = await r.json();
man = await (await call("/manifest")).json();
ok(r.status === 200 && rem.count === 3 && rem.only === 2 && rem.clear === 1, "a removal request counts the recordings, and the words that would have no recording at all");
ok(!man["dict-r1"] && !man["dict-r3"] && Object.keys(man["dict-r2"].voices).length === 1, "the recordings are offline at once, other voices stay");
ok((await call(`/audio?k=dict-r1&voice=${ritaV}`)).status === 404 && (await call(`/audio?k=dict-r1&voice=${ritaV}&style=clear`)).status === 404, "and nobody can fetch them any more, even by naming the voice");
ok(Math.abs(rem.deleteAt - rem.requestedAt - 28 * 864e5) < 1000, "they will be deleted after 28 days");
const askMail = mails.slice(mailsBefore).find((m) => m.body.subject.includes(ritaV));
ok(askMail && askMail.body.text_body.includes("rita@example.com") && askMail.body.text_body.includes("Words that now have no recording at all: 2") && askMail.body.to[0] === "owner@example.com" && askMail.body.subject.includes("Removal requested"), "the admin is emailed with the person, the voice code and the numbers");
ok((await (await callE(envM, "/me", { token: rita.token })).json()).removal.count === 3 && (await (await callE(envM, "/me", { token: rita.token })).json()).count === 0, "the person sees the pending removal");
const mailsAfterAsk = mails.length;
r = await callE(envM, "/removal", { method: "POST", token: rita.token });
ok(r.status === 200 && mails.length === mailsAfterAsk, "asking twice does not send a second email");
r = await callE(envM, "/upload?k=dict-r9", { method: "POST", token: rita.token, body: flac() });
ok(r.status === 409, "no new recordings while a removal is pending");
r = await callE(envM, "/recorder", { method: "DELETE", token: rita.token });
ok(r.status === 409, "and the person cannot leave the list while it is pending");
list = await (await callE(envM, "/people", { token: admin.token })).json();
ok(list.people.find((p) => p.email === "rita@example.com").removal.only === 2 && list.voices.find((v) => v.voice === ritaV).removal.count === 3, "the admin sees the pending removal on the list and among the voices");
r = await callE(envM, "/removal", { method: "DELETE", token: rita.token });
man = await (await call("/manifest")).json();
ok(r.status === 200 && man["dict-r1"].voices[ritaV].c && (await call(`/audio?k=dict-r1&voice=${ritaV}&style=clear`)).status === 200, "cancelling brings everything back online, clear versions too");
ok((await callE(envM, "/removal", { method: "DELETE", token: rita.token })).status === 404, "cancelling when nothing is pending says so");
r = await callE(envM, "/upload?k=dict-r9", { method: "POST", token: rita.token, body: flac() });
ok(r.status === 200, "and she can record again");

// the admin restores, then the clock runs
await callE(envM, "/removal", { method: "POST", token: rita.token });
r = await callE(envM, `/removal/restore?voice=${ritaV}`, { method: "POST", token: admin.token });
ok(r.status === 200 && (await call(`/audio?k=dict-r1&voice=${ritaV}`)).status === 200, "the admin can restore a voice");
r = await callE(envM, `/removal/restore?voice=${ritaV}`, { method: "POST", token: rita.token });
ok(r.status === 403, "only the admin can use the restore button");
await callE(envM, "/removal", { method: "POST", token: rita.token });
const clock = Date.now;
await worker.scheduled({}, envM);
ok(store.has(`a:dict-r1|${ritaV}`), "the daily job deletes nothing before the time is up");
const mailsBeforeReminder = mails.length;
Date.now = () => clock() + 26 * 864e5;
await worker.scheduled({}, envM);
await worker.scheduled({}, envM);
const reminders = mails.slice(mailsBeforeReminder).filter((m) => m.body.subject.includes("Removal in 3 days"));
ok(reminders.length >= 1 && reminders.every((m) => m.body.subject.includes(ritaV) || m.body.subject.length > 0) && reminders.filter((m) => m.body.subject.includes(ritaV)).length === 1, "three days before the end the admin gets one reminder, not two");
ok(store.has(`a:dict-r1|${ritaV}`), "still nothing deleted at the reminder");
Date.now = () => clock() + 29 * 864e5;
await worker.scheduled({}, envM);
Date.now = clock;
ok(![...store.keys()].some((k) => k.endsWith(`|${ritaV}`) || k.endsWith(`|${ritaV}|clear`)), "after 4 weeks the recordings, clear versions included, are really deleted");
ok(!(await (await call("/voices")).json())[ritaV] && (await (await callE(envM, "/me", { token: rita.token })).json()).voice === null && (await (await callE(envM, "/me", { token: rita.token })).json()).removal === null, "the voice code is retired and unlinked from the person");
ok(mails.at(-1).body.subject.includes("Removal finished"), "the admin is told when it is done");

// the admin can end a pending removal at once, and the person without recordings or the admin cannot ask
await callE(envM, "/removal", { method: "POST", token: tom.token });
const tomV = (await (await callE(envM, "/me", { token: tom.token })).json()).voice;
r = await callE(envM, `/voices?voice=${tomV}`, { method: "DELETE", token: admin.token });
ok(r.status === 200 && (await r.json()).deleted === 1, "'delete now' by the admin ends a pending removal immediately");
ok((await callE(envM, "/removal", { method: "POST", token: (await recorder("empty@example.com")).token })).status === 400, "someone with no recordings cannot ask for a removal");
ok((await callE(envM, "/removal", { method: "POST", token: admin.token })).status === 400, "the admin does not ask, they delete directly");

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

// ----- feedback by email
const feedback = (body, e = env, ip = "203.0.113.7") =>
    worker.fetch(new Request("https://audio.test/feedback", { method: "POST", headers: { Origin: "https://opentagalog.github.io", "CF-Connecting-IP": ip }, body: JSON.stringify(body) }), e);
r = await feedback({ message: "There is a mistake on this page" });
ok(r.status === 503, "feedback says it is not switched on until the email settings exist");
const envMail = { ...env, SMTP2GO_API_KEY: "secret-key", FEEDBACK_TO: "owner@example.com", FEEDBACK_FROM: "feedback@example.org" };
const mailsAtStart = mails.length;
r = await feedback({ message: "The word baka has the wrong stress here", category: "mistake", page: "/opentagalog/course/a0/000f/", title: "Stress", replyTo: "Visitor@Example.com" }, envMail);
const sent = mails.at(-1);
ok(r.status === 200 && mails.length === mailsAtStart + 1, "feedback is sent as an email");
ok(sent.url === "https://api.smtp2go.com/v3/email/send" && sent.headers["X-Smtp2go-Api-Key"] === "secret-key" && sent.body.to[0] === "owner@example.com" && sent.body.sender === "feedback@example.org", "it goes through smtp2go to the owner, from the configured sender");
ok(sent.body.text_body.includes("baka") && sent.body.text_body.includes("/opentagalog/course/a0/000f/") && sent.body.subject.includes("mistake") && sent.body.custom_headers[0].value === "visitor@example.com", "the email has the message, the page and the reply address");
ok(!(await r.clone().text()).includes("owner@example.com") && !(await r.clone().text()).includes("secret-key"), "the answer to the visitor never reveals the owner's address or the key");
r = await feedback({ message: "spam spam spam", website: "http://spam.example" }, envMail);
ok(r.status === 200 && mails.length === mailsAtStart + 1, "a filled hidden field is silently ignored");
r = await feedback({ message: "hi" }, envMail);
ok(r.status === 400, "too short is refused");
r = await feedback({ message: "x".repeat(2001) }, envMail);
ok(r.status === 413, "too long is refused");
r = await feedback({ message: "A fine message", replyTo: "not an email" }, envMail);
ok(r.status === 400, "a bad reply address is refused");
await feedback({ message: "Subject test\nBcc: evil@example.com", category: "mistake", page: "/x\nBcc: evil@example.com", title: "t" }, envMail, "198.51.100.1");
ok(!/[\r\n]/.test(mails.at(-1).body.subject), "line breaks cannot be smuggled into the subject");
for (let i = 0; i < 6; i++) r = await feedback({ message: `Message number ${i} here` }, envMail, "198.51.100.9");
ok(r.status === 429, "one visitor can send only a few messages a day");
mailFails = true;
r = await feedback({ message: "This will fail to send" }, envMail, "198.51.100.77");
mailFails = false;
ok(r.status === 502, "a failed send is reported honestly");
r = await call("/");
ok((await r.json()).feedback === false, "the service reports whether feedback is switched on");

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

// ----- native review of the course texts
{
    const callM = (path, { method = "GET", token, body } = {}) =>
        worker.fetch(new Request(`https://audio.test${path}`, { method, headers: { Origin: "https://opentagalog.github.io", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body }), envM);
    store.delete("people"); // earlier tests filled the list; this block starts with an empty one
    const adm = await signIn("admin@example.com");
    const rev = await signIn("rev@example.com");
    const rev2 = await signIn("rev2@example.com");
    const nobody = await signIn("nobody@example.com");
    const item = "a1/005-please-and-thank-you#v:pakiabot-po";
    const h = "0123456789";
    let rr = await callM("/reviews");
    ok(rr.status === 200 && JSON.stringify((await rr.json()).ok) === "{}", "no item is reviewed at first, and the list is public");
    rr = await callM("/review", { method: "POST", token: nobody.token, body: JSON.stringify({ id: item, h, verdict: "ok" }) });
    ok(rr.status === 403, "someone without the review right cannot review");
    await setRights(adm, "rev@example.com", { record: false, files: false, delete: false, review: true, admin: false });
    await setRights(adm, "rev2@example.com", { review: true });
    ok((await (await callM("/me", { token: (await signIn("rev@example.com")).token })).json()).rights.review === true, "the review right shows in the reviewer's rights");
    rr = await callM("/review", { method: "POST", token: rev.token, body: JSON.stringify({ id: "bad id!", h, verdict: "ok" }) });
    ok(rr.status === 400, "a bad item id is refused");
    rr = await callM("/review", { method: "POST", token: rev.token, body: JSON.stringify({ id: item, h: "zz", verdict: "ok" }) });
    ok(rr.status === 400, "a bad hash is refused");
    rr = await callM("/review", { method: "POST", token: rev.token, body: JSON.stringify({ id: item, h, verdict: "change", text: " " }) });
    ok(rr.status === 400, "a suggestion without text is refused");
    rr = await callM("/review", { method: "POST", token: rev.token, body: JSON.stringify({ id: item, h, verdict: "ok" }) });
    ok(rr.status === 200, "a reviewer marks an item correct");
    ok((await (await callM("/reviews")).json()).ok[item] === h, "a correct mark makes the item show as reviewed, with the reviewed text's hash");
    rr = await callM("/review", { method: "POST", token: rev2.token, body: JSON.stringify({ id: item, h, verdict: "change", text: "Better: Pakiabot po ng asin" }) });
    ok(rr.status === 200, "another reviewer suggests a change");
    ok((await (await callM("/reviews")).json()).ok[item] === undefined, "an open suggestion takes the item out of the reviewed list");
    const mine = await (await callM("/review/mine", { token: rev2.token })).json();
    ok(mine[item].s.length === 1 && mine[item].s[0].status === "open" && mine[item].ok === null, "a reviewer sees their own suggestion and its status");
    const mine1 = await (await callM("/review/mine", { token: rev.token })).json();
    ok(mine1[item].ok === h && mine1[item].s.length === 0, "a reviewer does not see someone else's suggestion");
    rr = await callM("/suggestions", { token: rev.token });
    ok(rr.status === 403, "only the admin can list suggestions");
    const list = (await (await callM("/suggestions", { token: adm.token })).json()).suggestions;
    ok(list.length === 1 && list[0].email === "rev2@example.com" && list[0].by.startsWith("r") && list[0].page.endsWith("/course/a1/005-please-and-thank-you/"), "the admin sees the suggestion with the reviewer's email, a code and the page");
    ok(!JSON.stringify(await (await callM("/reviews")).json()).includes("example.com"), "no email is ever in the public list");
    const before = mails.length;
    rr = await callM("/suggestions/resolve", { method: "POST", token: adm.token, body: JSON.stringify({ id: item, sid: list[0].sid, status: "applied", note: "Thanks, changed." }) });
    const done = await rr.json();
    const sent = mails[mails.length - 1];
    ok(done.ok && done.mailed === true && mails.length === before + 1 && sent.body.to.length === 1 && sent.body.to[0] === "rev2@example.com", "resolving a suggestion emails only the reviewer who made it");
    ok(sent.body.text_body.includes("Better: Pakiabot po ng asin") && sent.body.text_body.includes("Thanks, changed.") && sent.body.text_body.includes("/course/a1/005-please-and-thank-you/"), "the email names the page, the suggestion and the admin's note");
    ok((await (await callM("/reviews")).json()).ok[item] === h, "once no suggestion is open, the correct mark counts again");
    rr = await callM("/suggestions/resolve", { method: "POST", token: adm.token, body: JSON.stringify({ id: item, sid: "nope", status: "applied" }) });
    ok(rr.status === 404, "an unknown suggestion is not found");
    rr = await callM("/suggestions/resolve", { method: "POST", token: rev.token, body: JSON.stringify({ id: item, sid: list[0].sid, status: "dismissed" }) });
    ok(rr.status === 403, "a reviewer cannot resolve suggestions");
    // times (issue 68)
    ok(typeof mine1[item].okAt === "number" && typeof mine[item].s[0].at === "number", "a reviewer sees the time of their own mark and suggestion");
    const mineAfter = await (await callM("/review/mine", { token: rev2.token })).json();
    ok(typeof mineAfter[item].s[0].resolvedAt === "number", "a reviewer sees when their suggestion was answered");
    rr = await callM("/review/approvals", { token: rev.token });
    ok(rr.status === 403, "only the admin can list who marked what correct");
    const approvals = (await (await callM("/review/approvals", { token: adm.token })).json()).approvals;
    ok(approvals.length === 1 && approvals[0].id === item && approvals[0].email === "rev@example.com" && typeof approvals[0].at === "number", "the admin sees each approval with the reviewer's email and the time");
    // recordings: the first time survives re-recording
    const spk = await signIn("timer@example.com");
    await setRights(adm, "timer@example.com", { record: true, files: true, delete: true, review: false, admin: false });
    await callM("/consent", { method: "POST", token: spk.token });
    const t = (k) => callM(`/upload?k=${k}`, { method: "POST", token: spk.token, body: flac() });
    const realNow2 = Date.now;
    Date.now = () => 1_800_000_000_000;
    await t("dict-timing");
    Date.now = () => 1_800_000_999_000;
    await t("dict-timing");
    Date.now = realNow2;
    const man = await (await callM("/manifest")).json();
    const entryT = Object.values(man["dict-timing"].voices)[0];
    ok(entryT.v === 1_800_000_999_000 && entryT.t0 === 1_800_000_000_000, "re-recording keeps the time of the first recording and updates the latest");
}

// ----- teachers: apply, admin approves (18+ confirmed), learners write by email, nothing is stored or leaked
{
    const callT = (path, o = {}) => worker.fetch(new Request(`https://audio.test${path}`, { method: o.method ?? "GET", headers: { Origin: "https://opentagalog.github.io", ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }), envM);
    const admT = await (await worker.fetch(new Request("https://audio.test/session", { method: "POST", headers: { Origin: "https://opentagalog.github.io" }, body: JSON.stringify({ idToken: "good:admin@example.com" }) }), envM)).json();
    const tch = await signIn("teacher1@example.com");
    const lrn = await signIn("learner1@example.com");
    const profile = { name: "Ana", intro: "I grew up in Batangas and love teaching.", lessons: "Video calls, 60 minutes, evenings in Manila time.", tongue: "batangas", region: "luzon", adult: true };

    let x = await callT("/teachers/all", { token: tch.token });
    ok(x.status === 403, "only the admin can list teacher applications");
    x = await callT("/teacher", { method: "POST", token: tch.token, body: { ...profile, adult: false } });
    ok(x.status === 400, "an application needs the 18+ confirmation");
    x = await callT("/teacher", { method: "POST", token: tch.token, body: { ...profile, intro: "short" } });
    ok(x.status === 400, "an application needs a real introduction");
    const mailsT = mails.length;
    x = await callT("/teacher", { method: "POST", token: tch.token, body: profile });
    const own = await x.json();
    ok(x.status === 200 && own.teacher.approved === false && /^t[a-z0-9]+$/.test(own.teacher.id), "applying creates a pending profile with a random code");
    ok(mails.length === mailsT + 1 && mails.at(-1).body.to[0] === "owner@example.com", "the admin is emailed about a new application");
    ok(JSON.stringify(await (await callT("/teachers")).json()) === '{"teachers":[]}', "a pending teacher is not listed");

    x = await callT("/teachers/approve", { method: "POST", token: admT.token, body: { email: "teacher1@example.com", approved: true } });
    ok(x.status === 400, "approval without confirming 18+ is refused");
    x = await callT("/teachers/approve", { method: "POST", token: admT.token, body: { email: "teacher1@example.com", approved: true, adult: true } });
    ok(x.status === 200 && mails.at(-1).body.to[0] === "teacher1@example.com", "the admin approves after confirming 18+, and the teacher is told");
    const all = (await (await callT("/teachers/all", { token: admT.token })).json()).teachers;
    ok(all[0].approved && typeof all[0].adultCheckedAt === "number" && all[0].email === "teacher1@example.com", "the admin sees the approval date and the email");

    const pub = await (await callT("/teachers")).json();
    ok(pub.teachers.length === 1 && pub.teachers[0].name === "Ana" && pub.teachers[0].id === own.teacher.id, "an approved teacher is listed");
    ok(!JSON.stringify(pub).includes("teacher1@example.com") && !JSON.stringify(pub).includes("adultCheckedAt"), "the public list has no email address");

    // contact
    x = await callT("/teachers/contact", { method: "POST", body: { id: own.teacher.id, message: "Hello, I would like lessons", adult: true, understood: true } });
    ok(x.status === 401, "contacting a teacher needs a sign-in");
    x = await callT("/teachers/contact", { method: "POST", token: lrn.token, body: { id: own.teacher.id, message: "Hello, I would like lessons", adult: true } });
    ok(x.status === 400, "both boxes must be ticked before writing");
    x = await callT("/teachers/contact", { method: "POST", token: tch.token, body: { id: own.teacher.id, message: "Hello myself, test test", adult: true, understood: true } });
    ok(x.status === 400, "a teacher cannot write to themselves");
    const mailsC = mails.length;
    x = await callT("/teachers/contact", { method: "POST", token: lrn.token, body: { id: own.teacher.id, message: "Hello, I would like lessons on Tuesday evenings.", adult: true, understood: true } });
    const m = mails.at(-1);
    ok(x.status === 200 && mails.length === mailsC + 1, "a learner's message is sent");
    ok(m.body.to[0] === "teacher1@example.com" && m.body.custom_headers.some((h) => h.header === "Reply-To" && h.value === "learner1@example.com"), "it goes to the teacher with the learner as Reply-To");
    ok(m.body.text_body.includes("Tuesday evenings") && !m.body.subject.includes("Tuesday"), "the message is in the body, not the subject");
    ok(![...store.keys()].some((k) => k.startsWith("tc:") && store.get(k).includes("Tuesday")) && !JSON.stringify([...store.values()].filter((v) => typeof v === "string")).includes("Tuesday evenings"), "the message is not stored");
    x = await callT("/teachers/contact", { method: "POST", token: lrn.token, body: { id: own.teacher.id, message: "A second message to the same teacher", adult: true, understood: true } });
    ok(x.status === 200, "a second message the same day is allowed");
    x = await callT("/teachers/contact", { method: "POST", token: lrn.token, body: { id: own.teacher.id, message: "A third message to the same teacher", adult: true, understood: true } });
    ok(x.status === 429, "a third message to the same teacher the same day is refused");

    // report
    x = await callT("/teachers/report", { method: "POST", token: lrn.token, body: { id: own.teacher.id, reason: "Asked me for money outside the site" } });
    ok(x.status === 200 && mails.at(-1).body.to[0] === "owner@example.com" && mails.at(-1).body.text_body.includes("teacher1@example.com"), "a report goes to the admin with the teacher's email");

    // pause, edit, withdraw
    x = await callT("/teacher", { method: "POST", token: tch.token, body: { ...profile, paused: true } });
    ok((await (await callT("/teachers")).json()).teachers.length === 0, "a paused teacher is not listed");
    x = await callT("/teachers/contact", { method: "POST", token: signIn ? (await signIn("learner2@example.com")).token : "", body: { id: own.teacher.id, message: "Can I write to a paused teacher?", adult: true, understood: true } });
    ok(x.status === 404, "a paused teacher cannot be contacted");
    x = await callT("/teacher", { method: "POST", token: tch.token, body: { ...profile, name: "Ana B." } });
    ok((await (await callT("/teachers")).json()).teachers[0]?.name === "Ana B.", "editing keeps the approval and un-pauses when sent without paused");
    x = await callT("/teachers/approve", { method: "POST", token: admT.token, body: { email: "teacher1@example.com", approved: false } });
    ok((await (await callT("/teachers")).json()).teachers.length === 0, "the admin can take a teacher off the list");
    x = await callT("/teachers?email=teacher1@example.com", { method: "DELETE", token: admT.token });
    ok(((await (await callT("/teacher", { token: tch.token })).json()).teacher) === null, "the admin can delete an application");
    x = await callT("/teacher", { method: "POST", token: tch.token, body: profile });
    x = await callT("/teacher", { method: "DELETE", token: tch.token });
    ok(((await (await callT("/teacher", { token: tch.token })).json()).teacher) === null, "a teacher can withdraw");
}

process.exit(fails ? 1 : 0);
