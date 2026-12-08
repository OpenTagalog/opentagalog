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
    if (token.startsWith("good:")) {
        return Response.json({ aud: "client-123", iss: "https://accounts.google.com", email: token.slice(5), email_verified: "true", exp: String(Math.floor(Date.now() / 1000) + 3600) });
    }
    if (token.startsWith("wrongaud:")) {
        return Response.json({ aud: "someone-else", iss: "accounts.google.com", email: token.slice(9), email_verified: "true", exp: String(Math.floor(Date.now() / 1000) + 3600) });
    }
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
const signIn = async (email) => (await (await call("/session", { method: "POST", body: JSON.stringify({ idToken: `good:${email}` }) })).json());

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

// public endpoints
let r = await call("/manifest");
ok(r.status === 200 && JSON.stringify(await r.json()) === "{}", "manifest starts empty and is public");
ok(r.headers.get("Access-Control-Allow-Origin") === "https://opentagalog.github.io", "CORS allows the site origin");
r = await worker.fetch(new Request("https://audio.test/manifest", { headers: { Origin: "https://evil.example" } }), env);
ok(!r.headers.get("Access-Control-Allow-Origin"), "CORS does not allow other origins");

// sign in
r = await call("/session", { method: "POST", body: JSON.stringify({ idToken: "nonsense" }) });
ok(r.status === 401, "bad Google token is refused");
r = await call("/session", { method: "POST", body: JSON.stringify({ idToken: "wrongaud:a@x.com" }) });
ok(r.status === 401, "token for another client id is refused");
const stranger = await signIn("stranger@example.com");
ok(stranger.role === "none", "unknown person gets role none");
const admin = await signIn("admin@example.com");
ok(admin.role === "admin", "admin email (any letter case) gets role admin");

// roles
r = await call("/people", { token: stranger.token });
ok(r.status === 403, "non-admin cannot list speakers");
r = await call("/people", { method: "POST", token: admin.token, body: JSON.stringify({ email: "Native@Example.com" }) });
ok(r.status === 200, "admin adds a native speaker");
r = await call("/people", { method: "POST", token: admin.token, body: JSON.stringify({ email: "not-an-email" }) });
ok(r.status === 400, "invalid email is refused");
const native = await signIn("native@example.com");
ok(native.role === "native" && native.consent === false, "added speaker signs in as native, no consent yet");

// upload rules
r = await call("/upload?k=dict-baka", { method: "POST", token: stranger.token, body: wav() });
ok(r.status === 403, "stranger cannot upload");
r = await call("/upload?k=dict-baka", { method: "POST", token: native.token, body: wav() });
ok(r.status === 403, "speaker must accept the terms before uploading");
r = await call("/consent", { method: "POST", token: native.token });
ok(r.status === 200, "speaker accepts the terms");
r = await call("/upload?k=dict-baka", { method: "POST", token: native.token, body: new TextEncoder().encode("not audio") });
ok(r.status === 415, "non-WAV upload is refused");
r = await call("/upload?k=bad key!", { method: "POST", token: native.token, body: wav() });
ok(r.status === 400, "bad key is refused");
r = await call("/upload?k=dict-baka", { method: "POST", token: native.token, body: new ArrayBuffer(4 * 1024 * 1024) });
ok(r.status === 413, "oversize upload is refused");
r = await call("/upload?k=dict-baka", { method: "POST", token: native.token, body: wav() });
const first = await r.json();
ok(r.status === 200 && first.v > 0, "speaker uploads a recording");
r = await call("/manifest");
const m1 = await r.json();
ok(m1["dict-baka"]?.v === first.v, "manifest lists the recording");
r = await call("/audio?k=dict-baka");
ok(r.status === 200 && r.headers.get("Content-Type") === "audio/wav" && (await r.arrayBuffer()).byteLength === 44 + 4410 * 2, "everyone can play it without signing in");
r = await call("/audio?k=missing");
ok(r.status === 404, "unknown recording is 404");

// re-record replaces and bumps the version
await new Promise((res) => setTimeout(res, 5));
r = await call("/upload?k=dict-baka", { method: "POST", token: native.token, body: wav(0.4) });
const second = await r.json();
ok(second.v > first.v, "re-recording gets a newer version");
r = await call("/audio?k=dict-baka");
ok((await r.arrayBuffer()).byteLength === 44 + 8820 * 2, "re-recording replaces the audio");

// admin tools
r = await call("/people", { token: admin.token });
const list = (await r.json()).people;
ok(list.some((p) => p.email === "native@example.com" && p.count === 2), "admin sees speakers and their recording counts");
r = await call("/audio?k=dict-baka", { method: "DELETE", token: native.token });
ok(r.status === 403, "speaker cannot delete recordings");
r = await call("/audio?k=dict-baka", { method: "DELETE", token: admin.token });
ok(r.status === 200 && (await (await call("/manifest")).json())["dict-baka"] === undefined, "admin deletes a recording");
r = await call("/people?email=native@example.com", { method: "DELETE", token: admin.token });
r = await call("/upload?k=x", { method: "POST", token: native.token, body: wav() });
ok(r.status === 403, "removed speaker loses upload rights immediately");

// tokens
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
