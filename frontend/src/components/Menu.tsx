import { Link, NavLink } from "react-router-dom";
import { routes } from "../routes.config";
import { useTheme } from "../theme";

function Links({ onNavigate }: { onNavigate?: () => void }) {
  const { def } = useTheme();
  const item =
    "block px-3 py-2 no-underline font-mono text-[15px] sm:text-base tracking-wide transition-colors " +
    "t-nav-item " +
    "t-nav-item-shape " +
    "t-nav-item-box " +
    "t-nav-item-hud space-chamfer ";
  const active =
    "t-nav-active " +
    "t-nav-active-hud ";
  return (
    <nav>
      {routes.filter((r) => r.path !== "/blog").map((r) => (
        <NavLink
          key={r.path}
          to={r.path}
          end={r.path === "/"}
          onClick={onNavigate}
          style={{ ["--mc" as string]: r.color }}
          className={({ isActive }) => `${item} ${isActive ? active : ""}`}
        >
          {def.menuLabel(r)}
        </NavLink>
      ))}
    </nav>
  );
}

/** The blog is its own site, so it gets its own button instead of a menu row. */
function BlogButton({ className = "" }: { className?: string }) {
  const { def } = useTheme();
  return (
    <Link to="/blog" className={`t-blog ${className}`}>
      <span className="t-blog-label">{def.text.blog}</span>
      <span className="t-blog-hint">{def.text.blogHint}</span>
    </Link>
  );
}

type HomeToggle = { open: boolean; onToggle: () => void; onPick: () => void };

export function SideMenu({ open, onToggle, onPick, children }: HomeToggle & { children?: React.ReactNode }) {
  const { def } = useTheme();
  return (
    <aside className="hidden w-52 shrink-0 lg:block">
      <BlogButton className="mb-4" />
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="mb-2 block w-full border-2 t-menu-title px-1.5 py-2 text-center font-mono text-base tracking-widest"
      >
        {def.menuTitle}
      </button>
      <Links onNavigate={onPick} />
      {children}
    </aside>
  );
}

/** Phones and tablets have no side menu, only this button. */
export function MobileMenu({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { def } = useTheme();
  return (
    <div className="flex items-stretch gap-3 lg:hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label="menu"
        className="border-2 t-menu-button px-4 py-2 font-mono text-sm uppercase tracking-wider"
      >
        {def.text.menu}
      </button>
      <BlogButton className="min-w-0 flex-1" />
    </div>
  );
}

/** MENU turns the main window into a home screen: one app icon per page. */
export function HomeScreen({ onPick }: { onPick: () => void }) {
  return (
    <nav aria-label="home screen" className="t-home">
      {routes.map((r) => (
        <NavLink
          key={r.path}
          to={r.path}
          end={r.path === "/"}
          onClick={onPick}
          style={{ ["--mc" as string]: r.color }}
          className="t-app"
        >
          <span className="t-app-icon">
            <r.icon aria-hidden="true" />
          </span>
          <span className="t-app-label">{r.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
