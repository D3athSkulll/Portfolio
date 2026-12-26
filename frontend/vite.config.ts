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

// Tells index.html where data comes from and which files the blog needs, so it can request them early.
function earlyLoad(): Plugin {
  return {
    name: "early-load",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        const blog = Object.values(bundle ?? {}).find(
          (c) => c.type === "chunk" && c.facadeModuleId?.endsWith("/src/blog/BlogApp.tsx"),
        );
        const css = blog?.type === "chunk" ? [...(blog.viteMetadata?.importedCss ?? [])] : [];
        const files = blog ? [blog.fileName, ...css].map((f) => `/${f}`) : [];
        return html
          .replace("= __STATIC_DATA__;", () => `= ${STATIC_DATA};`)
          // the loading screen has its own styles, so it need not wait for the app's (see boot.ts)
          .replace(
            /<link rel="stylesheet" crossorigin (href="\/assets\/index-[^"]+\.css")>/,
            `<link id="app-css" rel="preload" as="style" crossorigin $1 onload="this.onload=null;this.rel='stylesheet'" onerror="this.remove()">`,
          )
          .replace("__BLOG_FILES__.forEach", () => `${JSON.stringify(files)}.forEach`);
      },
    },
  };
}

export default defineConfig({
  plugins: [themeBoot(), earlyLoad(), react(), tailwindcss()],
  define: {
    "import.meta.env.VITE_STATIC_DATA": JSON.stringify(STATIC_DATA ? "true" : ""),
  },
  server: {
    port: 5173,
    // content/contributions/list.json is imported from outside frontend/
    fs: { allow: [".."] },
    proxy: {
      "/api": "http://localhost:8080",
      "/blog-assets": "http://localhost:8080",
    },
  },
});
