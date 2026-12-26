import { useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Eye, FileText, FileCode } from "lucide-react";
import { useTheme } from "./theme";
import { useProfile } from "./api";
import type { Entry, Position, Score } from "./types";
import { AccordionCard, AccordionGroup, Bold, Bullets } from "./components/Accordion";
import { SectionHead, Eof, Loading, Broken } from "./components/Section";
import { FilterBar } from "./components/FilterBar";
import { Icon, IconLink } from "./components/Icon";
import { Chip, Chips } from "./components/Chip";
import { GOOGLE_CLIENT_ID, GoogleSignIn } from "./components/GoogleSignIn";
import { PdfViewer } from "./components/PdfViewer";

const MONTHS = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ym = (s: string) => {
  const [y, m] = s.split("-");
  return `${MONTHS[Number(m)] ?? m} ${y}`;
};
const range = (a: string, b?: string | null) =>
  !b ? `${ym(a)} – Present` : a === b ? ym(a) : `${ym(a)} – ${ym(b)}`;

const LINK_LABELS: Record<string, string> = {
  github: "GitHub",
  gitlab: "GitLab",
  globe: "Website",
  "google-drive": "Report",
  envelope: "Email",
  code: "LeetCode",
  linkedin: "LinkedIn",
};

/** Categories for an Entry — the JSON `type` is a string or string[]. */
const catsOf = (e: { type?: string | string[] | null }): string[] =>
  e.type == null ? [] : Array.isArray(e.type) ? e.type : [e.type];

/** Newest first: by `to`, then `from`, then title. */
const byRecency = <T extends { from: string; to?: string | null; title?: string; institution?: string }>(
  a: T,
  b: T,
) =>
  (b.to ?? "9999-99").localeCompare(a.to ?? "9999-99") ||
  b.from.localeCompare(a.from) ||
  (a.title ?? a.institution ?? "").localeCompare(b.title ?? b.institution ?? "");

const COLLAB = "Collaboration";

function EntryHeader({ e }: { e: Entry }) {
  return (
    <>
      <span className="text-[1.15rem] font-bold leading-snug text-fg t-entry-title">{e.title}</span>
      {e.subtitle && <span className="text-[0.98rem] italic opacity-90">{e.subtitle}</span>}
      <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:flex-col max-sm:items-start font-mono t-meta-font text-[13px] sm:text-sm tracking-wide opacity-95">
        <span className="rounded-sm px-1.5 font-bold t-date-badge ">
          {range(e.from, e.to)}
        </span>
        {e.location && <span>· {e.location}</span>}
        {e.links?.map((l) => (
          <IconLink key={l.href} href={l.href} icon={l.icon} label={LINK_LABELS[l.icon] ?? l.icon} />
        ))}
      </span>
    </>
  );
}

/* ------------------------------------------------------------------ sections */

export function Home() {
  const { data, isLoading, error } = useProfile();
  if (isLoading) return <Loading />;
  if (error || !data) return <Broken msg="profile.json unreachable" />;
  return (
    <>
      <SectionHead name="whoami" />
      <div className="flex flex-col gap-3.5 text-[1.02rem] leading-relaxed">
        {data.profile.summary
          .split(/\n{2,}/)
          .map((para, i) => (
            <p key={i}>{para.trim()}</p>
          ))}
      </div>
      <Eof />
    </>
  );
}

/** Shared list of project/experience cards: sorted newest-first, one-open-at-a-time,
 *  filterable by category. */
