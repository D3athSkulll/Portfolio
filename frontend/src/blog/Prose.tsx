import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lightbox, type Picture } from "./Lightbox";
import { text } from "./text";

/** Rendered markdown plus its behaviour: openable images, copy buttons, in-app links. */
export function Prose({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [picture, setPicture] = useState<Picture | null>(null);
  const markup = useMemo(() => ({ __html: html }), [html]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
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
          if (open(e.target)) return;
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
