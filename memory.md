# Project memory: Portfolio

Reference for this repo: setup, architecture, how to change things, and what changed recently.
**Last checked against the code: 2026-12-13.** Update this file whenever files move or behaviour changes.

Contents: [Overview](#1-overview) · [Setup](#2-setup) · [Commands](#3-commands) · [Layout](#4-repo-layout) ·
[Data flow](#5-how-it-works) · [Content](#6-content-profilejson) · [Resumes](#7-resumes) · [Blog](#8-blog) ·
[Themes](#9-themes) · [Space game](#10-space-game) · [How to change X](#11-how-to-change-x) ·
[Deploy](#12-deploy-and-configuration) · [Testing](#13-testing-and-ci) · [Recent changes](#14-recent-changes-2026-12-13) ·
[Open items](#15-open-items-and-gotchas)

---

## 1. Overview
- Shivam's personal portfolio (handle **D3athSkulll**). Three themes (VIM default, RETRO, SPACE) over one data file,
  plus a separate blog area at `/blog` ("D3athSkulll Archives") with its own light/dark look.
- Frontend: React 18, TypeScript ~5.6, Vite 6, Tailwind v4, react-query, react-router 6, lucide icons, tsparticles, KaTeX.
- Backend: Rust 2021 (Axum 0.7, Tokio, pulldown-cmark, lettre). Vercel function uses nodemailer.
- Two ways to run in production: Vercel (static files + one mail function) or one Rust binary / Docker.

## 2. Setup
- Node: `.nvmrc` says v24. Rust: `rust-toolchain.toml` pins `stable-x86_64-pc-windows-gnu` with rustfmt and clippy
  (on Windows this needs MinGW `gcc`).
- First time: `npm run setup`, then `npm run dev`, then open http://localhost:5173.
- `.env` at repo root (git-ignored, secrets; template is `.env.example`): `PUBLIC_SITE_URL`, `PORT` (8080),
  `SMTP_URL`, `CONTACT_TO`, `CONTACT_FROM`. With `SMTP_URL` empty the contact form runs in mock mode.
- Typst is installed on this machine (for compiling resumes). Python is not.
- Line endings: `.gitattributes` sets LF.

## 3. Commands
Run from the repo root unless noted.

| Command | Does |
|---|---|
| `npm run setup` | install root + frontend deps |
| `npm run dev` | sync resumes, bloggen, API :8080 + Vite :5173, watches `content/blog` |
| `npm run build` | sync resumes, validate, blog check, bloggen, vite build, `cargo build --release` |
| `npm start` | run the release binary on :8080 |
| `npm run check` | validate `profile.json` + blog content |
| `npm run doctor` | diagnose Rust toolchain / linker |
| `npm run write` | blog writing studio (section 8) |
| `npm run blog` | interactive blog menu (see section 8) |
| `npm run bloggen` | regenerate blog JSON and assets |
| `npm run oss:sync` | refresh the Open Source list from the RTEMS GitLab, then rebuild the insight pages |
| `npm run oss:build` | rebuild the insight pages only |
| `npm run gen:types` | regenerate `profile.gen.ts` from `model.rs` |
| `npm run lighthouse` | Lighthouse budget (needs a build first) |
| `cd frontend && npm run typecheck` | tsc |
| `cd frontend && npm run e2e` | Playwright smoke tests (build the frontend and blog first) |
| `cargo test --manifest-path backend/Cargo.toml` | backend tests |

## 4. Repo layout
```
profile.json                 all site content (single source of truth)
content/blog/articles/       one folder per article: index.md + images/
content/blog/projects/       one folder per project: index.md + more chapter .md files + images/
content/resumes/             .typ / .ltx sources and PDFs
backend/
  Cargo.toml                 bins: portfolio-backend, bloggen
  src/main.rs                Axum server + contact mail
  src/model.rs               serde types for profile.json (source of TS types)
  src/blog.rs                markdown -> HTML, front matter, pages/chapters, TOC, highlighter
  src/lib.rs                 content root / output dirs
  src/bin/bloggen.rs         static blog generator
frontend/
  index.html                 boot loader + pre-React theme pick
  vite.config.ts             theme-boot plugin, /api and /blog-assets proxy, VITE_STATIC_DATA
  vercel.json                build command, SPA rewrite, cache headers
  playwright.config.ts
  api/contact.ts             Vercel mail function
  scripts/prepare-static.mjs copies data + resumes into public/ (Vercel build)
  e2e/smoke.spec.ts
  public/                    favicon, resume-*.pdf, resume.typ, blog-assets/
  src/
    main.tsx                 React root, QueryClient, ThemeProvider
    App.tsx                  portfolio shell (routes, background) and the lazy blog app
    pages.tsx                every portfolio page component
    blog/                    the whole blog UI, see section 8
    routes.config.ts         nav entries (path, label, file, space name, colour, icon)
    theme.tsx                ThemeProvider, useTheme() -> { theme, def, setTheme, toggle, switching }
    api.ts                   useProfile / useBlogIndex / useBlogPost
    boot.ts                  dismisses the boot loader
    types.ts                 app types; types/profile.gen.ts is generated
    index.css                shared portfolio styles, Tailwind variants
    assets/                  fonts, retro-collage.svg
    components/              Layout, Menu, Section, Accordion, Chip, FilterBar, Icon, PdfViewer
    themes/                  see section 9
scripts/                     dev, build, serve, doctor, blog, validate-profile, lib
.gen/                        generated blog JSON (committed)
Dockerfile, .github/workflows/ci.yml, lighthouserc.json
README.md (user docs), plan.md (build log), prompt.md (original spec),
prompt2.md (later requests, including a self-hosted homelab plan; no homelab files exist in the repo)
```

## 5. How it works
- The app fetches `/api/profile`, `/api/blog`, `/api/blog/:slug`. When built with `VITE_STATIC_DATA=true`
  (Vercel) it fetches `/profile.json`, `/blog-index.json`, `/blog/<slug>.json` instead. `prepare-static.mjs`
  parses `profile.json` and fails the build if it is not valid JSON (a trailing comma once broke the live site).
- Axum: `/api/health`, `/api/profile` (re-reads the file each request), `/api/blog[/:slug]` (from `.gen/`),
  `POST /api/contact`, `/blog-assets` and `/assets` (cached 1 year), SPA fallback from `frontend/dist`.
- Contact form (`ContactForm` in `pages.tsx`): posts `{name, email, message}`. Server needs a name, an email
  with `@` (max 254) and a message of 5+ chars. Replies 202 (sent or mock), 422 invalid, 502 mail failure.
  The form says "sent" only for `status: "sent"`; mock and failures offer the email link. `npm run mail:setup` connects Resend
  (API key, test mail, saves `SMTP_URL` in `.env`); Vercel needs the same three variables. The owner did not want a personal
  mailbox connected; sending with no service at all fails because Vercel blocks port 25.
  Mail shows as `<visitor> (via Portfolio)` from `CONTACT_FROM`, with the visitor in Reply-To. Resend without a domain
  only delivers to the address the Resend account was made with (now `d3athskulll.work@gmail.com`).
  Bot guard (400): a hidden `website` field must be empty and `elapsed` (ms since the form opened) at least 2000.
  Message limit 5000. The same rules live in `main.rs` and `api/contact.ts`, so change both. Only `api/contact.ts` also
  checks that the address can exist (`canReceiveMail`: mail records of the domain, Gmail name rules, common typos);
  it answers 422 with `field: "email"`. DNS trouble lets the message through.
- Google sign-in (`components/GoogleSignIn.tsx`, checked with `jose` in `api/contact.ts`) is on when `VITE_GOOGLE_CLIENT_ID`
  is set (in Vercel, type "Config"; public, the client secret is not used). Gmail senders must sign in with that account (401 `field: "signIn"`); other addresses still go
  through and the mail says "Address not confirmed". The Rust server doesn't have it.
- Loading on slow connections: `index.html` requests the page's data (`__EARLY__`, used by `api.ts`) and the blog's code before
  the app loads; `earlyLoad` in `vite.config.ts` fills in the file names and stops the stylesheet from holding up the loading
  screen (`boot.ts` waits for it). The frame shows at once and pages show grey bars until their data is there.
  On Vercel a project arrives as `<slug>.outline.json` plus one `<slug>/<chapter>.json` per chapter (`prepare-static.mjs`,
  `useProject` / `useChapter`; the next chapter is fetched ahead); search fetches the full `<slug>.json`. Blog pictures are lazy.
- Boot: the inline script in `index.html` picks the theme (`?theme=`, then `localStorage.theme`, then `vim`),
  sets `data-theme` and `data-base`, and colours the loader. `Layout` removes it when data arrives (6s fallback).

## 6. Content (`profile.json`)
- Keys: `meta`, `profile` (name, role, location, summary, contact), `education`, `experience`, `projects`,
  `achievements`, `positions`, `testScores`, `likes`, `skills`, `designs`, `resume`.
- Dates are `YYYY-MM`. **Leave out `to`** on experience/projects to show "Present" (education still needs `to`).
- Lists sort newest first; entries without `to` come first.
- `type` (string or array) sets project categories. `"Collaboration"` moves a project to `/collaborations`.
- `tags` drive the filters on `/experience`.
- `positions`, `testScores`, `likes` take a string or `{ title, date?, scores?, bullets[] }` (`date` is "YYYY-MM").
- Skill groups have `roles`; filter buttons are `SKILL_ROLES` in `pages.tsx`; the "Rust" group is hidden
  until that filter is picked.
- Link `icon` values: github, gitlab, linkedin, envelope, mail, phone, globe, code, google-drive.
- Shape changes need: `model.rs`, `npm run gen:types`, `scripts/validate-profile.mjs`, `pages.tsx`.

## 7. Resumes
| File in `content/resumes/` | Role |
|---|---|
| `Shivam_CV.typ` | full CV, main source for site content |
| `Shivam_Resume_SDE.typ` | one-page SDE version (not yet tracked by git) |
| `Shivam_Resume.typ` | source offered as "Typst source" on the site |
| `Shivam_Resume.ltx` | LaTeX port |
| `Shivam_Resume_Enhanced.typ` | another variant |

- In each `.typ`, edit only the `resume_data` block at the top; rendering logic is below it.
- `syncResumes()` (`scripts/lib.mjs`) copies `Shivam_Resume_SDE.pdf`, `Shivam_Resume_Embedded.pdf` and
  `Shivam_Resume.typ` to `frontend/public/` (as `resume-sde.pdf`, `resume-embedded.pdf`, `resume.typ`) when newer.
- The buttons come from `profile.json` → `resume`. SDE and Embedded open `components/PdfViewer.tsx` (full screen,
  clickable PDF links). It opens with the whole page fitted; zoom by pinch, trackpad, Ctrl + wheel or buttons. It shows `/resume-<role in lowercase>.pdf`, so a new role also needs a line in
  `syncResumes()`. "Download from GitHub" uses the `href` in `profile.json`. Typst/LaTeX buttons go straight to GitHub.
- The open resume is in the address (`/resume?view=sde`), so Back closes it. pdf.js (`pdfjs-dist`, legacy build
  for older phones) loads only when a resume is opened. An iframe was avoided: phones often don't show PDFs in one.

## 8. Blog
**Content**
- Articles: `content/blog/articles/<YYYY-MM-DD>-<slug>/index.md` + `images/`.
- Projects: `content/blog/projects/<date-slug>/`. `index.md` is the first chapter; each other `*.md` is a
  chapter, ordered by file name. `02-x.md` is top level, `02.1-y.md` nests under it. Page breaks also split
  chapters. `[text](./02-x.md)` links between chapters.
- Front matter: `title`, `date`, `slug`, `summary` (required), `tags: [a, b]`, `cover`, `draft`.
  Slugs must be unique across both folders.
- Page break: a line with only `<!-- pagebreak -->` or `+++`. Images: `./images/<file>`.
  Callouts `> [!NOTE]` / `[!WARNING]` and task lists work.
- Formulas are LaTeX: `$inline$` and `$$display$$` (write `\$` for a literal dollar). `bloggen` marks them up
  (`ENABLE_MATH` in `blog.rs`); `blog/Prose.tsx` typesets them with KaTeX, loaded only on pages that have math.
  Long display formulas scroll sideways. After editing posts run `npm run bloggen` from the root.
- `bloggen` writes `.gen/` and hashed images into `frontend/public/blog-assets/<slug>/`. Commit both,
  because Vercel does not run Rust. `--dev` includes drafts.
- CLI: `npm run blog` (menu), `blog:new "Title"` (add `-- --project` for a project),
  `blog:add-chapter <slug> "Title" [-- --under <n>]`, `blog:list`, `blog:edit|publish|unpublish|rm <slug>`,
  `blog:add-image <slug> <path> [--cover]`, `blog:rm-image <slug> <name>`, `blog:check`.
- Current: articles finding-my-ikigai, race-to-break, i-do-remember; projects band-attention, backend-from-first-principles, black-box-for-a-spacecraft.
- Project sidebar shows only the part of a chapter title before the first ": " and no automatic numbers: numbers are
  typed into the titles (backend-from-first-principles: `13.1 …`, appendix `A.1`; file names carry the same numbers).
- A picture with a title, `![alt](./images/x.svg "Label")`, alone in its paragraph becomes a button with that label; the
  picture opens under it on click and is not downloaded before. Neighbours share one row (a stack on phones). Works in every
  post: `blog/figures.ts`, styles `.b-figs` in `blog/theme.css`. Pictures without a title show as usual.
  On phones the opened picture fits the width and a tap opens it enlarged (`Lightbox.tsx`). Blog text scales with the screen
  (`clamp` on `body` in `blog/theme.css`); check blog changes at 300px.
- A poem is a `<div align="center">` of `<p>` verses with `<br>` lines. Its lines never wrap: `fitPoems` (`Prose.tsx`) and
  `.b-poem` shrink the text to fit the longest line.
- race-to-break has 24 hand-drawn (Excalidraw look) SVGs, 1 to 4 after each paragraph, `01-` to `11a-` (2026-12-26). The owner wants
  technical steps only (no people, legal or timeline pictures), many steps, coloured stage panels, and real branches and
  loops where the flow is not linear. Fonts are embedded in each SVG. Four dark
  "In action" posters (`03c`, `06d`, `07d`, `09c`, `11b`) close the Steam, Denuvo, hypervisor, PS4 and GTA 6 groups. "Edit 1 (26 Dec 2026)" at the end covers the GTA 6 fan ports. The two old PNGs stay in `images/`, unused.
  A diagram written as a plain Markdown
  `.svg` image is boxed and scrolls sideways on phones (`.b-prose p:has(> img[src$=".svg"])` in `blog/theme.css`).
- Gotcha: port 8080 serves `frontend/dist`, which goes stale; rebuild with `cd frontend && npx vite build` (or use `npm run dev`).

**Writing studio** (`npm run write`, or `w` in the `npm run blog` menu). Usage is in README "Writing (the studio)".
`http://localhost:4321/studio` (`STUDIO_PORT`), 127.0.0.1 only; writes need an `x-studio` header and a matching Host.
| File | Holds |
|---|---|
| `scripts/studio/server.mjs` | HTTP API, image upload, publish, preview (builds the real blog into `.preview/`) |
| `scripts/studio/ui.html` | page, toolbar, autosave with changed-on-disk check, Word / Markdown / Preview buttons |
| `scripts/studio/word.js` | Word view: blocks via `marked`, back to markdown via `turndown`; code, formula, image, HTML and page-break "islands"; untouched blocks are written back as they were |
| `scripts/blog-core.mjs` | post and file operations shared with the CLI |

Root dev dependencies `marked`, `turndown`, `turndown-plugin-gfm`; KaTeX comes from `frontend/node_modules`.
Restart the studio after changing `server.mjs`. The preview is built once at start.

**Word view is not verified (2026-12-13).** Passing: every real post goes through it unchanged when not edited.
Failing: in one run of the throwaway test, editing one paragraph of the BandAttention post also rewrote other
paragraphs and its table; a shorter run changed only the edited line, and the rerun was stopped. Not yet tested:
writing a new post in Word view, its image paste and the two buttons. Finish this before relying on it.
The owner asked for: images shown as pictures, a Word/Markdown switch and a Preview button.

**Drafts:** `.gen/` and `blog-assets/` hold published posts only. The CLI, `npm run dev` and `npm run build` no longer
pass `--dev`, so drafts are previewed in the studio. `bloggen` also removes images of drafts and deleted posts.
`BLOG_GEN_DIR` / `BLOG_ASSETS_DIR` redirect its output (the studio uses them).

**UI** (`frontend/src/blog/`, loaded only on `/blog*`, outside the portfolio layout and themes)
| File | Holds |
|---|---|
| `BlogApp.tsx` | routes; old `/blog/<slug>` links redirect |
| `theme.css` | all blog styling: own "Archives" palette (violet-black + lime dark, white/lavender + violet light); articles lime (dark) / teal (light), projects violet. Owner asked that it not look copied |
| `text.ts` | all blog wording |
| `Shell.tsx` | top bar, light/dark mode (`localStorage.blog-mode`, else system) |
| `Workspace.tsx` | side menu on entry and list pages (tab row on phones) |
| `Lists.tsx` | two big buttons + latest; one card per post (`PostCards`: title, subtitle, date only; the owner wants no icons, tag pills or chapters on cards), grouped by year, no pagination; search and tags. Font: JetBrains Mono (`@fontsource-variable/jetbrains-mono`) |
| `Article.tsx` | article reader |
| `Project.tsx` | book-style reader: chapter list on the left (sub-chapters fold under their parent; the branch being read is open), the chapter's sub-headings ("On this page") on the right (drawers from each side: left ≤900px, right ≤1100px), arrows, ←/→, `/` search |
| `Search.tsx` | search inside one project |
| `Prose.tsx`, `Lightbox.tsx` | rendered HTML, copy buttons; full-screen scrollable, zoomable images |

**Reading aids (2026-12-15).** `Prose.tsx` opens links to other sites in a new tab. `Project.tsx` shows each chapter's
title, splitting "Title: rest" into title and subtitle (skipped when the chapter's HTML starts with a heading).
`theme.css` marks h2/h3 and bold terms, and styles an italic line under an image as its caption. These apply to every post.

Layout ideas came from the Rust Embedded Book, philippflenker.com/hecto and a "Workspace" portfolio
screenshot. The owner plans to build the blog out further.

## 8b. Open Source page
`/open-source` (`frontend/src/OpenSource.tsx`, loaded only there) shows one button per organisation (the `project` values in
`content/contributions/list.json`); `/open-source/<org>` (`rtems`, `rust-llvm`) lists the merge requests there.
- `scripts/contributions.mjs sync` fills in title, state, dates, merger and issues for everything by D3athSkulll in the RTEMS GitLab
  group. The owner wants only merged and open ones, and no GSoC tracking pages. `summary`, `area`, `insight` and `partOf` are hand-written and kept.
- Cards show only a "View insights" button, so every entry without `partOf` needs an insight page. `partOf` lists a docs, tools or
  release change (or a twin merge request) under "Related changes" on the main one's page. The LLVM report is a hand-added `kind: "investigation"`.
- "View insights" opens a plain white page without JavaScript, `frontend/public/insights/<insight>.html`, built from
  `content/contributions/insights/<insight>.md` and committed. Headings with no text are left out: `What I learned` waits for the owner.
- Summaries and insights explain what happened in a plain, descriptive tone: technical detail as in the race-to-break post, terms
  explained on first use. No storytelling, no rhetorical questions, nothing about how long a merge took. No length limit: include whatever a reader needs to understand the change.
- Layout idea: guilhermegiacomosimoes.github.io. GitLab answers 429 to many page requests; its `/api/v4` is fine.

## 9. Themes
Only three: **VIM, RETRO, SPACE**. Don't add more unless asked. They do not affect the blog.

`frontend/src/themes/`
```
registry.ts      auto-discovers */theme.ts; default is vim
types.ts         every theme setting, documented
vim/    meta.json theme.css theme.ts
retro/  meta.json theme.css theme.ts doodles.svg
space/  meta.json theme.css theme.ts PlayHint.tsx SpaceScene.tsx spaceGames.ts
README.md        how to edit
```
- Each folder is self-contained: all of that theme's CSS and wording. Components carry only `t-*` class
  hooks and read text from the theme.
- `meta.json`: id, label, base (`retro` | `vim`), order, boot {bg, fg, text}.
- `theme.css`: colour tokens, fonts, scrollbars, cursors, backgrounds, `t-*` rules. Theme rules are unlayered,
  so they beat Tailwind utilities.
- `theme.ts`: menu labels, file names, headings, status bar, `bullet`, `ticker`, `text{...}`, 
  `windowControls`, optional `Background` and `Footnote`.
- Tailwind variants (in `index.css`): `retro:` and `vim:` follow `data-base` (SPACE is vim-based);
  `space:` follows `data-theme`.

**Blog button** (all themes): not a menu row. `BlogButton` in `components/Menu.tsx` sits above the side menu
(beside MENU on phones). Wording is `text.blog` / `text.blogHint` in each `theme.ts` (the owner rewords these);
looks are `.t-blog` in each `theme.css`, shared shape in `index.css`. SPACE draws it as a "downlink key" (dish tile,
title, `▸`, fills amber on hover).

**Cards on phones** (<640px): `rightAsInfo` on `AccordionCard` hides the category pills behind an (i) button, which
opens a popover with the pills stacked. The (i) and the arrow are positioned absolutely, so only the title leaves room
for them. Date, location and links each get their own line (`EntryHeader` in `pages.tsx`).

**Test scores / POR**: `testScores` and `positions` items in `profile.json` take `date`, `scores[]` of `{value,label}` (big
scoreboard numbers right of the title, under it on phones; the owner dislikes pills here) and `bullets[]`; `**text**` in a title or bullet is bold (`Bold` in `Accordion.tsx`). LinkedIn cannot be read by tools.
Test score bullets are the owner's LinkedIn text word for word, by their choice: do not tidy or drop lines. After a change to
`model.rs`, rebuild and restart the server on 8080, because an old binary drops new fields from `/api/profile`.

**Home screen** (all themes, all screen sizes): MENU turns the content window into a grid of app icons, one per
route (`HomeScreen` in `components/Menu.tsx`, state in `Layout.tsx`). The button is MENU on phones and tablets and
the side menu's title on desktop (the side links stay). The site always opens on About, never on the grid; picking
an app, changing page or Escape closes it. Icons are `icon` in `routes.config.ts`; shape is `.t-home` / `.t-app` in
`index.css`, looks in each `theme.css`. It replaced the old drop-down drawer.

The menu buttons have no icon; the whole title or MENU is the button, filled while the grid is open.

**Window buttons** (all themes): minimize, maximize and close work; Escape leaves maximized; changing page or theme
resets; close leaves an "Open <file>" button. Logic in `components/Layout.tsx`, labels in `windowControls` in each
`theme.ts`, hit area `.t-led` in `index.css`, looks in each `theme.css` (Win9x buttons with symbols in RETRO;
plain coloured dots, no symbols, in VIM and SPACE, as the owner asked).

### RETRO today (all in `themes/retro/`)
- **Page background:** flat dark ground with dot and line grid, plus a very faint doodle wallpaper
  (`doodles.svg`, one 320px tile, theme colours, pixel invader and heart) on `body::before`, drifting slowly.
  Strength is `stroke-opacity` / `fill-opacity` in the SVG.
- **Title box:** 4px red border, faint amber "CRT" glow with scanlines, and a subtle spotlight from each top
  corner (`.t-header::before` / `::after`).
- **Wordmark:** level brush lettering, red → orange → yellow, black outline and black drop shadow, modelled on
  the owner's Abhishar v15 magazine cover.
- **Ticker:** 2px orange border.
- **Content window:** Win9x-style title-bar buttons (see Window buttons above).

**Tried and rejected for RETRO, don't bring back:** sunset sky with perspective grid floor; large objects in
the margins; collage of copyrighted posters; striped poster-wall title box; teal title box; notched 8-bit
frames; blue title shadow; tilted title with a version line. The owner prefers small, subtle changes.

## 10. Space game
- Mounted only for SPACE, lazy-loaded, outside `Layout`.
- `SpaceScene.tsx`: star-field, canvas, input, buttons. `spaceGames.ts`: `createInvaders`, `createBreakout`.
- Keys: `SPACE` play/retry, `TAB` switch game, `ESC` quit. Touch: drag to move, tap to fire.
- On touch screens the paddle and ship sit above the on-screen buttons (`env.inset()`).
- **Phones** (`PHONE` query: width ≤767px, or touch with height ≤500px): the ambient game is not drawn;
  it starts only from the small "Play Game" button in the bottom-right corner.
- `prefers-reduced-motion` stops the animation loop.

## 11. How to change X
| Change | Where |
|---|---|
| Any text about experience, projects, skills, etc. | `profile.json` |
| Colours, fonts, background of a theme | `themes/<id>/theme.css` |
| Theme wording, menu style, status bar, ticker | `themes/<id>/theme.ts` |
| Theme button label/order, boot loader | `themes/<id>/meta.json` |
| Nav entries, order, names, accent colour | `routes.config.ts` (new page also needs `App.tsx`, `pages.tsx`, e2e routes) |
| Space section heading names | `sectionNames` in `themes/space/theme.ts` |
| Page layout, header, `D3ATHSKULLL` wordmark, window buttons | `components/Layout.tsx` (looks in `theme.css`) |
| Blog button | wording in `theme.ts`, looks in `theme.css` |
| Category tag colours | `CATEGORY_VARIANT` in `components/Chip.tsx` |
| Link icons / link text | `components/Icon.tsx` / `LINK_LABELS` in `pages.tsx` |
| Blog colours and article styling | `blog/theme.css` |
| Blog wording | `blog/text.ts` |

## 12. Deploy and configuration
- **Vercel:** root directory `frontend`, build `npm run vercel-build`, output `dist`. `vercel.json` sets
  `VITE_STATIC_DATA=true`. Env: `SMTP_URL`, `CONTACT_TO`, `CONTACT_FROM`.
- **Single binary:** `npm run build && npm start`.
- **Docker:** `docker build -t portfolio . && docker run -p 8080:8080 portfolio`.
- `CONTENT_ROOT` tells the Rust binaries where `profile.json` and `content/` are.

## 13. Testing and CI
- CI jobs: content (validate, blog check), backend (fmt, clippy, test, generated types up to date),
  frontend (typecheck, build), e2e, lighthouse (Performance and Accessibility ≥ 0.9 on `/` and `/blog`).
- e2e covers every route × 3 themes, the blog button per theme, the window buttons and home screen, the blog (entry,
  chapters, search, image viewer, old links, theme restore), 404 and theme persistence. Locally it uses system
  Chrome and reuses or starts a server on :8080.
- Last run 2026-12-13: typecheck, build and 54/54 e2e passed. Clippy and 20 Rust tests passed after the last
  Rust change (the math support). Lighthouse run locally on `/blog` only (before the latest retro work). Not tried on a physical phone.
- The home screen was checked by screenshot at 320, 390, 768 and 1440px in all three themes; the window buttons
  at 320 and 1280px. A full audit of every page at eight widths (320 to 2560px) has not finished yet.
- **Unfinished: blog on small screens** (asked for, then stopped by the owner). Only finding so far: at 320px the
  tab row on `/blog`, `/blog/projects` and `/blog/articles` is 356px wide, so it scrolls sideways by 36px
  (`.b-menu` in `blog/theme.css`). Article and project reader pages were not checked, and the typeset formulas have
  not been looked at by eye (the e2e test only checks that KaTeX renders them without errors).

## 14. Recent changes (2026-12-13)
Committed (`02683c8`, `8614549`, `1a5a05e`):
1. `profile.json` updated from the CV and SDE resume; optional `to` ("Present").
2. Themes moved into self-contained `src/themes/<id>/` folders (CSS and wording).
3. Space game hidden on phones; Breakout paddle kept above the touch buttons.
4. Vercel fix: removed a trailing comma in `profile.json`, added the build check.

Committed (`f60333c`, `ea13521`, merge `294a910`):
5. Separate blog area with articles and projects; generator, CLI and README changes (sections 4 and 8).
6. Blog redesign: JetBrains Mono, one card per post, separated sidebars, own colour palette.
7. Blog button in every theme; RETRO refresh and working window buttons (section 9).

After that (check `git status`):
8. MENU home screen; smaller wordmark minimum and full-width theme switcher on narrow phones; the Space
   "Play Game" button is hidden while the home screen is open.
9. Window buttons work in VIM and SPACE too.
10. LaTeX formulas in the blog; the BandAttention post's formulas rewritten in LaTeX (new `katex` package).
11. Writing studio (section 8). Tested with a throwaway script on a temporary copy of `content/`; it is not in e2e.
- Gotcha: Vite fails on Windows ("No matching HTML proxy module") when the shell's drive letter is lowercase
  (`d:`). The studio works around it; for `vite build` use `D:`.

Four extra portfolio themes were tried and removed at the owner's request.

## 15. Open items and gotchas
- `cargo fmt --check` fails on a few lines in `backend/src/main.rs` (not from these changes), so CI's backend
  job will fail until `cargo fmt` is run in `backend/`.
- ML research metrics differ: CV says 0.3% lower MSE and 40.1% higher R²; SDE resume says 1.3% and 23.5%.
  The site uses the CV's.
- The Sapienomics description differs between the two resumes; the site uses the CV's.
- SMTP Server dates on the site (2026-08) don't come from the CV, which gives none.
- `Shivam_CV.typ` and `Shivam_Resume.typ` had the owner's own uncommitted edits before this work.
- Some PDFs in `content/resumes/` are untracked.
- Restart the dev server after changing `vite.config.ts` or a `meta.json`.
- `npm run lighthouse` uploads its report to public temporary storage (`lighthouserc.json`); run `npx lighthouse`
  directly to keep results local.
- Don't put copyrighted posters or game art on the site.

## 16. Routes
`/` `/experience` `/projects` `/collaborations` `/skills` `/designs` `/education` `/test-scores`
`/extracurricular` `/wins` `/likes` `/resume` `/contact`, plus a 404 page.
Blog: `/blog` `/blog/articles[/:slug]` `/blog/projects[/:slug[/:chapter]]`; `/blog/:slug` redirects.