function EntryList({
  entries,
  filterKey = "cats",
  extraFilters = [],
}: {
  entries: Entry[];
  /** "cats" filters on `type[]`; "tags" filters on `tags[]`. */
  filterKey?: "cats" | "tags";
  extraFilters?: string[];
}) {
  const t = useTheme().def.text;
  const [f, setF] = useState<string | null>(null);
  const sorted = useMemo(() => [...entries].sort(byRecency), [entries]);
  const facetsOf = (e: Entry) => (filterKey === "tags" ? e.tags : catsOf(e));
  const options = useMemo(
    () =>
      [...new Set([...extraFilters, ...sorted.flatMap(facetsOf)])]
        .filter((o) => o !== COLLAB)
        .sort(),
    [sorted], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const shown = f ? sorted.filter((e) => facetsOf(e).includes(f)) : sorted;

  return (
    <>
      {options.length > 1 && <FilterBar options={options} value={f} onChange={setF} />}
      <AccordionGroup>
        <div className="flex flex-col gap-2.5">
          {shown.map((e) => {
            const cats = catsOf(e).filter((c) => c !== COLLAB);
            return (
              <AccordionCard
                key={e.title}
                itemKey={e.title}
                header={<EntryHeader e={e} />}
                right={cats.length ? <Chips items={cats} colored /> : null}
                rightAsInfo
              >
                <Bullets items={e.bullets} />
              </AccordionCard>
            );
          })}
          {shown.length === 0 && (
            <p className="font-mono text-sm text-muted">{t.noEntries} “{f}”.</p>
          )}
        </div>
      </AccordionGroup>
    </>
  );
}

export function Experience() {
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <SectionHead name="work.log" />
      <EntryList entries={data.experience} filterKey="tags" />
      <Eof />
    </>
  );
}

export function Projects() {
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  const solo = data.projects.filter((p) => !catsOf(p).includes(COLLAB));
  return (
    <>
      <SectionHead name="projects/" />
      <EntryList entries={solo} />
      <Eof />
    </>
  );
}

export function Collaborations() {
  const t = useTheme().def.text;
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  const collabs = data.projects.filter((p) => catsOf(p).includes(COLLAB));
  return (
    <>
      <SectionHead name="collabs/" />
      <p className="mb-4 max-w-[70ch] text-[1rem] opacity-90">
        {t.collabIntro}
      </p>
      {collabs.length ? (
        <EntryList entries={collabs} />
      ) : (
        <p className="font-mono text-sm text-muted">{t.noCollabs}</p>
      )}
      <Eof />
    </>
  );
}

const SKILL_ROLES = ["Rust", "ML", "Systems", "Backend", "Cloud", "SDE"];
// Groups tagged with one of these roles are hidden until that role is picked.
const HIDDEN_UNTIL_SELECTED = ["Rust"];

export function Skills() {
  const t = useTheme().def.text;
  const { data, isLoading } = useProfile();
  const [f, setF] = useState<string | null>(null);
  if (isLoading || !data) return <Loading />;
  const shown = f
    ? data.skills.filter((g) => g.roles.includes(f))
    : data.skills.filter((g) => !g.roles.some((r) => HIDDEN_UNTIL_SELECTED.includes(r)));
  return (
    <>
      <SectionHead name="skills.dat" />
      <FilterBar options={SKILL_ROLES} value={f} onChange={setF} allLabel={t.allRoles} />
      <div className="flex flex-wrap gap-3">
        {shown.map((g) => (
          <div
            key={g.category}
            className="flex-1 basis-[260px] border-2 t-skill-card p-3"
          >
            <h3 className="m-0 mb-2 font-mono text-sm font-bold uppercase tracking-wider text-accent t-skill-title ">
              {g.category}
            </h3>
            <Chips items={g.items} tone={false} />
          </div>
        ))}
      </div>
      <Eof />
    </>
  );
}

export function Designs() {
  const t = useTheme().def.text;
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <SectionHead name="designs/" />
      <div className="flex flex-col gap-2.5">
        {data.designs.map((d) => (
          <AccordionCard
            key={d.title}
            collapsible={false}
            header={
              <>
                <span className="text-[1.15rem] font-bold t-card-title">{d.title}</span>
                <span className="mt-1 text-[1rem] leading-relaxed opacity-90">{d.description}</span>
                {d.links.length > 0 && (
                  <span className="mt-2 flex flex-wrap gap-2">
                    {d.links.map((l) => (
                      <IconLink key={l.href} href={l.href} icon={l.icon} label={LINK_LABELS[l.icon] ?? l.icon} />
                    ))}
                  </span>
                )}
              </>
            }
            right={d.kind ? <Chip label={d.kind} /> : null}
          />
        ))}
        {data.designs.length === 0 && (
          <p className="font-mono text-sm text-muted">{t.noDesigns}</p>
        )}
      </div>
      <Eof />
    </>
  );
}

