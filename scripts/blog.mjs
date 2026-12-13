#!/usr/bin/env node
// Dependency-free blog authoring CLI.
//
// Writing is easiest in the browser editor (paste images, live preview):
//   npm run write
//
// Run with no arguments for an interactive menu:
//   npm run blog
//
// Or use it as a plain command:
//   node scripts/blog.mjs new "Post Title"              # an article
//   node scripts/blog.mjs new "Project Name" --project  # a project (chapters)
//   node scripts/blog.mjs add-chapter <slug> "Title" [--under <number>]
//
// Posts live in content/blog/articles/ and content/blog/projects/.
//   node scripts/blog.mjs list
//   node scripts/blog.mjs edit <slug>
//   node scripts/blog.mjs publish <slug>        # clears draft:
//   node scripts/blog.mjs unpublish <slug>      # sets draft: true
//   node scripts/blog.mjs add-image <slug> <path> [--cover]
//   node scripts/blog.mjs rm-image <slug> <image-name>
//   node scripts/blog.mjs rm <slug>
//   node scripts/blog.mjs check
//
// Every mutating command regenerates the static blog JSON (.gen/) with published
// posts only; drafts are previewed in the editor. Pass --no-gen to skip.
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import * as readline from "node:readline/promises";
import { join, basename } from "node:path";
import {
  BLOG_DIR, KINDS, REPO, ROOT, isDir, postDirs, markdownFiles, parseFrontMatter, setFrontMatter,
  findPostDir, listPosts, createPost, addChapter, addImage, cargo,
} from "./blog-core.mjs";

const NO_GEN = process.argv.includes("--no-gen");

/** Rebuild .gen/ (published posts only; the studio previews drafts). Best-effort. */
function regen() {
  if (NO_GEN || !existsSync(join(REPO, "backend", "Cargo.toml"))) return;
  process.stdout.write("regenerating blog JSON… ");
  const r = cargo(["run", "--quiet", "--manifest-path", "backend/Cargo.toml", "--bin", "bloggen"]);
  console.log(r.ok ? "ok" : `(skipped — run \`npm run bloggen\` manually)\n${r.output}`);
}

/** Open the writing page in the browser; runs until Ctrl+C. */
function write() {
  spawnSync(process.execPath, [join(REPO, "scripts", "studio", "server.mjs")], {
    stdio: "inherit",
    env: { ...process.env, CONTENT_ROOT: ROOT },
  });
}

function openEditor(file) {
  const ed = process.env.EDITOR || process.env.VISUAL || (process.platform === "win32" ? "notepad" : "nano");
  const r = spawnSync(ed, [file], { stdio: "inherit" });
  if (r.error) console.log(`open it yourself: ${file}`);
}

function setDraft(slug, draft) {
  const dir = findPostDir(slug);
  if (!dir) throw new Error(`no post for slug: ${slug}`);
  const idx = join(dir, "index.md");
  writeFileSync(idx, setFrontMatter(readFileSync(idx, "utf8"), { draft }));
  console.log(`${slug}: draft = ${draft}`);
}

function cmdNew(title, project = false) {
  if (!title) throw new Error('usage: blog.mjs new "Post Title"');
  const { dir } = createPost(title, project, "Write your post here, or run `npm run write` for the editor.\n");
  console.log("created", dir);
  return join(dir, "index.md");
}

function cmdAddChapter(slug, title, under) {
  if (!title) throw new Error('usage: blog.mjs add-chapter <slug> "Title" [--under <number>]');
  console.log("created", join(findPostDir(slug) ?? "", addChapter(slug, title, under)));
}

function cmdAddImage(slug, src, cover) {
  const dir = findPostDir(slug);
  if (!dir) throw new Error(`no post for slug: ${slug}`);
  if (!src || !existsSync(src)) throw new Error(`file not found: ${src}`);
  const name = addImage(dir, basename(src), readFileSync(src));
  console.log("added", `images/${name}`);
  if (cover) {
    const index = join(dir, "index.md");
    writeFileSync(index, setFrontMatter(readFileSync(index, "utf8"), { cover: `./images/${name}` }));
    console.log("set as cover");
  }
}

