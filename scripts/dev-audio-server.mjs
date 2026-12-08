// Local stand-in for the audio service, for trying the recorder UI without Cloudflare or Google.
// It runs the real Worker code with an in-memory store. Google's token check is replaced:
// a sign-in token "good:someone@example.com" is accepted as that person.
// Usage: node scripts/dev-audio-server.mjs [port]   (never deploy this file)
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const worker = (await import(pathToFileURL(join(root, "worker/src/index.js")).href)).default;
const port = Number(process.argv[2] ?? 8787);

const store = new Map();
const KV = {
    async get(k, type) {
        const v = store.get(k);
        if (v === undefined) return null;
        return type === "json" ? JSON.parse(v) : type === "arrayBuffer" ? v.slice(0) : v;
    },
    async put(k, v) {
        store.set(k, typeof v === "string" ? v : v.slice(0));
    },
    async delete(k) {
        store.delete(k);
    },
};
const env = {
    AUDIO: KV,
    GOOGLE_CLIENT_ID: "dev-client",
    ADMIN_EMAIL: "admin@example.com",
    SESSION_SECRET: "dev-secret",
    ALLOWED_ORIGINS: "http://localhost:4321,http://localhost:4399",
};
globalThis.fetch = async (url) => {
    const t = new URL(url).searchParams.get("id_token") ?? "";
    return t.startsWith("good:")
        ? Response.json({ aud: "dev-client", iss: "accounts.google.com", email: t.slice(5), email_verified: "true", exp: String(Math.floor(Date.now() / 1000) + 3600) })
        : new Response("bad", { status: 400 });
};

createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log(`Dev audio server on http://localhost:${port} (admin: admin@example.com)`));
