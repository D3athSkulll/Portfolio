import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Menu, Search as SearchIcon } from "lucide-react";
import { useBlogPost } from "../api";
import type { Chapter } from "../types";
import { Bar, Status, type Chrome } from "./Shell";
import { Prose } from "./Prose";
import { Search } from "./Search";
import { Meta } from "./Article";
import { useCurrentHeading, usePostMeta, useScrollToHash } from "./hooks";
import { sectionPath } from "./paths";
import { text } from "./text";

/** "1", "1.1", "1.1.2" … from each chapter's depth. */
function numbers(chapters: Chapter[]) {
  const counts: number[] = [];
  return chapters.map((c) => {
    counts.length = c.level;
    for (let i = 0; i < c.level - 1; i++) counts[i] ||= 1;
    counts[c.level - 1] = (counts[c.level - 1] ?? 0) + 1;
    return counts.join(".");
  });
}

const narrow = () => window.matchMedia("(max-width: 900px)").matches;

export function ProjectReader(chrome: Chrome) {
  const { slug = "", chapter } = useParams();
  const { data: post, isLoading, error } = useBlogPost(slug);
  const navigate = useNavigate();
  const { key } = useLocation();
  const [side, setSide] = useState(() => !narrow());
  const [searching, setSearching] = useState(false);

  const base = `${sectionPath("project")}/${slug}`;
  const chapters = post?.chapters ?? [];
  const found = chapter ? chapters.findIndex((c) => c.slug === chapter) : 0;
  const i = Math.max(0, found);
  const current = chapters[i];
  const to = (n: number) => `${base}/${chapters[n].slug}`;
  const nums = numbers(chapters);
  // the chapter's own title is already listed, so skip that heading
  const heads = current?.toc.filter((t) => t.level <= 3 && t.text !== current.title) ?? [];
  const reading = useCurrentHeading(heads.map((t) => t.id));

  usePostMeta(post, current?.title);
  useScrollToHash(current?.slug);

  // the drawer closes after picking something on a phone
  useEffect(() => {
    if (narrow()) setSide(false);
  }, [key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || searching) return;
      // leave form fields, the image viewer and scrollable blocks alone
      if ((e.target as HTMLElement).closest?.("input, textarea, [role=dialog], pre, table")) return;
      if (document.querySelector(".b-viewer")) return;
      if (e.key === "/" || e.key === "s") {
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
    <div className={`b-reader${side ? " b-has-side" : ""}`}>
      {side && post && (
        <>
          <button className="b-scrim" aria-label={text.close} onClick={() => setSide(false)} />
          <nav className="b-side" aria-label={text.contents}>
            <Link className="b-side-back" to={sectionPath("project")}>
              ← {text.allProjects}
            </Link>
            <p className="b-side-label">{text.contents}</p>
            <ol className="b-chapters">
              {chapters.map((c, n) => (
                <li key={c.slug} style={{ marginLeft: (c.level - 1) * 20 }}>
                  <Link to={to(n)} aria-current={n === i ? "page" : undefined}>
                    <span className="b-num">{nums[n]}.</span>
                    <span>{c.title}</span>
                  </Link>
                  {n === i && heads.length > 0 && (
                    <ol className="b-heads">
                      {heads.map((t) => (
                        <li key={t.id} style={{ marginLeft: Math.max(0, t.level - 2) * 16 }}>
                          <Link to={`${to(n)}#${t.id}`} aria-current={t.id === reading ? "location" : undefined}>
                            {t.text}
                          </Link>
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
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
        />
        {isLoading ? (
          <Status message={text.loading} />
        ) : error || !post || !current ? (
          <Status message={text.missing} />
        ) : (
          <main className="b-page">
            {i === 0 && (
              <>
                <h1 className="b-title">{post.title}</h1>
                <Meta post={post} />
              </>
            )}
            <Prose key={`${slug}/${current.slug}`} html={current.html} />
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
      {searching && <Search base={base} chapters={chapters} onClose={() => setSearching(false)} />}
    </div>
  );
}
