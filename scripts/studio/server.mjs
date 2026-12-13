#!/usr/bin/env node
// Blog studio: a local writing page with a live preview. `npm run write`
//
// Only listens on 127.0.0.1. The preview is the real blog, built once into
// .preview/site, fed by the real generator writing into .preview/ (drafts
// included). The committed .gen/ only ever gets published posts.
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import {
  PAGE_BREAKS, REPO, ROOT, addChapter, addImage, cargo, createPost, findPostDir, listPosts,
  markdownFiles, parseFrontMatter, setFrontMatter,
} from "../blog-core.mjs";

const PORT = Number(process.env.STUDIO_PORT || 4321);
const PREVIEW = join(ROOT, ".preview");
const SITE = join(REPO, ".preview", "site");
const UI = join(REPO, "scripts", "studio", "ui.html");
const BLOGGEN = join(REPO, "backend", "target", "release", process.platform === "win32" ? "bloggen.exe" : "bloggen");
const MAX_UPLOAD = 15 * 1024 * 1024;
const MODULES = join(REPO, "node_modules");
const KATEX = join(REPO, "frontend", "node_modules", "katex", "dist");
/** Scripts and styles the editor page loads. */
const LIBS = {
  "word.js": join(REPO, "scripts", "studio", "word.js"),
  "marked.js": join(MODULES, "marked", "lib", "marked.umd.js"),
  "turndown.js": join(MODULES, "turndown", "dist", "turndown.js"),
  "gfm.js": join(MODULES, "turndown-plugin-gfm", "dist", "turndown-plugin-gfm.js"),
  "katex.js": join(KATEX, "katex.min.js"),
  "katex.css": join(KATEX, "katex.min.css"),
};

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".avif": "image/avif", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".ico": "image/x-icon", ".pdf": "application/pdf",
};

/* -------------------------------------------------------------- generating */

function generate(args, env) {
  const r = spawnSync(BLOGGEN, args, {
    cwd: REPO,
    env: { ...process.env, CONTENT_ROOT: ROOT, ...env },
    encoding: "utf8",
  });
  return { ok: r.status === 0, error: r.status === 0 ? "" : (r.stderr || r.error?.message || "generator failed").trim() };
}
/** For the preview pane: everything, drafts too, outside the committed folders. */
const buildPreview = () =>
  generate(["--dev"], { BLOG_GEN_DIR: join(PREVIEW, "gen"), BLOG_ASSETS_DIR: join(PREVIEW, "assets") });
/** For the site: published posts only. */
const buildSite = () => generate([], {});
const rebuild = () => {
  const preview = buildPreview();
  return preview.ok ? buildSite() : preview;
};

/* ------------------------------------------------------------------- posts */

const need = (ok, message, status = 400) => {
  if (!ok) throw Object.assign(new Error(message), { status });
};

function postDir(slug) {
  const dir = findPostDir(slug);
  need(dir, `no post called ${slug}`, 404);
  return dir;
}
/** A markdown file of that post; nothing else can be named. */
function postFile(slug, file) {
  const dir = postDir(slug);
  need(markdownFiles(dir).includes(file), `no file called ${file}`, 404);
  return join(dir, file);
}
const mtime = (path) => String(statSync(path).mtimeMs);
const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
/** Keep the file's own line endings. */
function write(path, text) {
  const crlf = existsSync(path) && readFileSync(path, "utf8").includes("\r\n");
  const lf = text.replace(/\r\n/g, "\n");
  writeFileSync(path, crlf ? lf.replace(/\n/g, "\r\n") : lf);
}

