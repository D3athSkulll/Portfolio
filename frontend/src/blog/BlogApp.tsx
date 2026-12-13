import type { ReactNode } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { useBlogIndex } from "../api";
import { Status, useBlogDocument } from "./Shell";
import { Workspace } from "./Workspace";
import { Landing, PostList } from "./Lists";
import { ArticleReader } from "./Article";
import { ProjectReader } from "./Project";
import { sectionPath } from "./paths";
import { text } from "./text";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/jetbrains-mono/wght-italic.css";
import "./theme.css";

/** Links shared before the split looked like /blog/<slug>. */
function OldLink() {
  const { slug } = useParams();
  const { data, isLoading } = useBlogIndex();
  if (isLoading) return <Status message={text.loading} />;
  const post = data?.find((p) => p.slug === slug);
  return <Navigate to={post ? `${sectionPath(post.kind)}/${post.slug}` : "/blog"} replace />;
}

export default function BlogApp() {
  const chrome = useBlogDocument();
  const framed = (page: ReactNode) => <Workspace chrome={chrome}>{page}</Workspace>;
  return (
    <Routes>
      <Route index element={framed(<Landing />)} />
      <Route path="articles" element={framed(<PostList key="article" kind="article" />)} />
      <Route path="articles/:slug" element={<ArticleReader {...chrome} />} />
      <Route path="projects" element={framed(<PostList key="project" kind="project" />)} />
      <Route path="projects/:slug" element={<ProjectReader {...chrome} />} />
      <Route path="projects/:slug/:chapter" element={<ProjectReader {...chrome} />} />
      <Route path=":slug" element={<OldLink />} />
      <Route path="*" element={<Navigate to="/blog" replace />} />
    </Routes>
  );
}