function cmdRmImage(slug, name) {
  const dir = findPostDir(slug);
  if (!dir) throw new Error(`no post for slug: ${slug}`);
  const target = join(dir, "images", name);
  if (!existsSync(target)) throw new Error(`no such image: ${name}`);
  const md = readFileSync(join(dir, "index.md"), "utf8");
  if (md.includes(name))
    console.warn(`warning: ${name} is still referenced in index.md`);
  rmSync(target);
  console.log("removed", `images/${name}`);
}

function cmdRm(slug) {
  const dir = findPostDir(slug);
  if (!dir) throw new Error(`no post for slug: ${slug}`);
  rmSync(dir, { recursive: true, force: true });
  console.log("removed", dir);
}

function cmdList() {
  const posts = listPosts();
  if (!posts.length) return console.log("no posts yet — `npm run blog` then [n]ew");
  for (const [i, p] of posts.entries()) {
    const flag = String(p.data.draft) === "true" ? "  \x1b[33m[draft]\x1b[0m" : "";
    console.log(`  ${String(i + 1).padStart(2)}) ${p.slug.padEnd(34)} ${p.kind.slice(0, -1).padEnd(8)} ${p.data.date}${flag}`);
  }
}

function cmdCheck() {
  const errors = [];
  const warnings = [];
  if (!existsSync(BLOG_DIR)) {
    console.log("no content/blog yet — ok");
    return;
  }
  for (const name of readdirSync(BLOG_DIR))
    if (!KINDS.includes(name) && isDir(join(BLOG_DIR, name)))
      errors.push(`${name}: move it into content/blog/articles/ or content/blog/projects/`);

  const slugs = new Set();
  for (const { dir, name, kind } of postDirs()) {
    const idx = join(dir, "index.md");
    if (!existsSync(idx)) { errors.push(`${name}: missing index.md`); continue; }
    const { data } = parseFrontMatter(readFileSync(idx, "utf8"));
    for (const f of ["title", "date", "slug", "summary"])
      if (!data[f]) errors.push(`${name}: front-matter '${f}' missing`);
    if (data.date && Number.isNaN(Date.parse(data.date)))
      errors.push(`${name}: date '${data.date}' does not parse`);
    if (data.slug && slugs.has(data.slug)) errors.push(`${name}: slug '${data.slug}' is used twice`);
    slugs.add(data.slug);

    const imgDir = join(dir, "images");
    const files = existsSync(imgDir)
      ? readdirSync(imgDir).filter((f) => f !== ".gitkeep")
      : [];
    if (data.cover && !files.includes(basename(data.cover)))
      errors.push(`${name}: cover '${basename(data.cover)}' not in images/`);

    const pages = markdownFiles(dir);
    if (kind === "articles" && pages.length > 1)
      warnings.push(`${name}: only index.md is shown for articles`);
    const refs = new Set();
    for (const file of pages) {
      // code samples may mention paths that are not real references
      const md = readFileSync(join(dir, file), "utf8").replace(/```[\s\S]*?```|`[^`\n]*`/g, "");
      for (const m of md.matchAll(/(?:\]\(|src=["'])(?:\.\/)?images\/([^)"'\s]+)/g)) refs.add(m[1]);
      for (const m of md.matchAll(/\]\((?:\.\/)?([\w.-]+\.md)(?:#[^)]*)?\)/g))
        if (!pages.includes(m[1])) errors.push(`${name}/${file}: link to missing '${m[1]}'`);
    }
    for (const r of refs)
      if (!files.includes(r)) errors.push(`${name}: image ref '${r}' missing`);
    for (const f of files)
      if (!refs.has(f) && basename(data.cover || "") !== f)
        warnings.push(`${name}: orphan image '${f}' (not referenced)`);
  }
  for (const w of warnings) console.warn("warn:", w);
  if (errors.length) {
    for (const e of errors) console.error("error:", e);
    process.exit(1);
  }
  console.log("blog content OK");
}

/* ------------------------------------------------------------ interactive menu */

async function menu() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("\n\x1b[36mBLOG\x1b[0m — content/blog\n");
  for (;;) {
    const posts = listPosts();
    console.log();
    cmdList();
    console.log(
      "\n  \x1b[2m[w]rite (browser editor)   [n]ew   [e]dit <#>   [d]elete <#>   [p]ublish <#>   [u]npublish <#>   [c]heck   [q]uit\x1b[0m",
    );
    const raw = (await rl.question("\n> ")).trim();
    if (!raw) continue;
    const [op, arg] = raw.split(/\s+/);
    const pick = () => {
      const n = Number(arg);
      if (!n || n < 1 || n > posts.length) { console.log("  ? give a row number"); return null; }
      return posts[n - 1];
    };
    try {
      if (op === "q" || op === "quit") break;
      else if (op === "w" || op === "write") { rl.close(); return write(); }
      else if (op === "n" || op === "new") {
        const title = (await rl.question("  title: ")).trim();
        if (!title) { console.log("  (cancelled)"); continue; }
        const project = (await rl.question("  [a]rticle or [p]roject? [a] ")).trim().toLowerCase().startsWith("p");
        const file = cmdNew(title, project);
        if ((await rl.question("  open in editor? [Y/n] ")).trim().toLowerCase() !== "n") openEditor(file);
        regen();
      } else if (op === "e" || op === "edit") {
        const p = pick(); if (!p) continue;
        openEditor(join(p.dir, "index.md"));
        regen();
      } else if (op === "d" || op === "delete" || op === "rm") {
        const p = pick(); if (!p) continue;
        if ((await rl.question(`  delete "${p.slug}" and its images? [y/N] `)).trim().toLowerCase() === "y") {
          cmdRm(p.slug);
          regen();
        }
      } else if (op === "p" || op === "publish") {
        const p = pick(); if (!p) continue;
        setDraft(p.slug, false); regen();
      } else if (op === "u" || op === "unpublish") {
        const p = pick(); if (!p) continue;
        setDraft(p.slug, true); regen();
      } else if (op === "c" || op === "check") {
        cmdCheck();
      } else {
        console.log("  ? unknown command");
      }
    } catch (e) {
      console.error("  error:", e.message);
    }
  }
  rl.close();
}

/* ------------------------------------------------------------------ dispatch */

const argv = process.argv.slice(2).filter((a) => a !== "--no-gen");
const [cmd, ...args] = argv;
const flags = new Set(args.filter((a) => a.startsWith("--")));
const pos = args.filter((a) => !a.startsWith("--"));

try {
  switch (cmd) {
    case "write": case "studio":
      write();
      break;
    case undefined:
    case "menu":
      await menu();
      break;
    case "list": case "ls":
      cmdList();
      break;
    case "new":
      cmdNew(pos.join(" "), flags.has("--project"));
      regen();
      break;
    case "edit":
      if (!pos[0]) throw new Error("usage: blog.mjs edit <slug>");
      { const d = findPostDir(pos[0]); if (!d) throw new Error(`no post for slug: ${pos[0]}`); openEditor(join(d, "index.md")); }
      regen();
      break;
    case "publish":
      setDraft(pos[0], false);
      regen();
      break;
    case "unpublish": case "draft":
      setDraft(pos[0], true);
      regen();
      break;
    case "add-chapter": {
      const at = args.indexOf("--under");
      const under = at >= 0 ? args[at + 1] : undefined;
      const rest = args.filter((a, n) => a !== "--under" && (at < 0 || n !== at + 1));
      cmdAddChapter(rest[0], rest.slice(1).join(" "), under);
      regen();
      break;
    }
    case "add-image":
      cmdAddImage(pos[0], pos[1], flags.has("--cover"));
      regen();
      break;
    case "rm-image":
      cmdRmImage(pos[0], pos[1]);
      regen();
      break;
    case "rm": case "delete":
      cmdRm(pos[0]);
      regen();
      break;
    case "check":
      cmdCheck();
      break;
    default:
      console.error("commands: (no args = menu) | write | list | new | add-chapter | edit | publish | unpublish | add-image | rm-image | rm | check");
      process.exit(1);
  }
} catch (e) {
  console.error("error:", e.message);
  process.exit(1);
}
