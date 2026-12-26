// Profile shapes are generated from the Rust model — run
//   cd backend && TS_RS_EXPORT_DIR=../frontend/src/types cargo test export_bindings
import type {
  Profile as GenProfile,
  Entry as GenEntry,
} from "./types/profile.gen";

export type {
  Person,
  Link,
  Education,
  SkillGroup,
  Position,
  Score,
  Design,
  Resume,
  ResumeVariant,
  SourceLink,
  Meta,
} from "./types/profile.gen";

/**
 * Work / project entry. The JSON key is `type` and accepts a single string or an
 * array of category names (ts-rs emits it under the Rust field name `kind`,
 * which is why we re-shape it here). Use `catsOf()` from `pages.tsx` to read it.
 */
export type Entry = Omit<GenEntry, "kind"> & {
  type?: string | string[] | null;
};

export type Profile = Omit<GenProfile, "experience" | "projects"> & {
  experience: Entry[];
  projects: Entry[];
};

// Blog shapes are produced by the `bloggen` binary (see backend/src/blog.rs).
export type BlogKind = "article" | "project";

export interface Chapter {
  slug: string;
  title: string;
  /** Sidebar depth, 1 = top level. */
  level: number;
  /** Missing on static hosts, where each text is its own file (see useChapter). */
  html?: string;
  toc: { level: number; text: string; id: string }[];
}

export interface BlogIndexEntry {
  kind: BlogKind;
  chapterCount: number;
  title: string;
  date: string;
  slug: string;
  summary: string;
  tags: string[];
  cover: string | null;
}

export interface BlogPost extends Omit<BlogIndexEntry, "chapterCount"> {
  draft: boolean;
  /** Projects only. */
  chapters: Chapter[];
  /** Full post HTML (every page concatenated) — SEO / no-JS fallback. */
  html: string;
  /** Rendered HTML per page, split on page-break markers. Always length >= 1. */
  pages: string[];
  pageCount: number;
  toc: { level: number; text: string; id: string }[];
  readingMinutes: number;
}
