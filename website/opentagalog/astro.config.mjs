// @ts-check
import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import { unified } from "@astrojs/markdown-remark";

// PUBLIC_APP=1 builds the Android app version (app/): served from the app's own files at the root, into dist-app.
const isApp = process.env.PUBLIC_APP === "1";

export default defineConfig({
    site: "https://opentagalog.github.io",
    base: isApp ? "/" : "/opentagalog",
    outDir: isApp ? "dist-app" : "dist",
    integrations: [mdx()],
    markdown: {
        processor: unified({
            smartypants: false,
        }),
    },
});
