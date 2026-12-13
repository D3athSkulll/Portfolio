import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// When VITE_STATIC_DATA=true (set by the Vercel build) the app fetches the JSON
// data files directly as static assets instead of hitting the Axum /api/*
// routes. Local dev and the single-binary/Docker build leave it unset.
const STATIC_DATA = process.env.VITE_STATIC_DATA === "true";

// Inlines every theme's meta.json into index.html for the pre-React boot loader.
function themeBoot(): Plugin {
  const dir = fileURLToPath(new URL("./src/themes/", import.meta.url));
  return {
    name: "theme-boot",
    transformIndexHtml(html) {
      const themes = Object.fromEntries(
        readdirSync(dir)
          .filter((t) => existsSync(`${dir}${t}/meta.json`))
          .map((t) => {
            const { id, base, boot } = JSON.parse(readFileSync(`${dir}${t}/meta.json`, "utf8"));
            return [id, { base, boot }];
          }),
      );
      // the first match is in a comment, so replace the assignment specifically
      return html.replace("= __THEME_BOOT__;", () => `= ${JSON.stringify(themes)};`);
    },
  };
}

export default defineConfig({
  plugins: [themeBoot(), react(), tailwindcss()],
  define: {
    "import.meta.env.VITE_STATIC_DATA": JSON.stringify(STATIC_DATA ? "true" : ""),
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8080",
      "/blog-assets": "http://localhost:8080",
    },
  },
});
