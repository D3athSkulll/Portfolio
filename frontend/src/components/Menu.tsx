import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Menu as MenuIcon, X } from "lucide-react";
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

export function SideMenu({ children }: { children?: React.ReactNode }) {
  const { def } = useTheme();
  return (
    <aside className="hidden w-52 shrink-0 lg:block">
      <BlogButton className="mb-4" />
      <div className="mb-2 border-2 t-menu-title px-1.5 py-1.5 font-mono text-base tracking-widest">
        {def.menuTitle}
      </div>
      <Links />
      {children}
    </aside>
  );
}

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  const { def } = useTheme();
  return (
    <div className="lg:hidden">
      <div className="flex items-stretch gap-3">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="menu"
        className="flex items-center gap-2 border-2 t-menu-button px-3 py-2 font-mono text-sm uppercase tracking-wider"
      >
        {open ? <X size={15} /> : <MenuIcon size={15} />}
        {def.text.menu}
      </button>
      <BlogButton className="min-w-0 flex-1" />
      </div>
      {open && (
        <div className="mt-2 border-2 t-menu-drawer bg-panel2 p-2">
          <Links onNavigate={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
