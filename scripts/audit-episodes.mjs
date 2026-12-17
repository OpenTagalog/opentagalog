// Read-only audit: which course unit teaches the words of each episode?
// A word counts as taught by a lesson when it appears in the lesson's vocabulary, its dialogue lines or in bold in its text.
// Usage: node scripts/audit-episodes.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const YAML = createRequire(join(root, "website/opentagalog/package.json"))("yaml");

const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const parse = (file) => {
    const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
    return { data: YAML.parse(m[1]), body: m[2] };
};
const tokens = (s) => (s.toLowerCase().match(/[a-zñáéíóúàèìòùâêîôû'-]+/g) ?? []).filter((t) => t.replace(/[^a-zñ]/g, "").length > 0).map((t) => t.replace(/^[-']+|[-']+$/g, ""));

// level order: A0 < A1 < A2 ...; within a level by unit
const rank = (level, unit) => `${level} Unit ${unit}`;
const rankValue = (level, unit) => Number(level.slice(1)) * 100 + unit;

const lessons = walk(join(root, "content/course")).filter((f) => f.endsWith(".mdx")).map(parse);
const taughtAt = new Map(); // token -> {value, label, lesson}
const teach = (word, lesson) => {
    const v = rankValue(lesson.data.level, lesson.data.unit);
    const label = rank(lesson.data.level, lesson.data.unit);
    for (const t of tokens(word)) {
        const known = taughtAt.get(t);
        if (!known || v < known.value) taughtAt.set(t, { value: v, label, lesson: lesson.data.title });
    }
};
for (const l of lessons) {
    // Unit 0 (sounds) uses example words only to show sounds; they are not taught vocabulary.
    if (l.data.unit === 0) continue;
    for (const v of l.data.vocabulary ?? []) teach(v.tagalog, l);
    for (const d of l.data.dialogues ?? []) for (const line of d.lines ?? []) teach(line.tagalog, l);
    for (const m of l.body.matchAll(/\*\*([^*]+)\*\*/g)) teach(m[1], l);
}

const episodes = walk(join(root, "content/episodes")).filter((f) => f.endsWith(".mdx")).map(parse);
for (const ep of episodes.sort((a, b) => a.data.number - b.data.number)) {
    const words = new Map();
    for (const line of ep.data.transcript ?? []) for (const t of tokens(line.tagalog)) words.set(t, (words.get(t) ?? 0) + 1);
    let needs = { value: -1, label: "none" };
    const untaught = [];
    const byUnit = {};
    for (const [t] of words) {
        const k = taughtAt.get(t);
        if (!k) untaught.push(t);
        else {
            byUnit[k.label] = (byUnit[k.label] ?? 0) + 1;
            if (k.value > needs.value) needs = k;
        }
    }
    console.log(`\nEpisode ${ep.data.number}: ${ep.data.title}  (${words.size} different words)`);
    console.log(`  needs: ${needs.label}${needs.lesson ? ` (latest word from "${needs.lesson}")` : ""}`);
    console.log(`  words by unit: ${Object.entries(byUnit).sort().map(([u, n]) => `${u}: ${n}`).join(", ")}`);
    console.log(`  not taught by any lesson (${untaught.length}): ${untaught.join(", ") || "-"}`);
}
