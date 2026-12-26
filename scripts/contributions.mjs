// The Open Source page: `npm run oss:sync` and `npm run oss:build`.
//
//   sync   (merged and open ones only) refreshes content/contributions/list.json from the RTEMS GitLab: title, state,
//          dates, who merged it, linked issues. `area`, `summary`, `insight` and `partOf` (the main
//          merge request a docs, tools or release change belongs to) are written by hand and
//          never touched, and neither are entries from elsewhere, like the LLVM report. New merge requests are added with an empty summary.
//   build  turns content/contributions/insights/*.md into plain pages in
//          frontend/public/insights/. They are committed, like the blog output.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LIST = join(ROOT, "content", "contributions", "list.json");
const NOTES = join(ROOT, "content", "contributions", "insights");
const OUT = join(ROOT, "frontend", "public", "insights");

const GITLAB = "https://gitlab.rtems.org";
const AUTHOR = "D3athSkulll";
/** Personal tracking pages, not contributions. */
const SKIP = /^rtems\/programs\/gsoc!/;

/**
 * The issues a merge request is about. GitLab only lists the ones it closes, so "Updates #170"
 * is added, and issues that only appear in an old commit on the branch are left out.
 */
async function issuesOf(mr) {
  const closes = await api(`projects/${mr.project_id}/merge_requests/${mr.iid}/closes_issues`);
  const text = mr.description ?? "";
  const named = closes.filter((i) => new RegExp(`#${i.iid}\\b`).test(text));
  const project = mr.web_url.split("/-/")[0];
  const updates = [...text.matchAll(/^Updates:? #(\d+)/gim)].map(([, n]) => ({
    label: `#${n}`,
    url: `${project}/-/work_items/${n}`,
  }));
  return [...(named.length ? named : closes).map((i) => ({ label: `#${i.iid}`, url: i.web_url })), ...updates];
}

