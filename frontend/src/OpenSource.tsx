import { ArrowLeft, ArrowRight, GitMerge, GitPullRequest, Lightbulb, Search } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import list from "../../content/contributions/list.json";
import { Eof, SectionHead } from "./components/Section";

/** One entry of content/contributions/list.json, kept up to date by scripts/contributions.mjs. */
interface Contribution {
  ref: string;
  /** "investigation" is a bug report I researched; everything else is a merge request. */
  kind?: string;
  project: string;
  title: string;
  url: string;
  state: string;
  opened: string;
  merged?: string;
  mergedBy?: string;
  issues: { label: string; url: string }[];
  area: string;
  summary: string;
  /** Name of the write-up in public/insights/. */
  insight?: string;
  /** The main merge request that a docs, tools or release change belongs to. */
  partOf?: string;
}

const all = list as Contribution[];

/** What each organisation makes, by its `project` in list.json. */
const ABOUT: Record<string, string> = {
  RTEMS: "A real-time operating system used in space and embedded systems.",
  "Rust and LLVM": "The Rust compiler, and LLVM, which turns its output into machine code.",
};

/** "Rust and LLVM" -> "rust-llvm". scripts/contributions.mjs links back with the same rule. */
const slugOf = (project: string) => project.toLowerCase().replace(/ and /g, " ").replace(/[^a-z0-9]+/g, "-");

const orgs = [...new Set(all.map((c) => c.project))].map((name) => ({
  name,
  slug: slugOf(name),
  about: ABOUT[name],
  items: all.filter((c) => c.project === name),
}));
type Org = (typeof orgs)[number];

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const day = (s: string) => DAY.format(new Date(s));

function counts({ items }: Org) {
  const reports = items.filter((c) => c.kind === "investigation").length;
  return ([
    [items.filter((c) => c.state === "merged").length, "merged"],
    [items.filter((c) => c.state === "open" && !c.kind).length, "in review"],
    [reports, reports === 1 ? "compiler bug traced" : "compiler bugs traced"],
  ] as const).filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(" · ");
}

function status(c: Contribution) {
  if (c.kind === "investigation") return `Reported ${day(c.opened)}`;
  if (c.state === "open") return `In review since ${day(c.opened)}`;
  return `Merged ${day(c.merged ?? c.opened)}${c.mergedBy ? ` by ${c.mergedBy}` : ""}`;
}

function Card({ c }: { c: Contribution }) {
  const Status = c.kind === "investigation" ? Search : c.state === "merged" ? GitMerge : GitPullRequest;
  return (
    <article className="t-card t-card-box space-chamfer space-panel t-card-bg border-2 px-3.5 py-3 [overflow-wrap:anywhere]">
      <h4 className="m-0 text-[1.1rem] font-bold leading-snug text-fg t-entry-title">{c.title}</h4>
      <p className="mt-1 flex items-start gap-1.5 font-mono t-meta-font text-[13px] opacity-90">
        <Status size={15} strokeWidth={2} aria-hidden className="mt-0.5 shrink-0" />
        <span>{c.area} · {status(c)}</span>
      </p>
      <p className="mt-2 leading-relaxed">{c.summary}</p>
      {c.insight && (
        <a
          href={`/insights/${c.insight}.html`}
          className="t-filter t-filter-box t-filter-on space-chamfer mt-3 inline-flex items-center gap-1.5 border-2 bg-accent px-2.5 py-1 font-mono text-[13px] font-bold text-black no-underline"
        >
          <Lightbulb size={15} strokeWidth={2} aria-hidden />
          <span>View insights</span>
        </a>
      )}
    </article>
  );
}

function OrgList() {
  return (
    <>
      <p className="mb-4 leading-relaxed">Organisations I contribute to. Pick one to see the work.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {orgs.map((o) => (
          <Link
            key={o.slug}
            to={`/open-source/${o.slug}`}
            className="group t-card t-card-box space-chamfer space-panel t-card-bg flex flex-col border-2 px-4 py-4 text-fg no-underline"
          >
            <span className="flex items-center justify-between gap-3">
              <span className="text-[1.3rem] font-bold leading-snug t-entry-title group-hover:underline">{o.name}</span>
              <ArrowRight size={20} strokeWidth={2} aria-hidden className="shrink-0 motion-safe:transition-transform group-hover:translate-x-1" />
            </span>
            {o.about && <span className="mt-1.5 leading-relaxed">{o.about}</span>}
            <span className="mt-auto pt-3 font-mono t-meta-font text-[13px] opacity-90">{counts(o)}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

function OrgWork({ org }: { org: Org }) {
  return (
    <>
      <Link to="/open-source" className="mb-3 inline-flex items-center gap-1.5 py-1 font-mono text-[13px] underline">
        <ArrowLeft size={15} strokeWidth={2} aria-hidden />
        All organisations
      </Link>
      <h3 className="m-0 text-[1.3rem] font-bold leading-snug text-fg t-entry-title">{org.name}</h3>
      <p className="mb-4 mt-1 leading-relaxed">
        {org.about} <span className="font-mono text-[0.95em]">{counts(org)}</span>
      </p>
      <div className="flex flex-col gap-2.5">
        {org.items.filter((c) => !c.partOf).map((c) => <Card key={c.ref} c={c} />)}
      </div>
    </>
  );
}

/** /open-source lists the organisations, /open-source/<org> the work done there. */
export default function OpenSource() {
  const { org: slug } = useParams();
  const org = orgs.find((o) => o.slug === slug);
  if (slug && !org) return <Navigate to="/open-source" replace />;
  return (
    <>
      <SectionHead name="patches/" />
      {org ? <OrgWork org={org} /> : <OrgList />}
      <Eof />
    </>
  );
}
