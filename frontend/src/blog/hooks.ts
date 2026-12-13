import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import type { BlogPost } from "../types";

/** Tab title and description while a post is open. */
export function usePostMeta(post: BlogPost | undefined, title?: string) {
  useEffect(() => {
    if (!post) return;
    document.title = title ? `${title} · ${post.title}` : post.title;
    const m = document.querySelector('meta[name="description"]');
    const before = m?.getAttribute("content") ?? "";
    m?.setAttribute("content", post.summary);
    return () => m?.setAttribute("content", before);
  }, [post, title]);
}

/** Jump to the #heading in the URL once the content exists, else to the top. */
export function useScrollToHash(ready: unknown) {
  const { pathname, hash, key } = useLocation();
  useEffect(() => {
    if (!ready) return;
    const el = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (el) el.scrollIntoView();
    else window.scrollTo({ top: 0, behavior: "instant" });
  }, [ready, pathname, hash, key]);
}

/** Id of the last heading scrolled past, for highlighting it in the sidebar. */
export function useCurrentHeading(ids: string[]) {
  const [current, setCurrent] = useState<string | undefined>();
  const list = ids.join(" ");
  useEffect(() => {
    const update = () => {
      let found: string | undefined;
      for (const id of list.split(" ")) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < 120) found = id;
      }
      setCurrent(found);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [list]);
  return current;
}