export function EducationPage() {
  const t = useTheme().def.text;
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <SectionHead name="school.sys" />
      <AccordionGroup>
      <div className="flex flex-col gap-2.5">
        {[...data.education].sort(byRecency).map((e) => (
          <AccordionCard
            key={e.institution}
            itemKey={e.institution}
            header={
              <>
                <span className="text-[1.1rem] font-bold t-card-title">{e.institution}</span>
                <span className="text-[0.95rem] italic opacity-90">{e.degree}</span>
                <span className="mt-1 font-mono t-meta-font text-[13px] opacity-90">
                  <span className="rounded-sm px-1.5 font-bold t-date-badge ">
                    {range(e.from, e.to)}
                  </span>
                  {e.detail ? ` · ${e.detail}` : ""}
                </span>
              </>
            }
          >
            {e.bullets.length > 0 ? (
              <Bullets items={e.bullets} />
            ) : (
              <p className="mt-2 text-sm text-muted">{t.noNotes}</p>
            )}
          </AccordionCard>
        ))}
      </div>
      </AccordionGroup>
      <Eof />
    </>
  );
}

/** Scoreboard: big values with small labels, right of the title or under it on phones. */
function Scores({ items, className }: { items: Score[]; className: string }) {
  return (
    <span className={`t-scores flex ${className}`}>
      {items.map((s) => (
        <span key={s.label} className="t-score">
          <span className="t-score-value">{s.value}</span>
          <span className="t-score-label">{s.label}</span>
        </span>
      ))}
    </span>
  );
}

/** A list of collapsible entries (string, or { title, bullets } with a dropdown). */
function DropList({ items, badge }: { items: Position[]; badge?: string }) {
  const t = useTheme().def.text;
  return (
    <AccordionGroup>
      <div className="flex flex-col gap-2.5">
        {items.map((p, i) => {
          const title = typeof p === "string" ? p : p.title;
          const bullets = typeof p === "string" ? [] : p.bullets ?? [];
          const scores = typeof p === "string" ? [] : p.scores ?? [];
          return (
            <AccordionCard
              key={i}
              itemKey={i}
              collapsible={bullets.length > 0}
              header={
                <>
                  <span className="flex items-baseline gap-2.5">
                    {badge && (
                      <span className="max-sm:hidden">
                        <Chip label={badge} tone={false} />
                      </span>
                    )}
                    <span className="text-[1.05rem] font-bold t-card-title">
                      <Bold text={title} />
                    </span>
                  </span>
                  {typeof p !== "string" && p.date && (
                    <span className="font-mono t-meta-font text-[13px] opacity-75">{ym(p.date)}</span>
                  )}
                  {scores.length > 0 && <Scores items={scores} className="sm:hidden" />}
                </>
              }
              right={scores.length > 0 ? <Scores items={scores} className="max-sm:hidden" /> : null}
            >
              {bullets.length > 0 && <Bullets items={bullets} />}
            </AccordionCard>
          );
        })}
        {items.length === 0 && (
          <p className="font-mono text-sm text-muted">{t.empty}</p>
        )}
      </div>
    </AccordionGroup>
  );
}

export function Extracurricular() {
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <SectionHead name="por.log" />
      <DropList items={data.positions} badge="POR" />
      <Eof />
    </>
  );
}

export function TestScores() {
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <SectionHead name="scores.dat" />
      <DropList items={data.testScores} />
      <Eof />
    </>
  );
}

export function Likes() {
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <SectionHead name="likes.cfg" />
      <DropList items={data.likes} badge="LIKE" />
      <Eof />
    </>
  );
}

export function Wins() {
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <SectionHead name="wins.bak" />
      <DropList items={data.achievements} badge="WIN" />
      <Eof />
    </>
  );
}

const resumeKey = (role: string) => role.toLowerCase();

