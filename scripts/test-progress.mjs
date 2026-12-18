// Tests for the progress, merge and scoreboard logic. Run: npm test (in website/opentagalog)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(join(root, "website/opentagalog/package.json"))("esbuild");
const out = mkdtempSync(join(tmpdir(), "opentagalog-test-"));
for (const name of ["progress", "stats"]) {
    await esbuild.build({ entryPoints: [join(root, `website/opentagalog/src/scripts/${name}.ts`)], bundle: true, format: "esm", outfile: join(out, `${name}.bundle.mjs`), logLevel: "error" });
}

const store = new Map();
globalThis.localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const P = await import(pathToFileURL(join(out, "progress.bundle.mjs")).href);
const S = await import(pathToFileURL(join(out, "stats.bundle.mjs")).href);
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else console.log("ok  ", m); };

// v1 migration + old flashcards
store.set("opentagalog.progress.v1", JSON.stringify({ version: 1, lessons: { L1: { completed: true, exercises: { e1: { correct: true, at: 5 }, e2: { correct: false, at: 6 } } } } }));
store.set("opentagalog.flashcards.v1", JSON.stringify({ "L1:a": { box: 2, due: 123 } }));
let p = P.load();
ok(p.version === 2 && p.lessons.L1.completed === true, "v1 migrates to v2 and keeps completion");
ok(p.lessons.L1.exercises.e1.solvedAfter === 1 && p.lessons.L1.exercises.e2.solvedAfter === undefined, "migrated solved flags");
ok(p.cards["L1:a"].box === 2 && !store.has("opentagalog.flashcards.v1"), "old flashcard store merged and removed");

// attempts until solved
P.recordExercise("L2", "x", false); P.recordExercise("L2", "x", false); P.recordExercise("L2", "x", true); P.recordExercise("L2", "x", true);
let x = P.load().lessons.L2.exercises.x;
const t = P.sumTally(x.tally);
ok(t.right === 2 && t.wrong === 2, "tally counts right and wrong");
ok(x.solvedAfter === 3, "solved after 3 attempts (2 wrong then right)");
P.recordExercise("L2", "m", true, false);
ok(P.load().lessons.L2.exercises.m.solvedAfter === 1 && P.sumTally(P.load().lessons.L2.exercises.m.tally).right === 0, "unscored exercise solved without scoring");

// cards
P.recordCard("L1:b", true); P.recordCard("L1:b", true); P.recordCard("L1:b", true);
ok(P.load().cards["L1:b"].box === 3, "card reaches box 3 (mastered)");
P.recordCard("L1:b", false);
ok(P.load().cards["L1:b"].box === 0, "wrong answer sends card back to box 0");

// merge across devices: counts add up, nothing lost
const a = P.load();
const b = JSON.parse(JSON.stringify(a));
for (const l of Object.values(b.lessons)) for (const e of Object.values(l.exercises)) { const tt = e.tally; const dev = Object.keys(tt)[0]; tt["otherdevice"] = { right: 4, wrong: 1 }; }
b.lessons.L2.completed = false; b.lessons.L2.completedAt = Date.now() + 1000; // undo on the other device is newer
a.lessons.L2.completed = true; a.lessons.L2.completedAt = Date.now();
const m = P.mergeProgress(a, b);
const mt = P.sumTally(m.lessons.L2.exercises.x.tally);
ok(mt.right === 2 + 4 && mt.wrong === 2 + 1, "merge sums per-device counters");
ok(m.lessons.L2.completed === false, "newer un-complete wins in merge");
const again = P.mergeProgress(m, m);
ok(JSON.stringify(again) === JSON.stringify(m), "merge is idempotent");

