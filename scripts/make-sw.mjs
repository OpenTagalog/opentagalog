// Run after `astro build`: writes dist/sw.js from sw-template.js with the list of files to keep offline.
// The version is a hash of those files, so a new release replaces the old offline copy.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "website", "opentagalog");
const dist = join(root, "dist");
const { default: config } = await import(pathToFileURL(join(root, "astro.config.mjs")).href);
const base = (config.base ?? "").replace(/\/$/, "");

const configText = readFileSync(join(root, "src", "lib", "config.ts"), "utf8");
const api = /AUDIO_API[^\n]*\?\?\s*"([^"]*)"/.exec(configText)?.[1] ?? "";
const apiOrigin = api ? new URL(api).origin : "";

function walk(dir) {
    return readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        return statSync(full).isDirectory() ? walk(full) : [full];
    });
}

const files = walk(dist)
    .map((f) => relative(dist, f).split(sep).join("/"))
    .filter((f) => f !== "sw.js" && f !== "404.html" && !/\.(map|txt)$/.test(f))
    .sort();

const urls = files.map((f) => (f === "index.html" ? `${base}/` : f.endsWith("/index.html") ? `${base}/${f.slice(0, -"index.html".length)}` : `${base}/${f}`));

const hash = createHash("sha1");
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));

const template = readFileSync(join(root, "sw-template.js"), "utf8");
const out = template
    .replace("__VERSION__", hash.digest("hex").slice(0, 12))
    .replace("__BASE__", base)
    .replace("__API_ORIGIN__", apiOrigin)
    .replace("__PRECACHE__", JSON.stringify(urls, null, 2));
writeFileSync(join(dist, "sw.js"), out);
console.log(`sw.js: ${urls.length} files kept offline, audio service ${apiOrigin || "(none)"}`);
