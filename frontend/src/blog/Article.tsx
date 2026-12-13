import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useBlogPost } from "../api";
import type { BlogPost } from "../types";
import { Bar, Status, type Chrome } from "./Shell";
import { Prose } from "./Prose";
import { usePostMeta, useScrollToHash } from "./hooks";
import { sectionPath } from "./paths";
import { text } from "./text";

export function Meta({ post }: { post: BlogPost }) {
  return (
    <>
      <p className="b-lede">{post.summary}</p>
      <div className="b-meta b-muted">
        <span className="b-date">{post.date}</span>
        <span>
          {post.readingMinutes} {text.minRead}
        </span>
        {post.tags.map((t) => (
          <span key={t} className="b-chip">
            {t}
          </span>
        ))}
      </div>
    </>
  );
}

export function ArticleReader(chrome: Chrome) {
  const { slug = "" } = useParams();
  const { data: post, isLoading, error } = useBlogPost(slug);
  const { hash, key } = useLocation();
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [slug]);
  usePostMeta(post);

  const pages = post?.pages.length ? post.pages : [post?.html ?? ""];
  // a #heading link may point at another page of the article
  useEffect(() => {
    if (!post || !hash) return;
    const id = decodeURIComponent(hash.slice(1));
    const i = post.pages.findIndex((h) => h.includes(`id="${id}"`));
    if (i >= 0) setPage(i + 1);
  }, [post, hash, key]);
  const current = Math.min(page, pages.length);
  useScrollToHash(post ? `${slug}:${current}` : null);

  if (post && post.kind !== "article") return <Navigate to={`${sectionPath(post.kind)}/${slug}`} replace />;

  return (
    <>
      <Bar
        {...chrome}
        start={
          <Link className="b-icon" to={sectionPath("article")} aria-label={text.allArticles}>
            <ArrowLeft size={18} />
          </Link>
        }
      />
      {isLoading ? (
        <Status message={text.loading} />
      ) : error || !post ? (
        <Status message={text.missing} />
      ) : (
        <main className="b-page">
          <h1 className="b-title">{post.title}</h1>
          <Meta post={post} />
          {post.toc.length > 1 && (
            <nav className="b-toc">
              <strong>{text.onThisPage}</strong>
              <ul>
                {post.toc.map((t) => (
                  <li key={t.id} style={{ marginLeft: Math.max(0, t.level - 2) * 14 }}>
                    <Link to={`#${t.id}`}>{t.text}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <Prose key={`${slug}:${current}`} html={pages[current - 1]} />
          {pages.length > 1 && (
            <nav className="b-pager" aria-label="pagination">
              {pages.map((_, i) => (
                <button
                  key={i}
                  className="b-btn"
                  aria-pressed={i + 1 === current}
                  onClick={() => {
                    setPage(i + 1);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </nav>
          )}
        </main>
      )}
    </>
  );
}
