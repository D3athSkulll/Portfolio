import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, List, Menu, Search as SearchIcon } from "lucide-react";
import { useBlogPost, useChapter, useProject } from "../api";
import type { Chapter } from "../types";
import { Bar, Status, type Chrome } from "./Shell";
import { Prose } from "./Prose";
import { Search } from "./Search";
import { Meta } from "./Article";
import { useCurrentHeading, usePostMeta, useScrollToHash } from "./hooks";
import { sectionPath } from "./paths";
import { text } from "./text";

/** For each chapter, the slugs of the chapters it sits under. */
function ancestors(chapters: Chapter[]) {
  const open: Chapter[] = [];
  return chapters.map((c) => {
    while (open.length && open[open.length - 1].level >= c.level) open.pop();
    const above = open.map((p) => p.slug);
    open.push(c);
    return above;
  });
}

/** A chapter's sub-headings; its own title is already in the chapter list. */
const subheads = (c?: Chapter) => c?.toc.filter((t) => t.level <= 3 && t.text !== c.title) ?? [];

const narrow = () => window.matchMedia("(max-width: 900px)").matches;

/** "Main title: the rest" is shown as a title with a subtitle under it. */
function Title({ text: full }: { text: string }) {
  const cut = full.indexOf(": ");
  return (
    <header className="b-head">
      <h1 className="b-title">{cut > 0 ? full.slice(0, cut) : full}</h1>
      {cut > 0 && <p className="b-subtitle">{full.slice(cut + 2)}</p>}
    </header>
  );
}

