// Tests for the learner's voice choice. Run: npm test (in website/opentagalog)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(join(root, "website/opentagalog/package.json"))("esbuild");
const out = mkdtempSync(join(tmpdir(), "opentagalog-voices-"));
await esbuild.build({ entryPoints: [join(root, "website/opentagalog/src/lib/voice-pref.ts")], bundle: true, format: "esm", outfile: join(out, "v.mjs"), logLevel: "error" });
const V = await import(pathToFileURL(join(out, "v.mjs")).href);

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else console.log("ok  ", m); };

const infos = {
    v1: { profile: { pitch: "higher", gender: "female", tongue: "batangas" }, count: 20 },
    v2: { profile: { pitch: "lower", gender: "male", tongue: "cebuano" }, count: 10 },
    v3: { profile: { pitch: "lower", gender: "female", tongue: "manila-ncr" }, count: 5 },
    v4: { profile: {}, count: 3 },
};
const first = () => 0;
const last = () => 0.999;

// ----- preferences are cleaned
ok(V.cleanPref(null).mode === "auto", "no stored preference means automatic");
ok(V.cleanPref({ mode: "voice", voice: "<script>" }).mode === "auto", "a chosen voice with a bad code falls back to automatic");
ok(V.cleanPref({ mode: "mixed", pitch: "higher; drop", at: "x" }).pitch === undefined, "odd filter values are dropped");
ok(V.mergePref({ mode: "auto", at: 5 }, { mode: "mixed", at: 9 }).mode === "mixed" && V.mergePref({ mode: "mixed", at: 9 }, { mode: "auto", at: 5 }).mode === "mixed", "on two devices the newer preference wins, in either order");

// ----- automatic: random once, among Tagalog mother tongue voices, then kept
let p = V.assignAuto(V.defaultPref(), ["v1", "v2", "v3", "v4"], infos, last);
ok(p.assigned === "v3", "the automatic voice is picked only among voices whose mother tongue is Tagalog");
ok(V.assignAuto(p, ["v1", "v2", "v3", "v4"], infos, first).assigned === "v3", "once picked it stays, even when asked again");
ok(V.assignAuto(p, ["v1", "v2"], infos, first).assigned === "v1", "if the picked voice disappears a new one is picked");
ok(V.assignAuto(V.defaultPref(), ["v2", "v4"], infos, first).assigned === "v2", "with no Tagalog mother tongue voice at all, anyone can be picked");
ok(V.assignAuto({ mode: "mixed", at: 1 }, ["v1"], infos, first).assigned === undefined, "only automatic mode gets an assigned voice");

// ----- choosing for one word
ok(V.chooseVoice([], p, infos) === null, "no voice has the word: nothing to play");
ok(V.chooseVoice(["v1", "v3"], p, infos) === "v3", "automatic plays the learner's assigned voice");
ok(V.chooseVoice(["v1", "v2"], p, infos) === "v1", "when the assigned voice lacks the word, a Tagalog mother tongue voice is used");
ok(V.chooseVoice(["v2", "v4"], p, infos) === "v2", "and if there is none, any voice");
const chosen = { mode: "voice", voice: "v2", at: 1 };
ok(V.chooseVoice(["v1", "v2"], chosen, infos) === "v2", "a chosen voice plays when it has the word");
ok(["v1", "v3"].includes(V.chooseVoice(["v1", "v3"], chosen, infos)) && V.chooseVoice(["v1", "v4"], chosen, infos) === "v1", "when the chosen voice lacks the word, other voices play (a preference only)");
const mixed = { mode: "mixed", at: 1 };
ok(new Set([0, 0.5, 0.99].map((r) => V.chooseVoice(["v1", "v2", "v3"], mixed, infos, () => r))).size === 3, "mixed uses every available voice");
ok(V.chooseVoice(["v1", "v2"], mixed, infos, first, "v1") === "v2", "mixed does not repeat the voice just heard");
ok(V.chooseVoice(["v1"], mixed, infos, first, "v1") === "v1", "mixed still plays when only one voice has the word");
ok(V.chooseVoice(["v1", "v2", "v3"], { mode: "mixed", pitch: "lower", at: 1 }, infos, first) === "v2", "mixed can be limited to lower voices");
ok(V.chooseVoice(["v1", "v2", "v3"], { mode: "mixed", gender: "female", pitch: "lower", at: 1 }, infos, first) === "v3", "filters combine");
ok(V.chooseVoice(["v1", "v2", "v3"], { mode: "mixed", tongue: "tagalog", at: 1 }, infos, last) === "v3" && V.chooseVoice(["v1", "v2", "v3"], { mode: "mixed", tongue: "tagalog", at: 1 }, infos, first) === "v1", "mixed can be limited to Tagalog mother tongue voices");
ok(V.chooseVoice(["v1", "v3"], { mode: "mixed", tongue: "cebuano", at: 1 }, infos, first) === "v1", "a filter that matches nobody falls back to anyone");

// ----- names
const names = V.voiceNames(["v1", "v2", "v3", "v4", "v5"], { ...infos, v5: { profile: { pitch: "higher", gender: "female", tongue: "batangas" }, count: 1 } });
ok(names.v1 === "Higher voice, female, Batangas" && names.v2 === "Lower voice, male, Cebuano speaker", "voices are named from their details");
ok(names.v4 === "Voice 4", "a voice without details is numbered");
ok(names.v5 === "Higher voice, female, Batangas (2)", "identical details get a number");

process.exit(fails ? 1 : 0);
