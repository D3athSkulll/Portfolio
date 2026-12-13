import type { ThemeDef } from "./types";
import "./base/vim.css";

/** Every folder here with a theme.ts is a theme; nothing else to register. */
const modules = import.meta.glob<{ default: ThemeDef }>("./*/theme.ts", { eager: true });

export const THEMES: ThemeDef[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => a.order - b.order);

export const DEFAULT_THEME = THEMES.find((t) => t.id === "vim") ?? THEMES[0];

export const findTheme = (id: unknown): ThemeDef =>
  THEMES.find((t) => t.id === id) ?? DEFAULT_THEME;
