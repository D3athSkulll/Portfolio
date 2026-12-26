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
  /** Labels for the window's three title-bar buttons and the button that reopens it. */
  windowControls: { minimize: string; restore: string; maximize: string; close: string; reopen: string };
  /** Google's presets for its sign-in button; the frame around it is `.t-google` in theme.css. */
  googleButton: { theme: "outline" | "filled_blue" | "filled_black"; shape: "rectangular" | "pill" };
  /** Scrolling ribbon under the header; leave out for none. */
  ticker?: string[];
  /** All other interface wording. */
  text: {
    /** The separate button that leads to the blog. */
    blog: string; blogHint: string;
    switcher: string; tagline: string; menu: string; all: string; allRoles: string;
    noEntries: string; collabIntro: string; noCollabs: string; noDesigns: string; noNotes: string; empty: string;
    resumeIntro: string; typstSource: string; latexSource: string;
    /** The on-screen PDF reader. */
    pdf: Record<"download" | "loading" | "failed" | "zoomIn" | "zoomOut" | "close", string>;
    mailer: string; direct: string; networks: string;
    fields: Record<"name" | "email" | "message", [label: string, placeholder: string]>;
    ready: string; send: string; sending: string; sent: string; invalid: string; badEmail: string; signInHint: string; signIn: string; failed: string; useEmail: string;
    notFound: string; backHome: string;
  };
  /** Full-screen layer drawn outside the page. Use React.lazy to code-split it. */
  Background?: ComponentType;
  /** Rendered under the status bar. */
  Footnote?: ComponentType;
}

export type ThemeDef = ThemeMeta & ThemeStrings;
