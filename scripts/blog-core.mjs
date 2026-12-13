// What the blog CLI (blog.mjs) and the writing studio (studio/server.mjs) share.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { basename, dirname, extname, join } from "node:path";

export const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Where content/ lives; normally the repo itself. */
export const ROOT = process.env.CONTENT_ROOT || REPO;
export const BLOG_DIR = join(ROOT, "content", "blog");
export const KINDS = ["articles", "projects"];
/** Same markers the generator splits pages on. */
export const PAGE_BREAKS = ["<!-- pagebreak -->", "<!--pagebreak-->", "+++"];

export const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

/** Every post folder as { dir, name, kind }. */
export const postDirs = () =>
  KINDS.flatMap((kind) => {
    const root = join(BLOG_DIR, kind);
    if (!isDir(root)) return [];
    return readdirSync(root)
      .map((name) => ({ dir: join(root, name), name, kind }))
      .filter((p) => isDir(p.dir));
  });

/** index.md plus, for projects, the chapter files. */
export const markdownFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort((a, b) => (a === "index.md" ? -1 : b === "index.md" ? 1 : a.localeCompare(b)));

export const slugify = (s) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Local date as YYYY-MM-DD (toISOString would give yesterday early in the morning). */
export function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function parseFrontMatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: md };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = line.match(/^(\w+):\s*(.*)$/);
    if (!mm) continue;
    let v = mm[2].trim();
    if (v.startsWith("[") && v.endsWith("]"))
      v = v.slice(1, -1).split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    else v = v.replace(/^["']|["']$/g, "");
    data[mm[1]] = v;
  }
  return { data, body: m[2] };
}

/** Set front-matter keys, keeping every other line as it was. */
export function setFrontMatter(md, changes) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const lines = m ? m[1].split(/\r?\n/) : [];
  for (const [key, value] of Object.entries(changes)) {
    const text = Array.isArray(value) ? `[${value.join(", ")}]` : String(value);
    // one line per key, whatever was typed
    const line = `${key}: ${text.replace(/[\r\n]+/g, " ").trim()}`.trimEnd();
    const at = lines.findIndex((l) => l.startsWith(`${key}:`));
    if (at >= 0) lines[at] = line;
    else lines.push(line);
  }
  const body = m ? md.slice(m[0].length) : md;
  const nl = md.includes("\r\n") ? "\r\n" : "\n";
  return ["---", ...lines, "---", ""].join(nl) + body;
}

export function findPostDir(slug) {
  if (!slug) return null;
  const all = postDirs();
  const hit =
    all.find((p) => p.name === slug || p.name.replace(/^\d{4}-\d{2}-\d{2}-/, "") === slug) ??
    all.find((p) => {
      const idx = join(p.dir, "index.md");
      return existsSync(idx) && parseFrontMatter(readFileSync(idx, "utf8")).data.slug === slug;
    });
  return hit?.dir ?? null;
}

/** All posts, newest first: [{ slug, dir, name, kind, data }]. */
export function listPosts() {
  const posts = [];
  for (const { dir, name, kind } of postDirs()) {
    const idx = join(dir, "index.md");
    if (!existsSync(idx)) continue;
    const { data } = parseFrontMatter(readFileSync(idx, "utf8"));
    posts.push({ slug: data.slug || name, dir, name, kind, data });
  }
  return posts.sort((a, b) => String(b.data.date).localeCompare(String(a.data.date)));
}

/** A new draft. Returns { slug, dir }. */
export function createPost(title, project = false, body = "") {
  const slug = slugify(title || "");
  if (!slug) throw new Error("give the post a title with some letters or numbers in it");
  const dir = join(BLOG_DIR, project ? "projects" : "articles", `${today()}-${slug}`);
  if (findPostDir(slug) || existsSync(dir)) throw new Error(`already exists: ${slug}`);
  mkdirSync(join(dir, "images"), { recursive: true });
  writeFileSync(join(dir, "images", ".gitkeep"), "");
  writeFileSync(
    join(dir, "index.md"),
    `---\ntitle: ${title.replace(/[\r\n]+/g, " ").trim()}\ndate: ${today()}\nslug: ${slug}\nsummary: One-line summary for the index.\ntags: []\ncover:\ndraft: true\n---\n\n${body}`,
  );
  return { slug, dir };
}

/** 01-name.md is a top-level chapter, 01.1-name.md sits under chapter 01. Returns the file name. */
export function addChapter(slug, title, under, body) {
  const dir = findPostDir(slug);
  if (!dir) throw new Error(`no post for slug: ${slug}`);
  if (!dir.includes(join("blog", "projects"))) throw new Error("only projects have chapters");
  const name = slugify(title || "");
  if (!name) throw new Error("give the chapter a title with some letters or numbers in it");
  const numbers = markdownFiles(dir)
    .map((f) => f.match(/^([\d.]+)-/)?.[1])
    .filter(Boolean);
  const prefix = under ? `${String(under).padStart(2, "0")}.` : "";
  if (under && !numbers.includes(prefix.slice(0, -1)))
    throw new Error(`no chapter numbered ${prefix.slice(0, -1)}`);
  const siblings = numbers
    .filter((n) => n.startsWith(prefix) && !n.slice(prefix.length).includes("."))
    .map((n) => Number(n.slice(prefix.length)));
  const next = Math.max(0, ...siblings) + 1;
  const number = prefix + (under ? next : String(next).padStart(2, "0"));
  const file = `${number}-${name}.md`;
  writeFileSync(join(dir, file), `---\ntitle: ${title}\n---\n\n${body ?? `## ${title}\n\n`}`);
  return file;
}

export const IMAGE_TYPES = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".avif"];

/** Save bytes into the post's images/ under a safe, unused name. */
export function addImage(dir, name, bytes) {
  const ext = extname(name).toLowerCase();
  if (!IMAGE_TYPES.includes(ext)) throw new Error(`not an image type the blog takes: ${ext || name}`);
  const stem = slugify(basename(name, extname(name))) || "image";
  mkdirSync(join(dir, "images"), { recursive: true });
  let file = stem + ext;
  for (let n = 2; existsSync(join(dir, "images", file)); n++) {
    if (readFileSync(join(dir, "images", file)).equals(bytes)) return file;
    file = `${stem}-${n}${ext}`;
  }
  writeFileSync(join(dir, "images", file), bytes);
  return file;
}

/** Run cargo for the generator; returns { ok, output }. */
export function cargo(args, env = {}) {
  const r = spawnSync("cargo", args, {
    cwd: REPO,
    env: { ...process.env, CONTENT_ROOT: ROOT, ...env },
    encoding: "utf8",
  });
  return { ok: r.status === 0, output: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error?.message ?? ""}` };
}
