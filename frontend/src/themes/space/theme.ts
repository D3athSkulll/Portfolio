import type { ThemeDef, ThemeMeta } from "../types";
import { lazy } from "react";
import { terminal } from "../base/strings";
import PlayHint from "./PlayHint";
import meta from "./meta.json";
import "./theme.css";

export default {
  ...(meta as ThemeMeta),
  ...terminal,
  menuLabel: (r) => r.space,
  fileName: (r) => r.space,
  homeFile: "CREW.BIO",
  notFoundFile: "SIGNAL.LOST",
  pathPrefix: "SYS://GROUND-CONTROL/",
  menuTitle: "NAV://SYS",
  greeting: "CREW MEMBER · ",
  aka: " · CALLSIGN",
  prompt: "◈",
  sectionNames: {
    whoami: "crew.identity",
    "work.log": "flight.log",
    "projects/": "payload.manifest/",
    "collabs/": "joint-ops/",
    "skills.dat": "sys.diagnostics",
    "designs/": "optics.array/",
    "school.sys": "training.record",
    "scores.dat": "exam.telemetry",
    "por.log": "command.roster",
    "wins.bak": "mission.awards",
    "likes.cfg": "off-duty.log",
    "resume.doc": "crew.dossier",
    "comm_link.proto": "comms.uplink",
    "blog/": "transmission.log/",
    "404": "signal.lost",
  },
  headingBadge: "[ STREAM OK ]",
  eof: "// end of stream — awaiting uplink",
  loading: "▚ acquiring signal…",
  broken: (msg) => `⚠ TELEMETRY FAULT — ${msg}`,
  titlebarStatus: "TELEMETRY NOMINAL",
  statusBar: {
    items: [
      ["LIFE SUPPORT", "NOMINAL"],
      ["CREW", "1 ABOARD"],
      ["LINK", "DSN ▸ LOCKED"],
    ],
    right: "MET T+ 00:14:22",
  },
  // game + star-field, only downloaded when SPACE is active
  Background: lazy(() => import("./SpaceScene")),
  Footnote: PlayHint,
} satisfies ThemeDef;
