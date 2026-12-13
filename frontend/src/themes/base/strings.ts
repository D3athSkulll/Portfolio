import type { ThemeStrings } from "../types";

/** Terminal wording shared by the vim-based themes; override any key per theme. */
export const terminal: ThemeStrings = {
  menuLabel: (r) => r.file,
  fileName: (r) => r.file,
  homeFile: "ABOUT_ME.TXT",
  notFoundFile: "404.ERR",
  pathPrefix: "~/shivam/",
  menuTitle: "~/NAVIGATION",
  greeting: "Hi, I am ",
  aka: ", aka",
  prompt: "~/$",
  sectionNames: {},
  eof: "EOF. waiting for input...",
  loading: "> loading...",
  broken: (msg) => `▓ UNDER CONSTRUCTION — ${msg}`,
  statusBar: {
    items: [
      ["UPTIME", "99.9%"],
      ["USER", "D3athSkulll.dev"],
      ["NET", "CONNECTED"],
    ],
    right: "V1.0.5-STABLE",
  },
};
