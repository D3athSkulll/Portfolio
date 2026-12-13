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
- Shivam's personal portfolio (handle **D3athSkulll**). Three themes (VIM default, RETRO, SPACE) over one data file.
- Frontend: React 18, TypeScript ~5.6, Vite 6, Tailwind v4, react-query, react-router 6, lucide icons, tsparticles.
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
| `npm run blog` | interactive blog menu (see section 8) |
| `npm run bloggen` | regenerate blog JSON and assets |
| `npm run gen:types` | regenerate `profile.gen.ts` from `model.rs` |
| `npm run lighthouse` | Lighthouse budget (needs a build first) |
| `cd frontend && npm run typecheck` | tsc |
| `cd frontend && npm run e2e` | Playwright smoke tests (build the frontend and blog first) |
| `cargo test --manifest-path backend/Cargo.toml` | backend tests |

## 4. Repo layout
```
profile.json                 all site content (single source of truth)
content/blog/<date-slug>/    index.md + images/
content/resumes/             .typ / .ltx sources and PDFs
backend/
  Cargo.toml                 bins: portfolio-backend, bloggen
  src/main.rs                Axum server + contact mail
  src/model.rs               serde types for profile.json (source of TS types)
  src/blog.rs                markdown -> HTML, front matter, pagination, TOC, highlighter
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
    App.tsx                  routes + per-theme background
    pages.tsx                every page component
    routes.config.ts         nav entries (path, label, file, space name, colour)
    theme.tsx                ThemeProvider, useTheme() -> { theme, def, setTheme, toggle, switching }
    api.ts                   useProfile / useBlogIndex / useBlogPost
    boot.ts                  dismisses the boot loader
    types.ts                 app types; types/profile.gen.ts is generated
    index.css                shared styles, Tailwind variants, blog prose
    assets/                  fonts, retro-collage.svg
    components/              Layout, Menu, Section, Accordion, Chip, FilterBar, Icon
    themes/                  see section 9
scripts/                     dev, build, serve, doctor, blog, validate-profile, lib
.gen/                        generated blog JSON (committed)
Dockerfile, .github/workflows/ci.yml, lighthouserc.json
README.md (user docs), plan.md (build log), prompt.md (original spec),
prompt2.md (later requests, including a self-hosted homelab plan; no homelab files exist in the repo)
```

## 5. How it works
- The app fetches `/api/profile`, `/api/blog`, `/api/blog/:slug`. When built with `VITE_STATIC_DATA=true`
  (Vercel) it fetches `/profile.json`, `/blog-index.json`, `/blog/<slug>.json` instead.
- Axum: `/api/health`, `/api/profile` (re-reads the file each request), `/api/blog[/:slug]` (from `.gen/`),
  `POST /api/contact`, `/blog-assets` and `/assets` (cached 1 year), SPA fallback from `frontend/dist`.
- Contact form (`ContactForm` in `pages.tsx`): posts `{name, email, message}`. Server needs a name, an email
  with `@` (max 254) and a message of 5+ chars. Replies 202 (sent or mock), 422 invalid, 502 mail failure.
  The same rules live in `main.rs` and `api/contact.ts`, so change both.
- Boot: the inline script in `index.html` picks the theme (`?theme=`, then `localStorage.theme`, then `vim`),
  sets `data-theme` and `data-base`, and colours the loader. `Layout` removes it when data arrives (6s fallback).

## 6. Content (`profile.json`)
- Keys: `meta`, `profile` (name, role, location, summary, contact), `education`, `experience`, `projects`,
  `achievements`, `positions`, `testScores`, `likes`, `skills`, `designs`, `resume`.
- Dates are `YYYY-MM`. **Leave out `to`** on experience/projects to show "Present" (education still needs `to`).
- Lists sort newest first; entries without `to` come first.
- `type` (string or array) sets project categories. `"Collaboration"` moves a project to `/collaborations`.
- `tags` drive the filters on `/experience`.
- `positions`, `testScores`, `likes` take a string or `{ title, bullets[] }`.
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
- The download buttons come from `profile.json` → `resume` and currently point at GitHub file pages, not at
  those `public/` copies.

## 8. Blog
- Post folder: `content/blog/<YYYY-MM-DD>-<slug>/index.md` + `images/`.
- Front matter: `title`, `date`, `slug`, `summary` (required), `tags: [a, b]`, `cover`, `draft`.
- Page break: a line with only `<!-- pagebreak -->` or `+++`. Images: `./images/<file>`.
- `bloggen` writes `.gen/` and hashed images into `frontend/public/blog-assets/<slug>/`. Commit both,
  because Vercel does not run Rust. `--dev` includes drafts.
- CLI: `npm run blog` (menu), `blog:new "Title"`, `blog:list`, `blog:edit|publish|unpublish|rm <slug>`,
  `blog:add-image <slug> <path> [--cover]`, `blog:rm-image <slug> <name>`, `blog:check`.
- The index shows 8 posts per page (`POSTS_PER_PAGE` in `pages.tsx`).
- Current posts: finding-my-ikigai, band-attention, race-to-break, i-do-remember.

## 9. Themes
Only three: **VIM, RETRO, SPACE**. Don't add more unless asked.

