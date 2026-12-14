import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Home, Moon, Sun } from "lucide-react";
import { dismissBoot } from "../boot";
import { text } from "./text";

type Mode = "light" | "dark";

const initialMode = (): Mode => {
  try {
    const saved = localStorage.getItem("blog-mode");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    /* private mode */
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
};

/**
 * Takes <html> over from the portfolio theme while the blog is open, and hands
 * it back on the way out.
 */
export function useBlogDocument() {
  const [mode, setMode] = useState<Mode>(initialMode);

  useEffect(() => {
    const el = document.documentElement;
    const { theme, base } = el.dataset;
    delete el.dataset.theme;
    delete el.dataset.base;
    dismissBoot();
    return () => {
      delete el.dataset.blog;
      if (theme) el.dataset.theme = theme;
      if (base) el.dataset.base = base;
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.blog = mode;
  }, [mode]);

  const toggle = () => {
    const next = mode === "dark" ? "light" : "dark";
    setMode(next);
    try {
      localStorage.setItem("blog-mode", next);
    } catch {
      /* private mode */
    }
  };
  return { mode, toggle };
}

export type Chrome = ReturnType<typeof useBlogDocument>;

/** The blog's name, with its last word in the accent colour. */
export function Brand() {
  const [name, ...rest] = text.brand.split(" ");
  return (
    <>
      {name} <span className="b-brand-mark">{rest.join(" ")}</span>
    </>
  );
}

/** Top bar shared by every blog page: tools, centred title, way home. */
export function Bar({
  mode,
  toggle,
  title = text.brand,
  start,
  end,
  right,
}: Chrome & { title?: string; start?: ReactNode; end?: ReactNode; right?: ReactNode }) {
  return (
    <header className="b-bar">
      <div className="b-tools">
        {start}
        <button className="b-icon" onClick={toggle} aria-label={mode === "dark" ? text.light : text.dark}>
          {mode === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        {end}
      </div>
      <p className="b-bar-title">
        <Link to="/blog">{title === text.brand ? <Brand /> : title}</Link>
      </p>
      <div className="b-tools">
        {right}
        <Link className="b-icon" to="/" aria-label={text.portfolio}>
          <Home size={18} />
          <span className="b-wide">{text.portfolio}</span>
        </Link>
      </div>
    </header>
  );
}

export function Status({ message }: { message: string }) {
  return (
    <main className="b-page">
      <p className="b-muted">{message}</p>
    </main>
  );
}
