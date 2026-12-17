// Builds the APK of the Android app. `node scripts/build-apk.mjs` = debug build; with `release` = release build (currently signed
// with the debug key, see app/android/app/build.gradle), copied to app/build/opentagalog-<version>.apk and opentagalog.apk.
// Needs Java 17+ and the Android SDK (ANDROID_HOME, or one of the usual folders).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
const release = process.argv.includes("release");
const r = spawnSync(gradle, [release ? "assembleRelease" : "assembleDebug"], { cwd: android, stdio: "inherit", shell: true });
if (r.status !== 0) process.exit(r.status ?? 1);

mkdirSync(join(root, "app", "build"), { recursive: true });
if (release) {
    const version = /versionName "([^"]+)"/.exec(readFileSync(join(android, "app", "build.gradle"), "utf8"))?.[1] ?? "0";
    const apk = join(android, "app", "build", "outputs", "apk", "release", "app-release.apk");
    const versioned = join(root, "app", "build", `opentagalog-${version}.apk`);
    copyFileSync(apk, versioned);
    copyFileSync(apk, join(root, "app", "build", "opentagalog.apk"));
    console.log(`\nAPK: ${versioned}\nsha256: ${createHash("sha256").update(readFileSync(versioned)).digest("hex")}`);
} else {
    const apk = join(android, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
    const out = join(root, "app", "build", "opentagalog-debug.apk");
    copyFileSync(apk, out);
    console.log(`\nAPK: ${out}`);
}