const readList = () => (existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")) : []);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path) {
  const res = await fetch(`${GITLAB}/api/v4/${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function sync() {
  const old = new Map(readList().map((c) => [c.ref, c]));
  const found = [];
  for (let page = 1; ; page++) {
    const batch = await api(
      `merge_requests?scope=all&state=all&author_username=${AUTHOR}&per_page=100&page=${page}`,
    );
    found.push(...batch);
    if (batch.length < 100) break;
  }
  // an empty answer means something is wrong, not that the work is gone
  if (!found.length) throw new Error("GitLab returned no merge requests; list.json left as it was");

  for (const mr of found) {
    const ref = mr.references.full;
    if (SKIP.test(ref)) continue;
    // only merged work and work in review is shown
    if (mr.state === "closed") {
      old.delete(ref);
      continue;
    }
    const before = old.get(ref);
    old.set(ref, {
      ref,
      project: "RTEMS",
      title: mr.title,
      url: mr.web_url,
      state: mr.state === "opened" ? "open" : mr.state,
      opened: mr.created_at.slice(0, 10),
      ...(mr.merged_at && { merged: mr.merged_at.slice(0, 10) }),
      ...(mr.merged_by && { mergedBy: mr.merged_by.name }),
      issues: await issuesOf(mr),
      area: before?.area ?? "",
      summary: before?.summary ?? "",
      ...(before?.insight && { insight: before.insight }),
      ...(before?.partOf && { partOf: before.partOf }),
    });
    await pause(150);
  }
  const list = [...old.values()].sort((a, b) => b.opened.localeCompare(a.opened) || b.ref.localeCompare(a.ref));
  writeFileSync(LIST, JSON.stringify(list, null, 2) + "\n");
  const blank = list.filter((c) => !c.summary);
  console.log(`oss: ${list.length} contributions in list.json`);
  if (blank.length) console.log(`oss: no summary yet for ${blank.map((c) => c.ref).join(", ")}`);
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const marked = new Marked({
  renderer: {
    code({ text, lang }) {
      if (lang !== "diff") return `<pre><code>${esc(text)}</code></pre>\n`;
      const lines = text.split("\n").map((l) => {
        const tag = l[0] === "+" ? "ins" : l[0] === "-" ? "del" : null;
        return tag ? `<${tag}>${esc(l)}</${tag}>` : esc(l);
      });
      return `<pre><code>${lines.join("\n")}</code></pre>\n`;
    },
    table(token) {
      const row = (cells, tag) =>
        `<tr>${cells.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join("")}</tr>`;
      const body = token.rows.map((r) => row(r, "td")).join("\n");
      return `<div class="scroll"><table>\n${row(token.header, "th")}\n${body}\n</table></div>\n`;
    },
  },
});

const CSS = `
:root { color-scheme: light }
body { margin: 0 auto; max-width: 46rem; padding: 1.25rem 1rem 4rem; background: #fff; color: #111;
  font: 1.0625rem/1.65 Georgia, "Times New Roman", serif; overflow-wrap: break-word }
h1 { font-size: 1.7rem; line-height: 1.25; margin: 1.5rem 0 .5rem }
h2 { font-size: 1.25rem; margin: 2.25rem 0 .5rem }
h3 { font-size: 1.05rem; margin: 1.5rem 0 .25rem }
a { color: #00e } a:visited { color: #551a8b }
hr { border: 0; border-top: 1px solid #bbb }
code, pre { font-family: ui-monospace, Consolas, "Liberation Mono", monospace; font-size: .86em }
code { background: #f3f3f3; padding: .1em .25em }
pre { background: #f7f7f7; border: 1px solid #ddd; padding: .75rem; overflow-x: auto; line-height: 1.45; tab-size: 4 }
pre code { background: none; padding: 0; font-size: 1em }
ins, del { text-decoration: none } ins { color: #05600f } del { color: #a40000 }
.scroll { overflow-x: auto }
table { border-collapse: collapse; font-size: .95rem }
th, td { border: 1px solid #bbb; padding: .3rem .55rem; text-align: left; vertical-align: top; overflow-wrap: normal }
.facts td { overflow-wrap: anywhere }
.facts th { white-space: nowrap; font-weight: 600; background: #f7f7f7 }
`;

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const day = (s) => DAY.format(new Date(s));
const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`;

/** Drops headings with nothing under them, so an unwritten section never shows. */
function dropEmpty(md, file) {
  const parts = md.replace(/<!--[\s\S]*?-->/g, "").split(/^(?=## )/m);
  return parts
    .filter((p) => {
      const empty = p.startsWith("## ") && !p.replace(/^## .*\n?/, "").trim();
      if (empty) console.log(`oss: ${file}: "${p.trim().slice(3)}" is empty, left out`);
      return !empty;
    })
    .join("");
}

function build() {
  const list = readList();
  const files = readdirSync(NOTES).filter((f) => f.endsWith(".md"));
  for (const c of list) {
    if (!c.partOf && !c.insight) console.log(`oss: ${c.ref} has no insight page yet`);
    if (c.partOf && !list.some((x) => x.ref === c.partOf)) throw new Error(`${c.ref}: unknown partOf ${c.partOf}`);
    if (c.insight && !files.includes(`${c.insight}.md`)) throw new Error(`${c.ref}: no insights/${c.insight}.md`);
  }
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const file of files) {
    const slug = file.slice(0, -3);
    const c = list.find((x) => x.insight === slug);
    if (!c) throw new Error(`insights/${file}: nothing in list.json has "insight": "${slug}"`);
    const md = readFileSync(join(NOTES, file), "utf8").replace(/\r\n/g, "\n");
    const title = /^# (.+)$/m.exec(md)?.[1];
    if (!title) throw new Error(`insights/${file}: needs a "# Title" line`);
    const report = c.kind === "investigation";
    const status = report ? "Reported, still open" : { merged: "Merged", open: "In review" }[c.state];
    const issues = (x) => x.issues.map((i) => link(i.url, i.label)).join(", ");
    const parts = list.filter((x) => x.partOf === c.ref);
    const facts = [
      ["Project", esc(`${c.project}, ${c.area}`)],
      ["Status", esc(status) + (c.merged ? ` on ${day(c.merged)}` : "") + (c.mergedBy ? ` by ${esc(c.mergedBy)}` : "")],
      ...(c.merged ? [] : [[report ? "Reported" : "Opened", day(c.opened)]]),
      [report ? "Report" : "Merge request", link(c.url, c.ref.match(/[!#]\d+$/)[0])],
      ...(c.issues.length ? [[report ? "Found in" : "Issue", issues(c)]] : []),
      ...(parts.length
        ? [
            [
              "Related changes",
              parts
                .map((p) => `${link(p.url, p.ref.split("/").pop())}${p.issues.length ? ` (issue ${issues(p)})` : ""}: ${esc(p.summary)}`)
                .join("<br>"),
            ],
          ]
        : []),
    ];
    const body = marked.parse(dropEmpty(md.replace(/^# .+\n/m, ""), file));
    // the same rule as slugOf() in frontend/src/OpenSource.tsx
    const org = c.project.toLowerCase().replace(/ and /g, " ").replace(/[^a-z0-9]+/g, "-");
    const nav = `<a href="/open-source/${org}">&larr; All ${esc(c.project)} contributions</a>`;
    writeFileSync(
      join(OUT, `${slug}.html`),
      `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Shivam Deolankar</title>
<meta name="description" content="${esc(c.summary)}">
<link rel="icon" href="/favicon.ico">
<style>${CSS}</style>
</head>
<body>
<nav>${nav}</nav>
<main>
<h1>${marked.parseInline(title)}</h1>
<div class="scroll"><table class="facts">
${facts.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("\n")}
</table></div>
${body}</main>
<hr>
<nav>${nav}</nav>
</body>
</html>
`,
    );
  }
  console.log(`oss: ${files.length} insight page(s) in frontend/public/insights/`);
}

const cmd = process.argv[2];
if (cmd === "sync") await sync();
else if (cmd === "build") build();
else {
  console.error("usage: node scripts/contributions.mjs sync|build");
  process.exit(1);
}
