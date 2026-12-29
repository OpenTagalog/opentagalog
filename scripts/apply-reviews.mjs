// Writes the native reviews into the content files: every item whose stored review matches its exact current text gets
// `review: reviewed`, so the content files stay the long-term source of truth and do not depend on the audio service.
// Usage: node scripts/apply-reviews.mjs [--write] [--api <url>]     (default: dry run, public list from the live service)
// Review the diff, run `npm run validate` and commit.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const YAML = createRequire(join(root, "website/opentagalog/package.json"))("yaml");
const H = await import(pathToFileURL(join(root, "website/opentagalog/src/lib/review-hash.mjs")).href);

const args = process.argv.slice(2);
const write = args.includes("--write");
const api = args.includes("--api") ? args[args.indexOf("--api") + 1] : "https://opentagalog-audio.opentagalog-audio.workers.dev";
const reviewed = (await (await fetch(`${api}/reviews`)).json()).ok ?? {};

const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
let changedFiles = 0;
let changedItems = 0;

for (const [dir, kind] of [["content/course", "lesson"], ["content/episodes", "episode"]]) {
    for (const file of walk(join(root, dir)).filter((f) => f.endsWith(".mdx"))) {
        const raw = readFileSync(file, "utf8");
        const eol = raw.includes("\r\n") ? "\r\n" : "\n";
        const text = raw.replace(/\r\n/g, "\n");
        const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
        const data = YAML.parse(m[1]);
        let front = m[1];
        const body = m[2];
        const rel = relative(join(root, dir), file).replace(/\\/g, "/").replace(/\.mdx$/, "");
        const prefix = kind === "lesson" ? rel : `episode/${rel}`;
        let n = 0;

        // flow-style items (`- { id: x, ... }`): add `review: reviewed` before the closing brace
        const flow = (list, hash) => {
            for (const v of list ?? []) {
                if (v.review === "reviewed" || reviewed[`${prefix}#v:${v.id}`] !== hash(v)) continue;
                const re = new RegExp(`^(\\s*- \\{ id: ${v.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")},.*?)( \\})\\s*$`, "m");
                if (re.test(front)) {
                    front = front.replace(re, "$1, review: reviewed$2");
                    n++;
                }
            }
        };
        flow(data.vocabulary, H.hashVocabulary);
        flow(data.keyPhrases, H.hashVocabulary);

        // block-style items (`- id: x` followed by indented fields): add a `review: reviewed` line after the id line
        const block = (list, letter, hash) => {
            for (const v of list ?? []) {
                if (v.review === "reviewed" || reviewed[`${prefix}#${letter}:${v.id}`] !== hash(v)) continue;
                const re = new RegExp(`^(\\s*)- id: ${v.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m");
                const found = re.exec(front);
                if (found) {
                    front = front.replace(re, `${found[0]}\n${found[1]}  review: reviewed`);
                    n++;
                }
            }
        };
        block(data.dialogues, "d", H.hashDialogue);
        block(data.exercises, "x", H.hashExercise);

        // the lesson or episode text itself is the top-level review field. Astro hands the site the body trimmed
        // (no leading or trailing newlines), and that is the text the reviewer's hash was made from.
        // As on the site, the page as a whole counts only after every item on it is reviewed.
        const open = (list, letter, hash) => (list ?? []).some((v) => v.review !== "reviewed" && reviewed[`${prefix}#${letter}:${v.id}`] !== hash(v));
        const pending =
            open(data.vocabulary, "v", H.hashVocabulary) || open(data.keyPhrases, "v", H.hashVocabulary) || open(data.dialogues, "d", H.hashDialogue) || open(data.exercises, "x", H.hashExercise) ||
            (!!data.transcript && data.review !== "reviewed" && reviewed[`${prefix}#transcript`] !== H.hashTranscript(data.transcript));
        const textId = `${prefix}#text`;
        if (!pending && data.review === "draft" && reviewed[textId] === H.hashText(body.trim()) && /^review: draft\s*$/m.test(front)) {
            front = front.replace(/^review: draft\s*$/m, "review: reviewed");
            n++;
        }

        if (n > 0) {
            changedFiles++;
            changedItems += n;
            console.log(`${rel}: ${n} item${n === 1 ? "" : "s"} marked reviewed`);
            if (write) writeFileSync(file, `---${eol}${front.replace(/\n/g, eol)}${eol}---${eol}${body.replace(/\n/g, eol)}`);
        }
    }
}
console.log(`\n${changedItems} item${changedItems === 1 ? "" : "s"} in ${changedFiles} file${changedFiles === 1 ? "" : "s"}${write ? " written." : " would change (dry run: add --write)."}`);