export function Resume() {
  const t = useTheme().def.text;
  const { data, isLoading } = useProfile();
  // The open resume lives in the address, so the phone's Back button closes it.
  const [params, setParams] = useSearchParams();
  if (isLoading || !data) return <Loading />;
  const open = data.resume.downloads.find((r) => resumeKey(r.role) === params.get("view"));
  return (
    <>
      <SectionHead name="resume.doc" />
      <p className="mb-3 max-w-[60ch]">
        {t.resumeIntro}
      </p>
      <div className="flex flex-col flex-wrap gap-4 sm:flex-row">
        {data.resume.downloads.map((r) => (
          <button
            key={r.role}
            type="button"
            aria-haspopup="dialog"
            onClick={() => setParams({ view: resumeKey(r.role) })}
            className="flex min-w-[230px] cursor-pointer items-center gap-3 border-2 text-left !text-black t-download-primary px-4 py-3"
          >
            <FileText size={20} className="shrink-0" />
            <span className="flex flex-col items-start leading-tight">
              <span className="font-mono text-base font-bold uppercase tracking-wide">{r.role}</span>
              <span className="mt-0.5 font-body text-[13px] opacity-85">{r.label}</span>
            </span>
            <Eye size={18} className="ml-auto shrink-0" />
          </button>
        ))}
        {data.resume.source_typ && (
          <a
            href={data.resume.source_typ.href}
            download
            className="flex min-w-[230px] items-center gap-3 border-2 no-underline t-download px-4 py-3"
          >
            <FileCode size={20} className="shrink-0" />
            <span className="flex flex-col items-start leading-tight">
              <span className="font-mono text-base font-bold uppercase tracking-wide">{t.typstSource}</span>
              <span className="mt-0.5 font-body text-[13px] opacity-85">
                {data.resume.source_typ.label}
              </span>
            </span>
          </a>
        )}
        {data.resume.source_ltx && (
          <a
            href={data.resume.source_ltx.href}
            download
            className="flex min-w-[230px] items-center gap-3 border-2 no-underline t-download px-4 py-3"
          >
            <FileCode size={20} className="shrink-0" />
            <span className="flex flex-col items-start leading-tight">
              <span className="font-mono text-base font-bold uppercase tracking-wide">{t.latexSource}</span>
              <span className="mt-0.5 font-body text-[13px] opacity-85">
                {data.resume.source_ltx.label}
              </span>
            </span>
          </a>
        )}
      </div>
      {open && (
        <PdfViewer
          // the site's own copy, put there by syncResumes() in scripts/lib.mjs
          src={`/resume-${resumeKey(open.role)}.pdf`}
          title={`${data.profile.name} · ${open.label}`}
          downloadHref={open.href}
          onClose={() => setParams({}, { replace: true })}
        />
      )}
      <Eof />
    </>
  );
}

export function Contact() {
  const t = useTheme().def.text;
  const { data, isLoading } = useProfile();
  if (isLoading || !data) return <Loading />;
  const c = data.profile.contact;
  const direct = c.filter((x) => x.icon === "phone" || x.icon === "envelope");
  const networks = c.filter((x) => !["phone", "envelope"].includes(x.icon));
  const panel =
    "relative min-w-0 border t-panel bg-panel2 p-4 pt-5";
  const lbl =
    "absolute -top-2.5 left-2.5 bg-panel2 px-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-accent2";
  return (
    <>
      <SectionHead name="comm_link.proto" />
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <div className={panel}>
          <span className={lbl}>{t.mailer}</span>
          <ContactForm mailto={direct.find((x) => x.icon === "envelope")?.href} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <div className={panel}>
            <span className={lbl}>{t.direct}</span>
            {direct.map((x) => (
              <Row key={x.href} icon={x.icon} k={x.icon === "phone" ? "phone" : "email"} href={x.href} label={x.label ?? x.href} />
            ))}
          </div>
          <div className={panel}>
            <span className={lbl}>{t.networks}</span>
            {networks.map((x) => (
              <Row key={x.href} icon={x.icon} k={x.icon} href={x.href} label={x.label ?? x.href} external />
            ))}
          </div>
        </div>
      </div>
      <Eof />
    </>
  );
}

