// Content checks that go beyond the Astro schema (which already runs on every build).
// Usage: node scripts/validate-content.mjs   (or `npm run validate` in website/opentagalog)
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "website/opentagalog/package.json"));
const YAML = require("yaml");

const courseDirs = ["content/course", "content/episodes"].map((d) => join(root, d));
const errors = [];
const stats = { lessons: 0, items: 0, draft: 0 };

function walk(dir) {
    return readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? walk(p) : [p];
    });
}

function checkAudio(file, where, audio) {
    if (!audio) return;
    if (audio.source === "native" && !audio.file) errors.push(`${file}: ${where} has native audio without a file`);
    if (audio.file && !existsSync(join(root, "website/opentagalog/public", audio.file))) {
        errors.push(`${file}: ${where} audio file not found: ${audio.file}`);
    }
}

const seenOrder = new Set();

for (const path of courseDirs.flatMap((d) => (existsSync(d) ? walk(d) : [])).filter((p) => p.endsWith(".mdx"))) {
    const file = relative(root, path);
    const match = readFileSync(path, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) { errors.push(`${file}: missing frontmatter`); continue; }
    const data = YAML.parse(match[1]);
    stats.lessons++;

    const order = data.transcript ? `episode/${data.level}/${data.number}` : `${data.level}/${data.unit}/${data.order}`;
    if (seenOrder.has(order)) errors.push(`${file}: duplicate position ${order}`);
    seenOrder.add(order);
    checkAudio(file, "episode audio", data.audio);

    const ids = new Set();
    for (const group of ["vocabulary", "keyPhrases", "dialogues", "exercises"]) {
        for (const item of data[group] ?? []) {
            const key = `${group}:${item.id}`;
            if (ids.has(key)) errors.push(`${file}: duplicate ${group} id "${item.id}"`);
            ids.add(key);
            stats.items++;
            if ((item.review ?? "draft") === "draft") stats.draft++;
            checkAudio(file, `${group} "${item.id}"`, item.audio);
        }
    }
    for (const v of [...(data.vocabulary ?? []), ...(data.keyPhrases ?? [])]) {
        if (/[- ]/.test(v.pronunciation ?? "") && !/[A-Z]/.test(v.pronunciation)) {
            errors.push(`${file}: vocabulary "${v.id}" pronunciation has no capitalised stressed syllable`);
        }
    }
    for (const ex of data.exercises ?? []) {
        if (ex.type === "fill-blank" && !ex.prompt.includes("___")) {
            errors.push(`${file}: exercise "${ex.id}" fill-blank prompt has no ___ blank`);
        }
    }
}

// Dictionary: unique ids, no empty fields, no duplicate headword/meaning pairs.
const dictFile = join(root, "content/dictionary/entries.yaml");
let dictEntries = 0;
let dictChecks = 0;
if (existsSync(dictFile)) {
    const list = YAML.parse(readFileSync(dictFile, "utf8")) ?? [];
    const ids = new Set();
    const pairs = new Set();
    for (const e of list) {
        dictEntries++;
        if (ids.has(e.id)) errors.push(`dictionary: duplicate id "${e.id}"`);
        ids.add(e.id);
        for (const f of ["tagalog", "english", "kind"]) {
            if (!e[f] || String(e[f]).trim() === "") errors.push(`dictionary "${e.id}": missing ${f}`);
        }
        if (!Array.isArray(e.topics) || e.topics.length === 0) errors.push(`dictionary "${e.id}": needs at least one topic`);
        const pair = `${String(e.tagalog).toLowerCase()}|${String(e.english).toLowerCase()}`;
        if (pairs.has(pair)) errors.push(`dictionary "${e.id}": duplicate headword and meaning`);
        pairs.add(pair);
        if (e.check) dictChecks++;
    }
}
if (dictEntries) console.log(`${dictEntries} dictionary entries, ${dictChecks} with a doubt to resolve`);

console.log(`${stats.lessons} lessons, ${stats.items} items, ${stats.draft} still draft (need native review)`);
if (errors.length) {
    console.error(errors.map((e) => `ERROR ${e}`).join("\n"));
    process.exit(1);
}
console.log("Content OK");
