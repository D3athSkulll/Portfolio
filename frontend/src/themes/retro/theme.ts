import type { ThemeDef, ThemeMeta } from "../types";
import { terminal } from "../base/strings";
import meta from "./meta.json";
import "./theme.css";

export default {
  ...(meta as ThemeMeta),
  ...terminal,
  menuLabel: (r) => `> ${r.label}`,
  pathPrefix: "C:\\USERS\\D3ATHSKULLL\\",
  menuTitle: "★ MENU ★",
  prompt: "»",
} satisfies ThemeDef;
