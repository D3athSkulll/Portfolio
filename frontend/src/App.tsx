import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import { Loading } from "./components/Section";
import { useTheme } from "./theme";
import {
  Home,
  Experience,
  Projects,
  Collaborations,
  Skills,
  Designs,
  EducationPage,
  Extracurricular,
  TestScores,
  Likes,
  Wins,
  Resume,
  Contact,
  NotFound,
} from "./pages";

// Optional per-theme background. Mounted OUTSIDE <Layout> so it can dim the
// portfolio (SPACE play mode) without dimming itself.
function ThemeBackground() {
  const { def } = useTheme();
  if (!def.Background) return null;
  return (
    <Suspense fallback={null}>
      <def.Background />
    </Suspense>
  );
}

const OpenSource = lazy(() => import("./OpenSource"));
// The blog has its own layout and theme, so it lives outside the portfolio shell.
const BlogApp = lazy(() => import("./blog/BlogApp"));

function Site() {
  const { pathname } = useLocation();
  if (pathname === "/blog" || pathname.startsWith("/blog/")) {
    return (
      <Suspense fallback={null}>
        <Routes>
          <Route path="/blog/*" element={<BlogApp />} />
        </Routes>
      </Suspense>
    );
  }
  return (
    <>
      <ThemeBackground />
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/experience" element={<Experience />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/collaborations" element={<Collaborations />} />
          <Route path="/open-source/:org?" element={<Suspense fallback={<Loading />}><OpenSource /></Suspense>} />
          <Route path="/skills" element={<Skills />} />
          <Route path="/designs" element={<Designs />} />
          <Route path="/education" element={<EducationPage />} />
          <Route path="/test-scores" element={<TestScores />} />
          <Route path="/extracurricular" element={<Extracurricular />} />
          <Route path="/wins" element={<Wins />} />
          <Route path="/likes" element={<Likes />} />
          <Route path="/resume" element={<Resume />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Site />
    </BrowserRouter>
  );
}