`frontend/src/themes/`
```
registry.ts      auto-discovers */theme.ts; default is vim
types.ts         every theme setting, documented
base/vim.css     layout rules for base "vim"
base/strings.ts  default wording (`terminal`)
vim/    meta.json theme.css theme.ts
retro/  meta.json theme.css theme.ts
space/  meta.json theme.css theme.ts PlayHint.tsx SpaceScene.tsx spaceGames.ts
README.md        how to edit
```
- `meta.json`: id, label, base (`retro` | `vim`), order, boot {bg, fg, text}.
- `theme.css`: colour tokens (`--bg --panel --panel-2 --panel-fg --ink --muted --accent --accent-2 --link
  --border --hud --banner-bg --banner-fg`, fonts), scrollbars, cursors, selection, backgrounds.
  `--on-accent`, `--chrome-bg`, `--field-bg` have defaults in `index.css`.
- `theme.ts`: menu labels, file names, path prefix, menu title, header greeting, heading prompt and renames,
  EOF/loading/error text, status bar, optional `Background` and `Footnote`.
- Tailwind variants (in `index.css`): `retro:` and `vim:` follow `data-base` (SPACE is vim-based);
  `space:` follows `data-theme`.
- CSS rule of thumb: shared base rules use `[data-base]`, theme rules use `:root[data-theme]` so they win.

## 10. Space game
- Mounted only for SPACE, lazy-loaded, outside `Layout`.
- `SpaceScene.tsx`: star-field, canvas, input, buttons. `spaceGames.ts`: `createInvaders`, `createBreakout`.
- Keys: `SPACE` play/retry, `TAB` switch game, `ESC` quit. Touch: drag to move, tap to fire.
- **Phones** (`PHONE` query: width ≤767px, or touch with height ≤500px): the ambient game is not drawn;
  it starts only from the small "Play Game" button in the bottom-right corner.
- `prefers-reduced-motion` stops the animation loop.

## 11. How to change X
| Change | Where |
|---|---|
| Any text about experience, projects, skills, etc. | `profile.json` |
| Colours, fonts, background of a theme | `themes/<id>/theme.css` |
| Theme wording, menu style, status bar | `themes/<id>/theme.ts` |
| Theme button label/order, boot loader | `themes/<id>/meta.json` |
| Nav entries, order, names, accent colour | `routes.config.ts` (new page also needs `App.tsx`, `pages.tsx`, e2e routes) |
| Space section heading names | `sectionNames` in `themes/space/theme.ts` |
| Page layout, header, `D3ATHSKULLL` wordmark | `components/Layout.tsx` |
| Scrolling ticker words (RETRO only) | `TICKER` in `components/Layout.tsx` |
| Category tag colours | `CATEGORY_VARIANT` in `components/Chip.tsx` |
| Link icons / link text | `components/Icon.tsx` / `LINK_LABELS` in `pages.tsx` |
| Blog article styling | `.prose` rules in `index.css` |

## 12. Deploy and configuration
- **Vercel:** root directory `frontend`, build `npm run vercel-build`, output `dist`. `vercel.json` sets
  `VITE_STATIC_DATA=true`. Env: `SMTP_URL`, `CONTACT_TO`, `CONTACT_FROM`.
- **Single binary:** `npm run build && npm start`.
- **Docker:** `docker build -t portfolio . && docker run -p 8080:8080 portfolio`.
- `CONTENT_ROOT` tells the Rust binaries where `profile.json` and `content/` are.

## 13. Testing and CI
- CI jobs: content (validate, blog check), backend (fmt, clippy, test, generated types up to date),
  frontend (typecheck, build), e2e, lighthouse (Performance and Accessibility ≥ 0.9 on `/` and `/blog`).
- e2e covers every route × 3 themes, blog open/search, 404, theme persistence. Locally it uses system Chrome
  and starts the Rust server on :8080.
- Last run 2026-12-13: typecheck, build, cargo tests and 46/46 e2e passed. Lighthouse and clippy were not run.

## 14. Recent changes (2026-12-13)
**Not committed yet.**
1. `profile.json` updated from `Shivam_CV.typ` / `Shivam_Resume_SDE.typ`: added Sapienomics AI internship and
   Rust Foundation + LLVM work; new RTEMS and ML research bullets; school names and dates; PikaNote, SMTP
   Server, KoinX (now May 2026, live link), Hardware Projects; achievements; skills; summary line.
2. Optional `to` ("Present"): `model.rs`, `profile.gen.ts`, `validate-profile.mjs`, `pages.tsx`.
3. Themes moved into `src/themes/<id>/`; theme CSS split out of `index.css`; wording moved out of components;
   `SpaceScene.tsx` and `spaceGames.ts` moved from `components/` to `themes/space/`; boot loader reads
   `meta.json` through a Vite plugin.
4. Space game hidden on phones; Play button moved to the corner.
5. README updated; this file added.

Four extra themes were tried and removed at the owner's request.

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

## 16. Routes
`/` `/experience` `/projects` `/collaborations` `/skills` `/designs` `/education` `/test-scores`
`/extracurricular` `/wins` `/likes` `/resume` `/contact` `/blog` `/blog/:slug`, plus a 404 page.
