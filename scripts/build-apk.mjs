// Builds the debug APK of the Android app (signed with Android's automatic test key; for testing only).
// Needs Java 17+ and the Android SDK (ANDROID_HOME, or one of the usual folders).
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const android = join(root, "app", "android");
const candidates = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(process.env.LOCALAPPDATA ?? "", "Android", "Sdk"), "C:/Program Files (x86)/Android/android-sdk"].filter(Boolean);
const sdk = candidates.find((p) => existsSync(join(p, "platforms")));
if (!sdk) {
    console.error("Android SDK not found. Set ANDROID_HOME.");
    process.exit(1);
}
writeFileSync(join(android, "local.properties"), `sdk.dir=${sdk.replace(/\\/g, "/")}\n`);

const gradle = process.platform === "win32" ? ".\\gradlew.bat" : "./gradlew";
const r = spawnSync(gradle, ["assembleDebug"], { cwd: android, stdio: "inherit", shell: true });
if (r.status !== 0) process.exit(r.status ?? 1);

const apk = join(android, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
mkdirSync(join(root, "app", "build"), { recursive: true });
const out = join(root, "app", "build", "opentagalog-debug.apk");
copyFileSync(apk, out);
console.log(`\nAPK: ${out}`);
