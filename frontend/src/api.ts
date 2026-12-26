import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BlogIndexEntry, BlogPost, Chapter, Profile } from "./types";

// On static hosts (Vercel) the data files are served as plain assets; with the
// Axum backend they come from /api/*. Toggled by VITE_STATIC_DATA at build time.
const STATIC = import.meta.env.VITE_STATIC_DATA === "true";
const PROFILE_URL = STATIC ? "/profile.json" : "/api/profile";
const BLOG_INDEX_URL = STATIC ? "/blog-index.json" : "/api/blog";
const blogPostUrl = (slug: string) => (STATIC ? `/blog/${slug}.json` : `/api/blog/${slug}`);

declare global {
  interface Window {
    /** Requests index.html already made for this page. */
    __EARLY__?: Record<string, Promise<Response>>;
  }
}

async function get<T>(url: string): Promise<T> {
  const early = window.__EARLY__?.[url];
  if (early) delete window.__EARLY__![url];
  const res = await (early?.catch(() => fetch(url)) ?? fetch(url));
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json() as Promise<T>;
}

export const useProfile = () =>
  useQuery({ queryKey: ["profile"], queryFn: () => get<Profile>(PROFILE_URL) });

export const useBlogIndex = () =>
  useQuery({ queryKey: ["blog"], queryFn: () => get<BlogIndexEntry[]>(BLOG_INDEX_URL) });

export const useBlogPost = (slug: string, enabled = true) =>
  useQuery({
    queryKey: ["blog", slug],
    queryFn: () => get<BlogPost>(blogPostUrl(slug)),
    enabled,
  });

/**
 * A project to read. On static hosts it arrives without the chapter texts, which
 * `useChapter` fetches one at a time; the Axum backend sends everything at once.
 */
export const useProject = (slug: string) =>
  useQuery({
    queryKey: ["blog", slug, "outline"],
    queryFn: () => get<BlogPost>(STATIC ? `/blog/${slug}.outline.json` : blogPostUrl(slug)),
  });

const chapterQuery = (slug: string, chapter: string) => ({
  queryKey: ["blog", slug, "chapter", chapter],
  queryFn: () => get<{ html: string }>(`/blog/${slug}/${chapter}.json`),
  staleTime: Infinity,
});

/** The text of `current`; once it is there, `next` is fetched so turning the page is instant. */
export function useChapter(slug: string, current?: Chapter, next?: Chapter) {
  const client = useQueryClient();
  const fetched = useQuery({
    ...chapterQuery(slug, current?.slug ?? ""),
    enabled: !!current && current.html === undefined,
  });
  const html = current?.html ?? fetched.data?.html;
  const ahead = html !== undefined && next && next.html === undefined ? next.slug : undefined;
  useEffect(() => {
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (ahead && !saver) void client.prefetchQuery(chapterQuery(slug, ahead));
  }, [client, slug, ahead]);
  return { html, error: fetched.error };
}
