import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lightbox, type Picture } from "./Lightbox";
import { foldFigures, toggleFigure } from "./figures";
import { text } from "./text";

/** KaTeX is large, so it is only fetched for pages that actually have formulas. */
function typeset(root: HTMLElement) {
  const formulas = root.querySelectorAll<HTMLElement>(".math:not([data-tex])");
  if (!formulas.length) return;
  void Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([{ default: katex }]) => {
    formulas.forEach((el) => {
      if (el.dataset.tex !== undefined) return;
      el.dataset.tex = el.textContent ?? "";
      katex.render(el.dataset.tex, el, {
        displayMode: el.classList.contains("math-display"),
        throwOnError: false,
      });
    });
  });
}

/** Marks centred verses (lines split by <br>) and notes their longest line, so CSS can size them to never wrap. */
function fitPoems(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('div[align="center"]').forEach((div) => {
    const verses = Array.from(div.children).filter((p) => p.tagName === "P" && p.querySelectorAll("br").length > 1);
    if (!verses.length) return;
    const lines = verses.flatMap((p) => p.innerHTML.split(/<br\s*\/?>/)).map((l) => l.replace(/<[^>]+>/g, "").trim().length);
    div.classList.add("b-poem");
    div.style.setProperty("--line", String(Math.max(...lines)));
  });
}

/** Rendered markdown plus its behaviour: formulas, openable images, copy buttons, in-app links. */
export function Prose({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [picture, setPicture] = useState<Picture | null>(null);
  // pictures further down wait until the reader gets near them
  const markup = useMemo(
    () => ({ __html: foldFigures(html).replace(/<img (?![^>]*loading=)/g, '<img loading="lazy" decoding="async" ') }),
    [html],
  );

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    typeset(root);
    fitPoems(root);
    // links that leave the site open in a new tab, so the reader keeps their place
    root.querySelectorAll<HTMLAnchorElement>('a[href^="http"]').forEach((a) => {
      if (a.host === window.location.host) return;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    });
    root.querySelectorAll("img").forEach((img) => {
      if (img.closest("a")) return;
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.title ||= text.openImage;
    });
    root.querySelectorAll("pre").forEach((pre) => {
      if (pre.parentElement?.classList.contains("b-code")) return;
      const box = document.createElement("div");
      box.className = "b-code";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "b-copy";
      button.textContent = text.copy;
      button.onclick = () => {
        navigator.clipboard?.writeText(pre.textContent ?? "").then(() => {
          button.textContent = text.copied;
          window.setTimeout(() => (button.textContent = text.copy), 1500);
        });
      };
      pre.replaceWith(box);
      box.append(pre, button);
    });
  }, [markup]);

  const open = (el: EventTarget) => {
    if (!(el instanceof HTMLImageElement) || el.closest("a")) return false;
    setPicture({ src: el.currentSrc || el.src, alt: el.alt });
    return true;
  };

  return (
    <>
      <div
        ref={ref}
        className="b-prose"
        dangerouslySetInnerHTML={markup}
        onClick={(e) => {
          if (toggleFigure(e.target) || open(e.target)) return;
          const href = (e.target as HTMLElement).closest("a")?.getAttribute("href");
          if (!href?.startsWith("/blog/")) return;
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          navigate(href);
        }}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && open(e.target)) e.preventDefault();
        }}
      />
      {picture && <Lightbox picture={picture} onClose={() => setPicture(null)} />}
    </>
  );
}
