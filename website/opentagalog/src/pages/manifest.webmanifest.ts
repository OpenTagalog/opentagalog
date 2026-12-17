import { url } from "../lib/url";

// The web app manifest: what the phone needs to install Open Tagalog like an app.
export function GET() {
  const manifest = {
    id: url("/"),
    name: "Open Tagalog",
    short_name: "Open Tagalog",
    description: "A free, open Tagalog course for English speakers, from beginner to B2.",
    lang: "en",
    start_url: url("/"),
    scope: url("/"),
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0b5cad",
    icons: [
      { src: url("/icons/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: url("/icons/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: url("/icons/icon-maskable-512.png"), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest, null, 2), { headers: { "Content-Type": "application/manifest+json" } });
}