export function ProjectReader(chrome: Chrome) {
  const { slug = "", chapter } = useParams();
  const { data: post, isLoading, error } = useProject(slug);
  const navigate = useNavigate();
  const { key } = useLocation();
  const [side, setSide] = useState(() => !narrow());
  const [searching, setSearching] = useState(false);
  // only matters where the right panel is a drawer
  const [outline, setOutline] = useState(false);

  const base = `${sectionPath("project")}/${slug}`;
  const chapters = post?.chapters ?? [];
  const found = chapter ? chapters.findIndex((c) => c.slug === chapter) : 0;
  const i = Math.max(0, found);
  const current = chapters[i];
  const { html, error: chapterError } = useChapter(slug, current, chapters[i + 1]);
  // searching needs the text of every chapter
  const whole = useBlogPost(slug, searching && !!current && current.html === undefined);
  const to = (n: number) => `${base}/${chapters[n].slug}`;
  const above = ancestors(chapters);
  // the branch being read is open by default; a click on its arrow overrides that
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const reached = current ? [...above[i], current.slug] : [];
  const isOpen = (s: string) => toggled[s] ?? reached.includes(s);
  const heads = subheads(current);
  // keep the column on every chapter so the text does not shift sideways
  const hasOutline = chapters.some((c) => subheads(c).length > 0);
  const reading = useCurrentHeading(heads.map((t) => t.id));

  usePostMeta(post, current?.title);
  // arriving in a branch that was closed by hand opens it again
  const path = reached.join(" ");
  useEffect(() => {
    setToggled((t) => Object.fromEntries(Object.entries(t).filter(([s, v]) => v || !path.split(" ").includes(s))));
  }, [path]);
  useScrollToHash(html === undefined ? undefined : current?.slug);

  // drawers close after picking something
  useEffect(() => {
    if (narrow()) setSide(false);
    setOutline(false);
  }, [key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || searching) return;
      // leave form fields, the image viewer and scrollable blocks alone
      if ((e.target as HTMLElement).closest?.("input, textarea, [role=dialog], pre, table")) return;
      if (document.querySelector(".b-viewer")) return;
      if (e.key === "Escape") setOutline(false);
      else if (e.key === "/" || e.key === "s") {
        e.preventDefault();
        setSearching(true);
      } else if (e.key === "ArrowLeft" && i > 0) navigate(to(i - 1));
      else if (e.key === "ArrowRight" && i < chapters.length - 1) navigate(to(i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (post && post.kind !== "project") return <Navigate to={`${sectionPath(post.kind)}/${slug}`} replace />;
  if (post && chapter && found < 0) return <Navigate to={base} replace />;

  return (
    <div className={`b-reader${side ? " b-has-side" : ""}${hasOutline ? " b-has-outline" : ""}`}>
      {side && post && (
        <>
          <button className="b-scrim" aria-label={text.close} onClick={() => setSide(false)} />
          <nav className="b-side" aria-label={text.contents}>
            <Link className="b-side-back" to={sectionPath("project")}>
              ← {text.allProjects}
            </Link>
            <p className="b-side-label">{text.contents}</p>
            <ol className="b-chapters">
              {chapters.map((c, n) =>
                above[n].every(isOpen) ? (
                  <li key={c.slug} style={{ marginLeft: (c.level - 1) * 20 }}>
                    <Link to={to(n)} aria-current={n === i ? "page" : undefined}>
                      <span>{c.title.split(": ")[0]}</span>
                    </Link>
                    {(chapters[n + 1]?.level ?? 0) > c.level && (
                      <button
                        type="button"
                        className="b-drop"
                        onClick={() => setToggled((t) => ({ ...t, [c.slug]: !isOpen(c.slug) }))}
                        aria-expanded={isOpen(c.slug)}
                        aria-label={`${text.subchapters} ${c.title}`}
                      >
                        <ChevronRight size={16} />
                      </button>
                    )}
                  </li>
                ) : null,
              )}
            </ol>
          </nav>
        </>
      )}
      <div className="b-main">
        <Bar
          {...chrome}
          title={post?.title}
          start={
            <button className="b-icon" onClick={() => setSide((s) => !s)} aria-expanded={side} aria-label={text.contents}>
              <Menu size={18} />
            </button>
          }
          end={
            <button className="b-icon" onClick={() => setSearching(true)} aria-label={text.searchChapters}>
              <SearchIcon size={18} />
            </button>
          }
          right={
            heads.length > 0 && (
              <button
                className="b-icon b-outline-toggle"
                onClick={() => setOutline((o) => !o)}
                aria-expanded={outline}
                aria-label={text.onThisPage}
              >
                <List size={18} />
              </button>
            )
          }
        />
        {isLoading ? (
          <Status message={text.loading} />
        ) : error || !post || !current ? (
          <Status message={text.missing} />
        ) : (
          <main className="b-page">
            {i === 0 && (
              <>
                <Title text={post.title} />
                <Meta post={post} />
              </>
            )}
            {/* chapters split from headings already begin with their title */}
            {i > 0 && !/^\s*<h[1-6]/.test(html ?? "") && <Title text={current.title} />}
            {html !== undefined ? (
              <Prose key={`${slug}/${current.slug}`} html={html} />
            ) : (
              <p className="b-muted" role="status">
                {chapterError ? text.missing : text.loading}
              </p>
            )}
            {i > 0 && (
              <Link className="b-arrow b-arrow-prev" to={to(i - 1)} aria-label={`${text.prev}: ${chapters[i - 1].title}`}>
                <ChevronLeft size={36} />
              </Link>
            )}
            {i < chapters.length - 1 && (
              <Link className="b-arrow b-arrow-next" to={to(i + 1)} aria-label={`${text.next}: ${chapters[i + 1].title}`}>
                <ChevronRight size={36} />
              </Link>
            )}
            <nav className="b-chapnav">
              {i > 0 ? (
                <Link className="b-chaplink" to={to(i - 1)}>
                  <span>← {text.prev}</span>
                  {chapters[i - 1].title}
                </Link>
              ) : (
                <span />
              )}
              {i < chapters.length - 1 && (
                <Link className="b-chaplink" to={to(i + 1)}>
                  <span>{text.next} →</span>
                  {chapters[i + 1].title}
                </Link>
              )}
            </nav>
          </main>
        )}
      </div>
      {hasOutline && (
        <>
          {outline && <button className="b-scrim b-scrim-outline" aria-label={text.close} onClick={() => setOutline(false)} />}
          <nav className={`b-outline${outline ? " is-open" : ""}`} aria-label={text.onThisPage}>
            {heads.length > 0 && (
              <>
                <p className="b-side-label">{text.onThisPage}</p>
                <ol>
                  {heads.map((t) => (
                    <li key={t.id} style={{ marginLeft: Math.max(0, t.level - 2) * 14 }}>
                      <Link to={`${to(i)}#${t.id}`} aria-current={t.id === reading ? "location" : undefined}>
                        {t.text}
                      </Link>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </nav>
        </>
      )}
      {searching && (
        <Search
          base={base}
          chapters={current?.html === undefined ? whole.data?.chapters : chapters}
          onClose={() => setSearching(false)}
        />
      )}
    </div>
  );
}
