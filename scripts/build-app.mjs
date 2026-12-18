// Builds the website in app mode (PUBLIC_APP=1) into website/opentagalog/dist-app, which Capacitor packs into the Android app.
// The app's version number is read from app/android/app/build.gradle (versionName) so it is written in one place only.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "website", "opentagalog");
const gradle = readFileSync(join(root, "app", "android", "app", "build.gradle"), "utf8");
const version = /versionName\s+"([^"]+)"/.exec(gradle)?.[1] ?? "";
if (!version) {
    console.error("versionName not found in app/android/app/build.gradle");
    process.exit(1);
}
const r = spawnSync("npm", ["run", "astro", "--", "build"], { cwd: site, stdio: "inherit", shell: true, env: { ...process.env, PUBLIC_APP: "1", PUBLIC_APP_VERSION: version } });
process.exit(r.status ?? 1);
