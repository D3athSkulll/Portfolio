import type { ComponentType } from "react";
import type { RouteDef } from "../routes.config";

/** Static facts, kept in meta.json so the pre-React boot loader can read them too. */
export interface ThemeMeta {
  id: string;
  /** Text on the theme switcher button. */
  label: string;
  /** Which layout/styling family the theme builds on. */
  base: "retro" | "vim";
  /** Position in the switcher, ascending. */
  order: number;
  boot: { bg: string; fg: string; text: string };
}

/** The wording and optional extras of a theme. Colours belong in theme.css. */
export interface ThemeStrings {
  /** Nav entry text. */
  menuLabel: (r: RouteDef) => string;
  /** File name shown in the window title bar. */
  fileName: (r: RouteDef) => string;
  homeFile: string;
  notFoundFile: string;
  pathPrefix: string;
  menuTitle: string;
  /** Text before / after your name in the header. */
  greeting: string;
  aka: string;
  /** Symbol in front of section headings. */
  prompt: string;
  /** Renames section headings, keyed by the default name. */
  sectionNames: Record<string, string>;
  /** Small badge at the right of section headings. */
  headingBadge?: string;
  eof: string;
  loading: string;
  broken: (msg: string) => string;
  /** Extra text in the window title bar (hidden on phones). */
  titlebarStatus?: string;
  statusBar: { items: [label: string, value: string][]; right: string };
  /** Marker in front of card bullet points. */
  bullet: string;
  /** Scrolling ribbon under the header; leave out for none. */
  ticker?: string[];
  /** All other interface wording. */
  text: {
    switcher: string; tagline: string; menu: string; all: string; allRoles: string;
    noEntries: string; collabIntro: string; noCollabs: string; noDesigns: string; noNotes: string; empty: string;
    resumeIntro: string; typstSource: string; latexSource: string;
    mailer: string; direct: string; networks: string;
    fields: Record<"name" | "email" | "message", [label: string, placeholder: string]>;
    ready: string; send: string; sending: string; sent: string; failed: string; useEmail: string;
    prev: string; next: string; search: string; noPosts: string; toc: string; backToBlog: string;
    notFound: string; backHome: string;
  };
  /** Full-screen layer drawn outside the page. Use React.lazy to code-split it. */
  Background?: ComponentType;
  /** Rendered under the status bar. */
  Footnote?: ComponentType;
}

export type ThemeDef = ThemeMeta & ThemeStrings;
