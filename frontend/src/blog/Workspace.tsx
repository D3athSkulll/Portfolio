import { Fragment, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { FileText, FolderCode, LayoutGrid } from "lucide-react";
import { Bar, type Chrome } from "./Shell";
import { sectionPath } from "./paths";
import { text } from "./text";

const NAV = [
  { to: "/blog", label: text.overview, Icon: LayoutGrid, kind: "" },
  { to: sectionPath("project"), label: text.projects, Icon: FolderCode, kind: "b-kind-project" },
  { to: sectionPath("article"), label: text.articles, Icon: FileText, kind: "b-kind-article" },
];

/** Front and list pages: a side menu next to the content (a tab row on phones). */
export function Workspace({ chrome, children }: { chrome: Chrome; children: ReactNode }) {
  return (
    <>
      <Bar {...chrome} />
      <div className="b-work">
        <nav className="b-menu" aria-label={text.contents}>
          <p className="b-brand">
            <span aria-hidden>{text.workspace[0]}</span>
            {text.workspace}
          </p>
          {NAV.map(({ to, label, Icon, kind }) => (
            <Fragment key={to}>
              {to === sectionPath("project") && <p className="b-side-label">{text.browse}</p>}
              <NavLink to={to} end={to === "/blog"} className={({ isActive }) => `${kind}${isActive ? " active" : ""}`}>
                <Icon size={16} aria-hidden />
                {label}
              </NavLink>
            </Fragment>
          ))}
        </nav>
        <div className="b-main">{children}</div>
      </div>
    </>
  );
}
