// Tests for the review and recording progress on the Course overview page. Run: npm test (in website/opentagalog)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(join(root, "website/opentagalog/package.json"))("esbuild");
const out = mkdtempSync(join(tmpdir(), "opentagalog-course-progress-"));
await esbuild.build({ entryPoints: [join(root, "website/opentagalog/src/lib/course-progress.ts")], bundle: true, format: "esm", outfile: join(out, "c.mjs"), logLevel: "error" });
const C = await import(pathToFileURL(join(out, "c.mjs")).href);

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else console.log("ok  ", m); };

const info = { t: 4, d: 1, r: [["text", "aaa"], ["v:kumusta", "bbb"], ["x:q1", "ccc"]], k: ["kumusta", "salamat", "line/a1/x#d1-0"] };
const none = C.lessonProgress("a1/x", info, {}, {});
ok(none.reviewed === 1 && none.total === 4, "without stored reviews only the items the files mark reviewed count");
ok(none.recorded === 0 && none.keys === 3, "without the recordings list nothing counts as recorded");
const some = C.lessonProgress("a1/x", info, { "a1/x#text": "aaa", "a1/x#v:kumusta": "old", "a1/y#x:q1": "ccc" }, { kumusta: { v: 1 }, "line/a1/x#d1-0": { v: 2 } });
ok(some.reviewed === 2, "a stored review counts only for the exact text (hash) and the right lesson");
ok(some.recorded === 2, "recorded words and dialogue lines are counted by their keys");
ok(!C.fullyReviewed(some), "a partly reviewed lesson stays draft");
const all = C.lessonProgress("a1/x", info, { "a1/x#text": "aaa", "a1/x#v:kumusta": "bbb", "a1/x#x:q1": "ccc" }, {});
ok(C.fullyReviewed(all), "a lesson turns reviewed when every item matches");
ok(!C.fullyReviewed({ total: 0, reviewed: 0, keys: 0, recorded: 0 }), "an empty lesson is never shown as reviewed");
const other = C.lessonProgress("a1/y", { t: 1, d: 0, r: [], k: ["kumusta", "paalam"] }, {}, { kumusta: { v: 1 } });
const both = C.addUp([some, other]);
ok(both.keys === 4 && both.recorded === 2, "a word in two lessons counts once in the unit and course totals");
ok(C.progressLine(some) === "2/4 reviewed \u00b7 2/3 recorded", "the line reads like 2/4 reviewed · 2/3 recorded");
const sum = C.addUp([some, all, none]);
ok(sum.total === 12 && sum.reviewed === 7 && sum.recorded === 2 && sum.keys === 3 && sum.lessons === 3 && sum.lessonsReviewed === 1, "unit and course totals add up");

console.log(fails ? `${fails} failed` : "all course progress tests passed");
process.exit(fails ? 1 : 0);
