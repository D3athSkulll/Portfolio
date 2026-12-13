import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useBlogIndex } from "../api";
import type { BlogIndexEntry, BlogKind } from "../types";
import { Brand, Status } from "./Shell";
import { sectionPath } from "./paths";
import { text } from "./text";

/** One card per post: title, subtitle and date. */
function PostCards({ posts }: { posts: BlogIndexEntry[] }) {
  return (
    <ul className="b-posts">
      {posts.map((p) => (
        <li key={p.slug} className={`b-post b-kind-${p.kind}`}>
          <div className="b-post-body">
            <h3>
              <Link to={`${sectionPath(p.kind)}/${p.slug}`}>{p.title}</Link>
            </h3>
            <p className="b-post-sub">{p.summary}</p>
          </div>
          <time className="b-date" dateTime={p.date}>
            {p.date}
          </time>
        </li>
      ))}
    </ul>
  );
}

/** Splits newest-first posts under a heading per year. */
function PostsByYear({ posts }: { posts: BlogIndexEntry[] }) {
  const years = [...new Set(posts.map((p) => p.date.slice(0, 4)))];
  return (
    <>
      {years.map((year) => (
        <section key={year}>
          <h2 className="b-label">{year}</h2>
          <PostCards posts={posts.filter((p) => p.date.startsWith(year))} />
        </section>
      ))}
    </>
  );
}

export function Landing() {
  const { data } = useBlogIndex();
  useEffect(() => {
    document.title = text.brand;
  }, []);
  const count = (kind: BlogKind) => data?.filter((p) => p.kind === kind).length ?? 0;
  return (
    <main className="b-page">
      <h1 className="b-title b-hero">
        <Brand />
      </h1>
      <p className="b-subtitle">{text.intro}</p>
      <div className="b-choices">
        <Link className="b-choice b-kind-project" to={sectionPath("project")}>
          <strong>{text.projects}</strong>
          <span>{text.projectsHint}</span>
          <span className="b-muted">{count("project")}</span>
        </Link>
        <Link className="b-choice b-kind-article" to={sectionPath("article")}>
          <strong>{text.articles}</strong>
          <span>{text.articlesHint}</span>
          <span className="b-muted">{count("article")}</span>
        </Link>
      </div>
      {data && data.length > 0 && (
        <>
          <h2 className="b-label">{text.latest}</h2>
          <PostCards posts={data.slice(0, 4)} />
        </>
      )}
    </main>
  );
}

export function PostList({ kind }: { kind: BlogKind }) {
  const { data, isLoading, error } = useBlogIndex();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const title = kind === "project" ? text.projects : text.articles;

  useEffect(() => {
    document.title = `${title} · ${text.brand}`;
  }, [title]);

  const posts = useMemo(() => (data ?? []).filter((p) => p.kind === kind), [data, kind]);
  const tags = useMemo(() => [...new Set(posts.flatMap((p) => p.tags))].sort(), [posts]);
  const needle = q.trim().toLowerCase();
  const shown = posts.filter(
    (p) =>
      (!tag || p.tags.includes(tag)) &&
      (!needle || `${p.title} ${p.summary} ${p.tags.join(" ")}`.toLowerCase().includes(needle)),
  );

  if (isLoading) return <Status message={text.loading} />;
  if (error || !data) return <Status message={text.broken} />;

  return (
    <main className="b-page">
      <h1 className="b-title">{title}</h1>
      <p className="b-subtitle">{kind === "project" ? text.projectsHint : text.articlesHint}</p>
      <input
        className="b-input"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={text.search}
        aria-label={text.search}
      />
      <div className="b-tags">
        {[null, ...tags].map((t) => (
          <button key={t ?? ""} className="b-btn" aria-pressed={tag === t} onClick={() => setTag(t)}>
            {t ?? text.allTags}
          </button>
        ))}
      </div>
      <PostsByYear posts={shown} />
      {!shown.length && <p className="b-muted">{text.noResults}</p>}
    </main>
  );
}