function describe(slug) {
  const dir = postDir(slug);
  const index = join(dir, "index.md");
  const { data } = parseFrontMatter(read(index));
  const kind = dir.includes(join("blog", "projects")) ? "projects" : "articles";
  const images = existsSync(join(dir, "images"))
    ? readdirSync(join(dir, "images")).filter((f) => f !== ".gitkeep").sort()
    : [];
  const files = markdownFiles(dir).map((file) => {
    const { data: fm, body } = parseFrontMatter(read(join(dir, file)));
    const heading = body.match(/^#{1,6}\s+(.+)$/m)?.[1];
    return { file, title: (file !== "index.md" && fm.title) || heading || (file === "index.md" ? data.title : file) };
  });
  return {
    slug,
    kind,
    meta: {
      title: data.title || "",
      summary: data.summary || "",
      tags: Array.isArray(data.tags) ? data.tags : [],
      date: data.date || "",
      cover: (data.cover || "").replace(/^.*\//, ""),
      draft: String(data.draft) === "true",
    },
    files: kind === "projects" ? files : files.slice(0, 1),
    images,
  };
}

/** Pages a markdown body is split into (empty ones are dropped, as the generator does). */
function pageCount(body) {
  let pages = [""];
  for (const line of body.split("\n")) {
    if (PAGE_BREAKS.includes(line.trim())) pages.push("");
    else pages[pages.length - 1] += line + "\n";
  }
  pages = pages.filter((p) => p.trim());
  return Math.max(1, pages.length);
}

/** Address of the page in the preview that shows this file. */
function previewUrl(slug, file) {
  const dir = postDir(slug);
  if (!dir.includes(join("blog", "projects"))) return `/blog/articles/${slug}`;
  const json = join(PREVIEW, "gen", "blog", `${slug}.json`);
  if (!existsSync(json)) return `/blog/projects/${slug}`;
  let before = 0;
  for (const f of markdownFiles(dir)) {
    if (f === file) break;
    before += pageCount(parseFrontMatter(read(join(dir, f))).body);
  }
  const chapter = JSON.parse(readFileSync(json, "utf8")).chapters[before];
  return `/blog/projects/${slug}${chapter ? `/${chapter.slug}` : ""}`;
}

/* --------------------------------------------------------------------- api */

const api = {
  "GET posts": () =>
    listPosts().map((p) => ({
      slug: p.slug, kind: p.kind, title: p.data.title || p.slug, date: p.data.date || "",
      draft: String(p.data.draft) === "true",
    })),

  "GET post": (q) => describe(q.slug),

  // the page to show for a file, after catching up with anything edited outside
  "GET preview": (q) => {
    postFile(q.slug, q.file);
    return { built: buildPreview(), preview: previewUrl(q.slug, q.file) };
  },

  "GET file": (q) => {
    const path = postFile(q.slug, q.file);
    const { data, body } = parseFrontMatter(read(path));
    return { body: body.replace(/^\n+/, ""), mtime: mtime(path), chapterTitle: q.file === "index.md" ? "" : data.title || "" };
  },

  "PUT file": (q, b) => {
    const path = postFile(b.slug, b.file);
    // somebody else (an editor, git) changed it since it was opened
    need(b.force || mtime(path) === b.mtime, "This file changed on disk since you opened it.", 409);
    const current = read(path);
    const head = current.match(/^---\n[\s\S]*?\n---\n?/)?.[0] ?? "";
    let next = `${head}${head ? "\n" : ""}${b.body.replace(/\r\n/g, "\n").replace(/\s*$/, "")}\n`;
    if (b.file !== "index.md" && b.chapterTitle !== undefined) next = setFrontMatter(next, { title: b.chapterTitle });
    write(path, next);
    const built = rebuild();
    return { mtime: mtime(path), built, preview: previewUrl(b.slug, b.file) };
  },

  "PUT meta": (q, b) => {
    const path = postFile(b.slug, "index.md");
    const changes = {};
    for (const key of ["title", "summary", "tags", "date"]) if (b[key] !== undefined) changes[key] = b[key];
    if (b.cover !== undefined) changes.cover = b.cover ? `./images/${b.cover}` : "";
    if (b.draft !== undefined) changes.draft = Boolean(b.draft);
    if ("title" in changes) need(String(changes.title).trim(), "A post needs a title.");
    if ("summary" in changes) need(String(changes.summary).trim(), "A post needs a summary.");
    if ("date" in changes) need(/^\d{4}-\d{2}-\d{2}$/.test(changes.date), "The date must look like 2026-01-31.");
    write(path, setFrontMatter(read(path), changes));
    return { mtime: mtime(path), built: rebuild() };
  },

  "POST posts": (q, b) => {
    const { slug } = createPost(b.title, b.kind === "projects");
    rebuild();
    return { slug };
  },

  "DELETE post": (q) => {
    rmSync(postDir(q.slug), { recursive: true, force: true });
    return { built: rebuild() };
  },

  "POST chapter": (q, b) => {
    postDir(b.slug);
    const file = addChapter(b.slug, b.title, b.under);
    rebuild();
    return { file };
  },

  "DELETE chapter": (q) => {
    need(q.file !== "index.md", "The first chapter is the post itself; delete the post instead.");
    rmSync(postFile(q.slug, q.file));
    return { built: rebuild() };
  },

  "POST image": (q, bytes) => ({ name: addImage(postDir(q.slug), q.name, bytes) }),

  "DELETE image": (q) => {
    const dir = postDir(q.slug);
    need(describe(q.slug).images.includes(q.name), "no such image", 404);
    const used = markdownFiles(dir).find((f) => read(join(dir, f)).includes(`images/${q.name}`));
    need(!used, `${q.name} is still used in ${used}. Remove it from the text first.`, 409);
    rmSync(join(dir, "images", q.name));
    return { built: rebuild() };
  },

  "GET check": () => {
    const r = spawnSync(process.execPath, [join(REPO, "scripts", "blog.mjs"), "check"], {
      env: { ...process.env, CONTENT_ROOT: ROOT }, encoding: "utf8",
    });
    return { ok: r.status === 0, output: `${r.stderr}${r.stdout}`.trim() };
  },
};

/* -------------------------------------------------------------------- http */

function send(res, status, type, body) {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(body);
}
const json = (res, status, data) => send(res, status, TYPES[".json"], JSON.stringify(data));

/** A file under `root`, or null if the path points anywhere else. */
function inside(root, path) {
  const full = normalize(join(root, path));
  return full.startsWith(root + sep) && existsSync(full) && statSync(full).isFile() ? full : null;
}
const serveFile = (res, path) =>
  send(res, 200, TYPES[extname(path).toLowerCase()] ?? "application/octet-stream", readFileSync(path));

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    need(size <= MAX_UPLOAD, "That is larger than 15 MB.", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  try {
    // refuse other host names, so a web page cannot reach this through DNS tricks
    need([`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host), "wrong host", 403);
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = decodeURIComponent(url.pathname);
    const q = Object.fromEntries(url.searchParams);

    if (path === "/studio" || path === "/studio/") return serveFile(res, UI);
    if (path.startsWith("/studio/api/")) {
      const name = path.slice("/studio/api/".length);
      // other sites cannot send this header without permission we never give
      need(req.method === "GET" || req.headers["x-studio"] === "1", "forbidden", 403);
      const handler = api[`${req.method} ${name}`];
      need(handler, "no such call", 404);
      let body;
      if (name === "image" && req.method === "POST") body = await readBody(req);
      else if (req.method !== "GET") body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      return json(res, 200, await handler(q, body));
    }
    if (path.startsWith("/studio/lib/")) {
      const name = path.slice("/studio/lib/".length);
      const file = Object.hasOwn(LIBS, name) ? LIBS[name] : name.startsWith("fonts/") ? inside(join(KATEX, "fonts"), name.slice(6)) : null;
      need(file && existsSync(file), "no such file (run npm install)", 404);
      return serveFile(res, file);
    }
    // images while the editor shows them, straight from the post folder
    if (path.startsWith("/studio/img/")) {
      const [slug, name] = path.slice("/studio/img/".length).split("/");
      const file = inside(join(postDir(slug), "images"), name ?? "");
      need(file, "no such image", 404);
      return serveFile(res, file);
    }

    /* the preview: the built blog, fed from .preview/ */
    if (path === "/api/profile") return serveFile(res, join(REPO, "profile.json"));
    if (path === "/api/blog") return serveFile(res, join(PREVIEW, "gen", "blog-index.json"));
    if (path.startsWith("/api/blog/")) {
      const file = inside(join(PREVIEW, "gen", "blog"), `${path.slice("/api/blog/".length)}.json`);
      need(file, "no such post", 404);
      return serveFile(res, file);
    }
    if (path.startsWith("/blog-assets/")) {
      const file = inside(join(PREVIEW, "assets"), path.slice("/blog-assets/".length));
      need(file, "no such asset", 404);
      return serveFile(res, file);
    }
    return serveFile(res, inside(SITE, path) ?? join(SITE, "index.html"));
  } catch (e) {
    json(res, e.status ?? 500, { error: e.message });
  }
});

/* ------------------------------------------------------------------- start */

console.log("Blog studio: getting ready (the first run compiles the generator)…");
const compiled = cargo(["build", "--release", "--quiet", "--manifest-path", "backend/Cargo.toml", "--bin", "bloggen"]);
if (!compiled.ok) {
  console.error(compiled.output);
  process.exit(1);
}
// Vite fails on Windows when the drive letter is typed in another case than the disk's
const frontend = realpathSync.native(join(REPO, "frontend"));
const vite = spawnSync(
  process.execPath,
  [join(frontend, "node_modules", "vite", "bin", "vite.js"), "build", "--outDir", SITE, "--emptyOutDir", "--logLevel", "warn"],
  { cwd: frontend, stdio: "inherit" },
);
if (vite.status !== 0) {
  console.error("Could not build the preview. Run `npm run setup` first.");
  process.exit(1);
}
const first = buildPreview();
if (!first.ok) console.warn("warn:", first.error);

server.listen(PORT, "127.0.0.1", () => {
  const address = `http://localhost:${PORT}/studio`;
  console.log(`\nWrite at  ${address}\nStop with Ctrl+C\n`);
  if (process.argv.includes("--no-open")) return;
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", "", address]]
    : process.platform === "darwin" ? ["open", [address]]
    : ["xdg-open", [address]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
});
server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is busy — is the studio already open? (or set STUDIO_PORT)` : e.message);
  process.exit(1);
});
