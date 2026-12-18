// Tests for the app update check (version comparison, reading the GitHub answer). Run: npm test (in website/opentagalog)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const esbuild = createRequire(join(root, "website/opentagalog/package.json"))("esbuild");
const out = mkdtempSync(join(tmpdir(), "opentagalog-update-test-"));
await esbuild.build({ entryPoints: [join(root, "website/opentagalog/src/lib/app-update.ts")], bundle: true, format: "esm", outfile: join(out, "u.mjs"), logLevel: "error" });
const U = await import(pathToFileURL(join(out, "u.mjs")).href);

let fails = 0;
const ok = (c, m) => {
    if (!c) {
        fails++;
        console.log("FAIL", m);
    } else console.log("ok  ", m);
};

ok(U.isNewer("0.5.0", "0.4.0"), "0.5.0 is newer than 0.4.0");
ok(U.isNewer("v0.4.1", "0.4.0"), "tag with v is understood");
ok(U.isNewer("0.10.0", "0.9.0"), "0.10.0 is newer than 0.9.0 (numbers, not text)");
ok(U.isNewer("1.0", "0.9.9"), "1.0 is newer than 0.9.9");
ok(!U.isNewer("0.4.0", "0.4.0"), "same version is not newer");
ok(!U.isNewer("0.3.0", "0.4.0"), "older is not newer");
ok(!U.isNewer("0.4", "0.4.0"), "0.4 equals 0.4.0");
ok(!U.isNewer("beta", "0.4.0") && !U.isNewer("0.5.0", ""), "unreadable versions are never newer");

const reply = (status, body) => async () => ({ ok: status === 200, json: async () => body });
const good = await U.fetchLatest(reply(200, { tag_name: "v0.5.0", published_at: "2026-12-20T10:00:00Z" }));
ok(good?.version === "0.5.0" && good.published.startsWith("2026-12-20"), "reads version and date from the release");
ok((await U.fetchLatest(reply(403, {}))) === null, "rate limit gives null");
ok((await U.fetchLatest(reply(200, { tag_name: "nightly", published_at: "x" }))) === null, "odd tag gives null");
ok((await U.fetchLatest(async () => { throw new Error("offline"); })) === null, "offline gives null, no error");
ok(U.prettyDate("2026-12-18T08:25:26Z") === "18 December 2026", "date is written out in English");
ok(U.prettyDate("nonsense") === "", "bad date gives empty text");

console.log(fails ? `${fails} FAILED` : "all update tests passed");
process.exit(fails ? 1 : 0);