// stats
const catalog = [{ id: "L2", kind: "lesson", title: "Two", href: "#", exercises: ["x", "m", "never"] }, { id: "L1", kind: "lesson", title: "One", href: "#", exercises: ["e1", "e2"] }];
const s = S.computeStats(P.load(), catalog, ["L1:a", "L1:b", "L1:c"]);
ok(s.lessons.done === 1 && s.lessons.total === 2, "stats lessons done");
ok(s.exercises.total === 5 && s.exercises.solved === 3, "stats exercises solved/total");
ok(s.cards.total === 3 && s.cards.seen === 2, "stats cards seen");
ok(s.needsPractice.some(n => n.exercise === "e2"), "needs practice lists unsolved wrong exercise");
ok(s.streak.current >= 1 && s.last14.length === 14 && s.last14[13].count > 0, "streak and today activity");
// renaming old card ids to dictionary ids keeps progress and never overwrites newer progress
P.recordCard("old:one", true); P.recordCard("old:one", true);
P.renameCard("old:one", "dict-one");
let rc = P.load().cards;
ok(rc["dict-one"] && rc["dict-one"].box === 2 && !rc["old:one"], "renameCard moves progress to the new id");
P.recordCard("old:two", true); P.recordCard("dict-two", false);
P.renameCard("old:two", "dict-two");
rc = P.load().cards;
ok(rc["dict-two"].box === 0 && !rc["old:two"], "renameCard keeps existing progress on the new id and drops the old one");

// listening preference travels in the synced file; the newest change wins
{
    const base = { version: 2, lessons: {}, cards: {}, activity: {} };
    const a = { ...base, settings: { voice: { mode: "auto", at: 5 } } };
    const b = { ...base, settings: { voice: { mode: "mixed", at: 9 } } };
    ok(P.mergeProgress(a, b).settings.voice.mode === "mixed" && P.mergeProgress(b, a).settings.voice.mode === "mixed", "the newer listening preference wins in a merge, whichever side it is on");
    ok(P.mergeProgress(base, base).settings === undefined, "no preference stays no preference");
    ok(P.mergeProgress(base, b).settings.voice.mode === "mixed", "a preference from one side only is kept");
    ok(P.migrate({ version: 2, lessons: {}, settings: { voice: { mode: "mixed", at: 1 } } }).settings.voice.mode === "mixed", "a synced file keeps its preference when read");
    const g1 = { ...base, settings: { guided: { on: true, at: 9 } } };
    const g2 = { ...base, settings: { guided: { on: false, at: 5 } } };
    ok(P.mergeProgress(g1, g2).settings.guided.on === true && P.mergeProgress(g2, g1).settings.guided.on === true, "the newer follow-the-course setting wins in a merge, whichever side it is on");
    ok(P.mergeProgress(base, g2).settings.guided.on === false && P.mergeProgress(base, g2).settings.voice === undefined, "a follow-the-course setting from one side only is kept, without inventing a preference");
    ok(P.migrate({ version: 2, lessons: {}, settings: { guided: { on: true, at: 3 } } }).settings.guided.on === true, "a synced file keeps follow-the-course when read");
    // exam tries
    const t1 = { id: "a1", exam: "u1-c1", title: "Check-up", at: 100, c: 8, n: 10, miss: ["x"] };
    const t2 = { id: "a2", exam: "u1-c1", title: "Check-up", at: 200, c: 9, n: 10 };
    const t3 = { id: "a3", exam: "u1-m1", title: "Mid exam", at: 150, c: 15, n: 20 };
    const e1 = { ...base, exams: [t1, t2] };
    const e2 = { ...base, exams: [t2, t3] };
    const em = P.mergeProgress(e1, e2).exams;
    ok(em.length === 3 && em.map((x) => x.id).join() === "a1,a3,a2", "exam tries from two devices are merged once each, oldest first");
    ok(P.mergeProgress(base, base).exams === undefined, "no exam tries stays no exam tries");
    ok(P.migrate({ version: 2, lessons: {}, exams: [t1, { bad: true }] }).exams.length === 1, "a synced file keeps valid exam tries and drops broken ones");
    ok(P.mergeExams(Array.from({ length: 310 }, (_, i) => ({ id: String(i), exam: "x", title: "x", at: i, c: 1, n: 1 })), []).length === 300, "only the newest 300 tries are kept");
}

process.exit(fails ? 1 : 0);
