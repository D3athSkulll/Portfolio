import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { DEFAULT_THEME, THEMES, findTheme } from "./themes/registry";
import type { ThemeDef } from "./themes/types";

export { THEMES };

const ORDER = THEMES.map((t) => t.id);

const ThemeCtx = createContext<{
  theme: string;
  /** Wording and extras of the active theme. */
  def: ThemeDef;
  setTheme: (id: string) => void;
  toggle: () => void;
  switching: boolean;
}>({ theme: DEFAULT_THEME.id, def: DEFAULT_THEME, setTheme: () => {}, toggle: () => {}, switching: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(() => findTheme(document.documentElement.dataset.theme).id);
  const def = findTheme(theme);
  const [switching, setSwitching] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    // the blog owns <html> while it is open and restores these on the way out
    if (!/^\/blog(\/|$)/.test(window.location.pathname)) {
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.base = findTheme(theme).base;
    }
    try {
      localStorage.setItem("theme", theme);
    } catch {
      /* private mode */
    }
  }, [theme]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /** Switch themes behind a brief common loader so the repaint isn't jarring. */
  const setTheme = (next: string) => {
    if (next === theme || switching) return;
    setSwitching(true);
    timers.current.push(
      window.setTimeout(() => setThemeState(next), 260),
      window.setTimeout(() => setSwitching(false), 720),
    );
  };

  return (
    <ThemeCtx.Provider
      value={{
        theme,
        def,
        setTheme,
        toggle: () => setTheme(ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length]),
        switching,
      }}
    >
      {children}
      {switching && (
        <div className="theme-switching" role="status" aria-label="switching theme">
          <div className="theme-switching__bar" aria-hidden />
          <span className="theme-switching__label">SWITCHING&nbsp;THEME…</span>
        </div>
      )}
    </ThemeCtx.Provider>
  );
}

export const useTheme = () => useContext(ThemeCtx);
