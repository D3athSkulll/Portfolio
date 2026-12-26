import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Chapter } from "../types";
import { text } from "./text";

interface Section {
  to: string;
  chapter: string;
  heading: string;
  body: string;
}

/** Cut every chapter into heading-sized sections of plain text. */
function sections(base: string, chapters: Chapter[]): Section[] {
  const out: Section[] = [];
  for (const c of chapters) {
    const to = `${base}/${c.slug}`;
    let cur: Section = { to, chapter: c.title, heading: c.title, body: "" };
    const doc = new DOMParser().parseFromString(c.html ?? "", "text/html");
    for (const el of Array.from(doc.body.children)) {
      if (/^H[1-4]$/.test(el.tagName)) {
        if (cur.body) out.push(cur);
        cur = { to: `${to}#${el.id}`, chapter: c.title, heading: el.textContent ?? "", body: "" };
      } else cur.body += ` ${el.textContent ?? ""}`;
    }
    out.push(cur);
  }
  return out;
}

export function Search({ base, chapters, onClose }: { base: string; chapters?: Chapter[]; onClose: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const index = useMemo(() => sections(base, chapters ?? []), [base, chapters]);

  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return index
      .flatMap((s) => {
        const all = `${s.heading} ${s.body}`.toLowerCase();
        if (!words.every((w) => all.includes(w))) return [];
        const i = Math.max(0, s.body.toLowerCase().indexOf(words[0]) - 40);
        return [
          {
            ...s,
            snippet: (i ? "…" : "") + s.body.slice(i, i + 120).trim(),
            score: words.filter((w) => s.heading.toLowerCase().includes(w)).length,
          },
        ];
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
  }, [index, q]);

  useEffect(() => setAt(0), [q]);

  // Enter pressed while the text is still loading opens the first hit once it is there
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!entered || !chapters) return;
    setEntered(false);
    if (!hits[0]) return;
    navigate(hits[0].to);
    onClose();
  }, [entered, chapters, hits, navigate, onClose]);

  return (
    <div
      className="b-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="b-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={text.searchChapters}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <input
          className="b-input"
          autoFocus
          value={q}
          placeholder={text.searchChapters}
          aria-label={text.searchChapters}
          onChange={(e) => {
            setQ(e.target.value);
            setEntered(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAt((i) => Math.max(0, Math.min(i + 1, hits.length - 1)));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAt((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && hits[at]) {
              navigate(hits[at].to);
              onClose();
            } else if (e.key === "Enter" && !chapters) setEntered(true);
          }}
        />
        {!chapters && <p className="b-muted" role="status">{text.loading}</p>}
        <ul className="b-results">
          {hits.map((h, i) => (
            <li key={h.to}>
              <Link
                to={h.to}
                aria-selected={i === at}
                ref={(el) => {
                  if (i === at) el?.scrollIntoView({ block: "nearest" });
                }}
                onMouseEnter={() => setAt(i)}
                onClick={onClose}
              >
                <strong>{h.heading}</strong>
                <span className="b-muted"> · {h.chapter}</span>
                <br />
                {h.snippet}
              </Link>
            </li>
          ))}
        </ul>
        {q.trim() && !hits.length && <p className="b-muted">{text.noResults}</p>}
        <p className="b-muted">{text.searchKeys}</p>
      </div>
    </div>
  );
}
