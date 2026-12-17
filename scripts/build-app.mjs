// Builds the website in app mode (PUBLIC_APP=1) into website/opentagalog/dist-app, which Capacitor packs into the Android app.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const site = join(dirname(fileURLToPath(import.meta.url)), "..", "website", "opentagalog");
const r = spawnSync("npm", ["run", "astro", "--", "build"], { cwd: site, stdio: "inherit", shell: true, env: { ...process.env, PUBLIC_APP: "1" } });
process.exit(r.status ?? 1);
