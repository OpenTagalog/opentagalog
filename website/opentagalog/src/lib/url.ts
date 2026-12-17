// Prefix a site path with the configured base (needed for GitHub Pages project sites).
const base = import.meta.env.BASE_URL.replace(/\/$/, "");

// The Android app serves its own files and does not turn "/course/" into "/course/index.html", so there
// (PUBLIC_APP=1) a link to a folder names the file: "/course/" -> "/course/index.html", "/help/#ipa" -> "/help/index.html#ipa".
const inApp = import.meta.env.PUBLIC_APP === "1";
export const url = (path: string): string => {
    const full = `${base}${path}`;
    return inApp ? full.replace(/\/(#|\?|$)/, "/index.html$1") : full;
};