function Row({
  icon,
  k,
  href,
  label,
  external,
}: {
  icon: string;
  k: string;
  href: string;
  label: string;
  external?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 py-0.5 text-[13px]">
      <span className="inline-flex min-w-[92px] items-center gap-1.5 font-mono text-[11px] uppercase text-accent2">
        <Icon name={icon} /> {k}
      </span>
      <a className="min-w-0 py-1 [overflow-wrap:anywhere]" href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined}>
        {label}
      </a>
    </div>
  );
}

function ContactForm({ mailto }: { mailto?: string }) {
  const t = useTheme().def.text;
  const [f, setF] = useState({ name: "", email: "", message: "" });
  const [state, setState] = useState<"idle" | "sending" | "ok" | "invalid" | "badEmail" | "signIn" | "err">("idle");
  const [website, setWebsite] = useState("");
  const [credential, setCredential] = useState("");
  const opened = useRef(Date.now());
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    try {
      // the server takes anything sent within 2 seconds of opening the form for a bot
      const early = 2100 - (Date.now() - opened.current);
      if (early > 0) await new Promise((r) => setTimeout(r, early));
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...f, website, credential, elapsed: Date.now() - opened.current }),
      });
      // "mock" means no mail account is connected, so nothing was delivered
      const reply = await res.json();
      const sent = res.ok && reply.status === "sent";
      setState(sent ? "ok" : res.status === 401 ? "signIn" : res.status !== 422 ? "err" : reply.field === "email" ? "badEmail" : "invalid");
      if (sent) setF({ name: "", email: "", message: "" });
    } catch {
      setState("err");
    }
  };
  const field =
    "mt-1 mb-3 block w-full border-2 t-field bg-white px-2.5 py-2 font-[family-name:var(--font-code)] text-[13px] text-fg outline-none focus:outline focus:outline-2 focus:outline-accent2";
  return (
    <form onSubmit={submit}>
      {GOOGLE_CLIENT_ID && (
        <div className="mb-3">
          <p className="mb-1.5 font-mono text-xs text-muted">{t.signInHint}</p>
          <GoogleSignIn
            onSignIn={(user) => {
              setCredential(user.credential);
              setF((old) => ({ ...old, name: old.name || user.name, email: user.email }));
              setState("idle");
            }}
          />
        </div>
      )}
      {(["name", "email", "message"] as const).map(
        (key) => {
          const [lbl, ph] = t.fields[key];
          const common = {
            required: true,
            placeholder: ph,
            value: (f as Record<string, string>)[key],
            onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setF({ ...f, [key]: e.target.value }),
          };
          return (
            <label key={key} className="block font-mono text-xs uppercase tracking-wide text-accent2">
              &gt; {lbl}
              {key === "message" ? (
                <textarea className={`${field} min-h-[110px]`} minLength={5} maxLength={5000} {...common} />
              ) : (
                <input className={field} type={key === "email" ? "email" : "text"} autoComplete={key} {...common} />
              )}
            </label>
          );
        },
      )}
      {/* bait for bots: people never see it */}
      <div aria-hidden="true" className="absolute left-[-9999px] h-px w-px overflow-hidden">
        <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-accent before:content-['●_']">
          {t.ready}
        </span>
        <button
          className="border-2 t-submit bg-accent2 px-4 py-2 font-mono text-sm font-bold uppercase tracking-wider disabled:opacity-60"
          disabled={state === "sending"}
        >
          {state === "sending" ? t.sending : t.send}
        </button>
      </div>
      {state === "ok" && <p className="mt-2 font-mono text-xs text-muted">{t.sent}</p>}
      {(state === "invalid" || state === "badEmail" || state === "signIn") && (
        <p role="alert" className="mt-2 font-mono text-xs text-muted">{t[state]}</p>
      )}
      {state === "err" && (
        <p className="mt-2 font-mono text-xs text-muted">
          {t.failed}{" "}
          {mailto && <a href={`${mailto}?body=${encodeURIComponent(f.message)}`}>{t.useEmail}</a>}
        </p>
      )}
    </form>
  );
}

export function NotFound() {
  const t = useTheme().def.text;
  return (
    <>
      <SectionHead name="404" />
      <p>{t.notFound}</p>
      <p className="mt-2">
        <Link to="/">{t.backHome}</Link>
      </p>
    </>
  );
}
