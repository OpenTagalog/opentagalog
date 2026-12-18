// Tests for the exam engine (marking, highlighting, random question building). Run: npm test (in website/opentagalog)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(join(root, "website/opentagalog/package.json"))("esbuild");
const out = mkdtempSync(join(tmpdir(), "opentagalog-exam-test-"));
await esbuild.build({ entryPoints: [join(root, "website/opentagalog/src/lib/exam-engine.ts")], bundle: true, format: "esm", outfile: join(out, "engine.mjs"), logLevel: "error" });
const E = await import(pathToFileURL(join(out, "engine.mjs")).href);

let fails = 0;
const ok = (c, m) => {
    if (!c) {
        fails++;
        console.log("FAIL", m);
    } else console.log("ok  ", m);
};

// seeded random numbers, so the tests are repeatable
const seeded = (seed) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

const mk = (id, tg, en, l, k = tg.includes(" ") ? "phrase" : "word") => ({ id, tg, en, l, k });
const target = [
    mk("1", "kaibigan", "friend", "L1"), mk("2", "guro", "teacher", "L1"), mk("3", "doktor", "doctor", "L1"), mk("4", "estudyante", "student", "L1"),
    mk("5", "Kaibigan ko si Ben", "Ben is my friend", "L1"), mk("6", "Guro ako", "I am a teacher", "L1"), mk("7", "nars", "nurse", "L1"),
    mk("8", "Ano ang trabaho mo?", "What is your job?", "L1"), mk("9", "Magkano ito?", "How much is this?", "L1"), mk("10", "Para po!", "Stop, please!", "L1"),
];
const earlier = [mk("e1", "salamat", "thank you", "E"), mk("e2", "paalam", "goodbye", "E"), mk("e3", "opo", "yes (polite)", "E"), mk("e4", "hindi", "no", "E"), mk("e5", "bukas", "tomorrow", "E")];

// marking
ok(E.norm("  Salamat   PO! ") === "salamat po", "marking ignores capitals, extra spaces and ! . , ?");
ok(E.norm("Dalawampu\u2019t isa") === "dalawampu't isa", "a curly apostrophe counts as a straight one");
ok(E.isCorrectTyped("GURO", ["guro"]) && !E.isCorrectTyped("guru", ["guro"]) && !E.isCorrectTyped("", ["guro"]), "typed answers: right, wrong and empty");
const seg = E.diffMarks("guru", ["guro"]);
ok(seg.map((s) => `${s.ok ? "+" : "-"}${s.text}`).join("") === "+gur-u", "the wrong letter is marked: guru against guro");
const seg2 = E.diffMarks("Salamat po!", ["salamat po"]);
ok(seg2.length === 1 && seg2[0].ok, "punctuation is not marked wrong");
const seg3 = E.diffMarks("kaybigan", ["kaibigan"]);
ok(seg3.some((s) => !s.ok) && seg3.map((s) => s.text).join("") === "kaybigan", "a misspelling keeps all typed letters and marks the wrong ones");
ok(E.percent(8, 10) === 80 && E.earnsStar(8, 10) && !E.earnsStar(7, 10) && !E.earnsStar(0, 0), "a star from 80 percent");

// building
const exam = E.buildExam({ target, earlier, n: 10, stage: 2, rng: seeded(7) });
ok(exam.length === 10, "an exam has the asked number of questions");
const ids = exam.flatMap((q) => E.itemsOf(q).map((i) => i.id));
ok(new Set(ids).size === ids.length, "no item is asked twice in one exam");
const fromTarget = ids.filter((i) => !i.startsWith("e")).length;
ok(fromTarget >= 5, "most questions come from the target lessons");
let sawEarlier = false;
for (let s = 1; s <= 30 && !sawEarlier; s++) sawEarlier = E.buildExam({ target, earlier, n: 10, rng: seeded(s) }).some((q) => E.itemsOf(q).some((i) => i.id.startsWith("e")));
ok(sawEarlier, "older words come back too");
const again = E.buildExam({ target, earlier, n: 10, stage: 2, rng: seeded(8) });
ok(JSON.stringify(again) !== JSON.stringify(exam), "a second attempt is a different exam");
for (const q of exam) {
    if (q.type === "t2e" || q.type === "e2t") {
        ok(q.options.length === 4 && new Set(q.options.map(E.norm)).size === 4 && q.options.includes(q.answer), `choice question has four different options with the answer (${q.type})`);
    }
    if (q.type === "tiles") ok([...q.tiles].sort().join("|") === [...q.answer].sort().join("|"), "sentence tiles are exactly the words of the answer");
    if (q.type === "match") ok(q.items.length === 4 && q.right.length === 4, "a matching question has four pairs");
    if (q.type === "type") ok(q.accept.includes(q.item.tg), "a typing question accepts the correct answer");
}
const big = E.buildExam({ target, earlier, n: 20, stage: 3, rng: seeded(3) });
ok(big.length >= 8 && big.length <= 20, "a small pool gives a shorter exam, never a longer one than asked");
ok(big.some((q) => q.type === "match"), "a longer exam has a matching question");

// items missed before come back more often
let withMissed = 0;
let without = 0;
for (let s = 1; s <= 200; s++) {
    if (E.pickItems({ target, earlier: [], n: 3, missed: { 3: 3 }, rng: seeded(s) }).some((i) => i.id === "3")) withMissed++;
    if (E.pickItems({ target, earlier: [], n: 3, rng: seeded(s) }).some((i) => i.id === "3")) without++;
}
ok(withMissed > without, "items missed before are asked more often");

// the same English accepted for typing
const twins = [mk("a", "salamat", "thank you", "L"), mk("b", "salamat po", "thank you", "L")];
const q = E.questionFor(twins[0], [...twins, ...target], 1, seeded(1));
if (q.type === "type") ok(q.accept.includes("salamat") && q.accept.includes("salamat po"), "typing accepts every item with the same English");
else ok(true, "(question was not a typing question; nothing to check)");

process.exit(fails ? 1 : 0);
