import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { routes } from "../routes.config";
import { THEMES, useTheme } from "../theme";
import { useProfile } from "../api";
import { SideMenu, MobileMenu, HomeScreen } from "./Menu";
import { dismissBoot } from "../boot";

function ThemeSwitch() {
  const { theme, def, setTheme } = useTheme();
  return (
    <div className="flex max-w-full flex-wrap items-stretch justify-center overflow-hidden border-2 t-switcher font-mono text-[11px]">
      <span className="flex items-center justify-center bg-[var(--banner-bg)] px-2.5 py-1 tracking-widest max-[430px]:w-full text-[var(--banner-fg)] t-switcher-label ">
        {def.text.switcher}
      </span>
      {THEMES.map((t) => (
        <button
          key={t.id}
          onClick={() => setTheme(t.id)}
          aria-pressed={theme === t.id}
          className={`border-l-2 t-switcher-btn max-[430px]:flex-1 px-3.5 py-1.5 tracking-wider transition-colors ${
            theme === t.id
              ? "bg-accent font-bold text-black t-switcher-on "
              : "bg-panel2 text-fg t-switcher-off "
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const { def } = useTheme();
  const { data } = useProfile();
  const loc = useLocation();
  const [win, setWin] = useState<"normal" | "min" | "max" | "closed">("normal");
  const [home, setHome] = useState(false); // app icons in place of the page
  const windowRef = useRef<HTMLDivElement>(null);
  const controls = def.windowControls;
  const toggle = (to: "min" | "max") => setWin((w) => (w === to ? "normal" : to));

  // another page or theme always opens in an ordinary window, on the page itself
  useEffect(() => {
    setWin("normal");
    setHome(false);
  }, [loc.pathname, def]);
  useEffect(() => {
    if (!home) return;
    windowRef.current?.scrollIntoView({ block: "nearest" }); // short phones: bring the icons up
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setHome(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [home]);
  const toggleHome = () => {
    setHome((h) => !h);
    setWin("normal");
  };
  useEffect(() => {
    if (win !== "max") return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setWin("normal");
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [win]);

  const idx = routes.findIndex(
    (r) => r.path === loc.pathname || (r.path !== "/" && loc.pathname.startsWith(r.path)),
  );
  const fileLabel =
    idx >= 0 ? def.fileName(routes[idx]) : loc.pathname === "/" ? def.homeFile : def.notFoundFile;
  const activeColor = idx >= 0 ? routes[idx].color : "#ff8a1e";

  useEffect(() => {
    const name = data?.profile.name ?? "Portfolio";
    const section = idx >= 0 && idx !== 0 ? routes[idx].label : null;
    document.title = section ? `${name}/${section}` : `${name}`;
  }, [data?.profile.name, idx, loc.pathname]);

  // show the frame at once; each page fills in when its data arrives
  useEffect(dismissBoot, []);

  return (
    <div className="mx-auto flex min-h-screen max-w-[1180px] flex-col overflow-x-hidden px-3 py-4 sm:px-4">
      <div className="relative z-10 flex justify-center">
        <ThemeSwitch />
      </div>

      <header className="relative z-10 mt-3 overflow-hidden border-4 t-header text-center">
        <p className="m-0 font-mono font-semibold tracking-[0.12em] text-[clamp(1rem,3.2vw,1.6rem)] t-greeting ">
          {def.greeting}
          <span className="banner-sub font-bold text-accent2 t-name ">
            {data?.profile.name ?? "Shivam Deolankar"}
          </span>
          {def.aka}
        </p>
        <h1 className="wordmark m-0 mt-2 uppercase leading-[0.9] text-[clamp(1.75rem,9vw,5.25rem)] t-wordmark-size tracking-[0.02em]">
          D3ATHSKULLL
        </h1>
      </header>

      {def.ticker && (
        <div className="relative z-10 my-2.5 overflow-hidden border-2 t-ticker bg-black py-1 font-mono text-s uppercase text-hud font-bold">
          <span className="marquee-track">
            {[0, 1].flatMap((k) =>
              def.ticker!.map((word, i) => (
                <span key={`${k}-${i}`} className="mx-6">
                  {"⚡  " + word}
                </span>
              )),
            )}
          </span>
        </div>
      )}

      <div className="relative z-10 mt-3">
        <MobileMenu open={home} onToggle={toggleHome} />
      </div>

      <div className="relative z-10 mt-3 flex items-start gap-4">
        <SideMenu open={home} onToggle={toggleHome} onPick={() => setHome(false)} />

        <main className="min-w-0 flex-1">
          {win === "closed" && (
            <button type="button" className="t-reopen" onClick={() => setWin("normal")}>
              {controls.reopen} {fileLabel}
            </button>
          )}
          <div
            ref={windowRef}
            style={{ ["--frame" as string]: activeColor }}
            hidden={win === "closed"}
            data-window={win}
            className="scanlines space-chamfer space-panel overflow-hidden border-2 transition-[box-shadow] duration-300 t-window "
          >
            <div className="flex items-center justify-between gap-2 border-b-2 t-titlebar bg-[var(--banner-bg)] px-2.5 py-1.5 font-mono text-[13px] uppercase tracking-wider text-[var(--banner-fg)] ">
              <span className="min-w-0 truncate">
                {home ? def.menuTitle : def.pathPrefix + fileLabel}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {def.titlebarStatus && (
                  <span className="mr-1 hidden whitespace-nowrap font-mono text-[11px] tracking-[0.2em] text-hud sm:inline">
                    {def.titlebarStatus}
                  </span>
                )}
                <button type="button" className="t-led" onClick={() => toggle("min")} aria-label={win === "min" ? controls.restore : controls.minimize} />
                <button type="button" className="t-led" onClick={() => toggle("max")} aria-label={win === "max" ? controls.restore : controls.maximize} />
                <button type="button" className="t-led" onClick={() => setWin("closed")} aria-label={controls.close} />
              </span>
            </div>
            <div
              data-panelbody
              hidden={win === "min"}
              className="max-w-full overflow-x-hidden break-words bg-panel px-4 py-5 text-fg sm:px-6"
            >
              {home && <HomeScreen onPick={() => setHome(false)} />}
              <div hidden={home}>{children}</div>
            </div>
          </div>
        </main>
      </div>

      <div className="mt-auto pt-6">
        <div className="space-chamfer space-panel relative z-0 flex justify-between gap-3 border t-statusbar bg-panel2 px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-widest text-muted">
          <span>
            {def.statusBar.items.map(([label, value], i) => (
              <Fragment key={label}>
                {i > 0 && <> &nbsp;|&nbsp; </>}
                {label}:{" "}
                <span className="text-accent t-status-value ">{value}</span>
              </Fragment>
            ))}
          </span>
          <span>{def.statusBar.right}</span>
        </div>

        {def.Footnote && <def.Footnote />}

        <footer className="mt-2.5 text-center font-mono text-[13px] text-muted">
          © {new Date().getFullYear()} {data?.profile.name ?? ""} · {data?.meta.footerCredit ?? ""} ·
          {def.text.tagline}
        </footer>
      </div>
    </div>
  );
}
