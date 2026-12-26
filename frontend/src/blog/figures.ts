import { text } from "./text";

const ICON =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>';

/** The picture of a paragraph that holds one titled image and nothing else: `![alt](file "Title")`. */
function titled(el: Element | null): HTMLImageElement | null {
  if (el?.tagName !== "P" || el.childNodes.length !== 1) return null;
  const img = el.firstElementChild;
  return img ?.tagName === "IMG" && (img as HTMLImageElement).title ? (img as HTMLImageElement) : null;
}

/** Turns each run of titled pictures into a row of buttons, so the text reads on and a picture opens on demand. */
export function foldFigures(html: string): string {
  if (!/<img [^>]*title="/.test(html)) return html;
  // a parsed document loads nothing, so closed pictures are not downloaded
  const doc = new DOMParser().parseFromString(html, "text/html");
  let id = 0;
  for (const p of Array.from(doc.querySelectorAll("p"))) {
    if (!p.isConnected || p.closest(".b-figs") || !titled(p)) continue;
    const group = doc.createElement("div");
    group.className = "b-figs";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", text.diagrams);
    p.before(group);
    let next: Element | null = p;
    while (next && titled(next)) {
      const following: Element | null = next.nextElementSibling;
      const img = next.querySelector("img")!;
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "b-fig";
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", `fig-${++id}`);
      button.innerHTML = ICON;
      button.append(img.title);
      img.removeAttribute("title");
      img.setAttribute("loading", "lazy");
      const panel = doc.createElement("div");
      panel.className = "b-figpanel";
      panel.id = `fig-${id}`;
      panel.hidden = true;
      panel.append(next);
      group.append(button, panel);
      next = following;
    }
  }
  return doc.body.innerHTML;
}

/** Opens the picture of a clicked button and closes the others in its row. True when it was such a button. */
export function toggleFigure(target: EventTarget): boolean {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>(".b-fig") : null;
  if (!button) return false;
  const open = button.getAttribute("aria-expanded") !== "true";
  button.parentElement?.querySelectorAll<HTMLButtonElement>(".b-fig").forEach((b) => {
    const on = open && b === button;
    b.setAttribute("aria-expanded", String(on));
    (b.nextElementSibling as HTMLElement).hidden = !on;
  });
  // closing a tall picture above can move the button out of view
  button.scrollIntoView({ block: "nearest" });
  return true;
}
