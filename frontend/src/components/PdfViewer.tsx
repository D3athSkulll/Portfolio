import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, X, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { useTheme } from "../theme";

/** 1 = the whole page fits on the screen. */
const MAX_ZOOM = 6;
const ZOOM_STEP = 1.4;
/** iOS refuses to draw canvases above about 16.7 million pixels. */
const MAX_PIXELS = 16_000_000;

interface PageLink {
  url: string;
  style: { left: string; top: string; width: string; height: string };
}

/** pdf.js is big, so it is fetched only when a PDF is opened. */
async function openPdf(src: string): Promise<PDFDocumentLoadingTask> {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.min.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs.getDocument({ url: src });
}

function PdfPage({ page, width, label }: { page: PDFPageProxy; width: number; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [links, setLinks] = useState<PageLink[]>([]);
  const base = page.getViewport({ scale: 1 });

  useEffect(() => {
    let live = true;
    const view = page.getViewport({ scale: 1 });
    page.getAnnotations().then(
      (all) => {
        if (!live) return;
        const pct = (n: number, of: number) => `${(n / of) * 100}%`;
        setLinks(
          all
            .filter((a) => a.subtype === "Link" && a.url)
            .map((a) => {
              const [x1, y1] = view.convertToViewportPoint(a.rect[0], a.rect[1]);
              const [x2, y2] = view.convertToViewportPoint(a.rect[2], a.rect[3]);
              return {
                url: a.url as string,
                style: {
                  left: pct(Math.min(x1, x2), view.width),
                  top: pct(Math.min(y1, y2), view.height),
                  width: pct(Math.abs(x2 - x1), view.width),
                  height: pct(Math.abs(y2 - y1), view.height),
                },
              };
            }),
        );
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [page]);

  // Draw off screen and swap, so the old drawing stays visible while zooming.
  useEffect(() => {
    const view = page.getViewport({ scale: 1 });
    const height = (width * view.height) / view.width;
    const density = Math.min(Math.max(window.devicePixelRatio || 1, 2), Math.sqrt(MAX_PIXELS / (width * height)));
    const viewport = page.getViewport({ scale: (width / view.width) * density });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.className = "block h-full w-full";
    let task: RenderTask | undefined;
    let live = true;
    const draw = () => {
      task = page.render({ canvas, viewport });
      task.promise.then(
        () => live && host.current?.replaceChildren(canvas),
        () => {}, // cancelled by a newer drawing
      );
    };
    // while pinching, the old drawing is stretched and redrawn once the fingers rest
    const wait = window.setTimeout(draw, host.current?.childElementCount ? 150 : 0);
    return () => {
      live = false;
      window.clearTimeout(wait);
      task?.cancel();
    };
  }, [page, width]);

  return (
    <div
      data-pdf-page
      className="relative mx-auto shrink-0 bg-white shadow-lg"
      style={{ width, aspectRatio: `${base.width} / ${base.height}` }}
    >
      <div ref={host} role="img" aria-label={label} className="pointer-events-none h-full w-full" />
      {links.map((l, i) => {
        const web = /^https?:/i.test(l.url);
        return (
          <a
            key={i}
            href={l.url}
            title={l.url}
            aria-label={l.url.replace(/^(mailto|tel):/, "")}
            target={web ? "_blank" : undefined}
            rel={web ? "noopener noreferrer" : undefined}
            className="absolute rounded-sm hover:bg-sky-500/20 focus-visible:bg-sky-500/20 focus-visible:outline-2 focus-visible:outline-sky-600"
            style={l.style}
          />
        );
      })}
    </div>
  );
}

interface Props {
  /** The PDF to show, served by this site. */
  src: string;
  title: string;
  /** Where the download button leads. */
  downloadHref: string;
  onClose: () => void;
}

/** Full-screen PDF reader with working links, zoom and a download button. */
export function PdfViewer({ src, title, downloadHref, onClose }: Props) {
  const t = useTheme().def.text.pdf;
  const [pages, setPages] = useState<PDFPageProxy[]>([]);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const scroller = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const closeFn = useRef(onClose);
  closeFn.current = onClose;

  useEffect(() => {
    let live = true;
    let task: PDFDocumentLoadingTask | undefined;
    setPages([]);
    setFailed(false);
    (async () => {
      task = await openPdf(src);
      if (!live) return void task.destroy();
      const doc = await task.promise;
      const all = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)));
      if (live) setPages(all);
    })().catch(() => live && setFailed(true));
    return () => {
      live = false;
      void task?.destroy();
    };
  }, [src]);

  // Modal behaviour: the page behind can't be scrolled, clicked or tabbed into.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const root = document.getElementById("root");
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root?.setAttribute("inert", "");
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFn.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      root?.removeAttribute("inert");
      opener?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // the outer size, so scrollbars that come and go don't change the fit
    const watch = new ResizeObserver(() => setRoom({ w: el.offsetWidth, h: el.offsetHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Zoom around a point: whatever is under the fingers or pointer stays there.
  const zoomNow = useRef(1);
  const anchor = useRef<{ el: Element; fx: number; fy: number; x: number; y: number } | null>(null);
  const zoomTo = useCallback((wanted: number, x: number, y: number) => {
    const next = Math.min(Math.max(wanted, 1), MAX_ZOOM);
    const all = [...(scroller.current?.querySelectorAll("[data-pdf-page]") ?? [])];
    const el = all.find((p) => p.getBoundingClientRect().bottom >= y) ?? all[all.length - 1];
    if (!el || next === zoomNow.current) return;
    const r = el.getBoundingClientRect();
    anchor.current = { el, fx: (x - r.left) / r.width, fy: (y - r.top) / r.height, x, y };
    zoomNow.current = next;
    setZoom(next);
  }, []);
  const zoomBy = (factor: number) => {
    const r = scroller.current!.getBoundingClientRect();
    zoomTo(zoomNow.current * factor, r.left + r.width / 2, r.top + r.height / 2);
  };

  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (!a) return;
    const r = a.el.getBoundingClientRect();
    scroller.current?.scrollBy({
      left: r.left + a.fx * r.width - a.x,
      top: r.top + a.fy * r.height - a.y,
      behavior: "instant",
    });
  }, [zoom]);

  // Fingers on a touch screen, pinch on a trackpad, Ctrl + wheel on a mouse.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let start: { gap: number; zoom: number } | null = null;
    const gap = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onTouch = (e: TouchEvent) => {
      start = e.touches.length === 2 ? { gap: gap(e.touches) || 1, zoom: zoomNow.current } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      zoomTo((start.zoom * gap(e.touches)) / start.gap, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const d = Math.min(Math.max(e.deltaY, -25), 25);
      zoomTo(zoomNow.current * Math.exp(-d * 0.01), e.clientX, e.clientY);
    };
    // Safari reports a trackpad pinch through its own events
    let from = 1;
    const onGesture = (e: Event) => {
      e.preventDefault();
      if (navigator.maxTouchPoints > 0) return; // handled as touches above
      const g = e as MouseEvent & { scale: number };
      if (g.type === "gesturestart") from = zoomNow.current;
      else zoomTo(from * g.scale, g.clientX, g.clientY);
    };
    const stop = new AbortController();
    const active = { passive: false, signal: stop.signal };
    const calm = { passive: true, signal: stop.signal };
    el.addEventListener("touchstart", onTouch, calm);
    el.addEventListener("touchend", onTouch, calm);
    el.addEventListener("touchcancel", onTouch, calm);
    el.addEventListener("touchmove", onMove, active);
    el.addEventListener("wheel", onWheel, active);
    el.addEventListener("gesturestart", onGesture, active);
    el.addEventListener("gesturechange", onGesture, active);
    return () => stop.abort();
  }, [zoomTo]);

  const pad = room.w < 640 ? 8 : 16;
  const widthOf = (p: PDFPageProxy) => {
    const v = p.getViewport({ scale: 1 });
    return Math.floor(Math.min(room.w - pad * 2, ((room.h - pad * 2) * v.width) / v.height) * zoom);
  };
  const btn =
    "flex size-10 shrink-0 cursor-pointer items-center justify-center border border-line bg-panel text-fg hover:border-accent hover:text-accent disabled:opacity-40";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[9000] flex flex-col bg-black/90">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel p-2 text-fg">
        <span className="min-w-0 flex-1 truncate px-1 font-mono text-sm font-bold sm:text-base">{title}</span>
        <button className={btn} onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={zoom <= 1} aria-label={t.zoomOut}>
          <ZoomOut size={18} />
        </button>
        <button
          className={btn}
          onClick={() => zoomBy(ZOOM_STEP)}
          disabled={zoom >= MAX_ZOOM}
          aria-label={t.zoomIn}
        >
          <ZoomIn size={18} />
        </button>
        <a
          href={downloadHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-10 items-center justify-center gap-2 bg-accent px-4 font-mono text-sm font-bold !text-[var(--on-accent)] no-underline hover:brightness-110 max-sm:order-last max-sm:w-full"
        >
          <Download size={18} className="shrink-0" />
          {t.download}
        </a>
        <button ref={close} className={btn} onClick={onClose} aria-label={t.close}>
          <X size={18} />
        </button>
      </div>
      <div
        ref={scroller}
        className="min-h-0 flex-1 touch-pan-x touch-pan-y overflow-auto overscroll-contain"
        onClick={(e) => {
          if (pages.length && !(e.target as Element).closest("[data-pdf-page]")) onClose();
        }}
      >
        {failed || !pages.length ? (
          <p role="status" className="p-6 text-center font-mono text-white">
            {failed ? t.failed : t.loading}
          </p>
        ) : (
          room.w > 0 && (
            <div className="flex min-h-full w-max min-w-full flex-col justify-center gap-4" style={{ padding: pad }}>
              {pages.map((p) => (
                <PdfPage key={p.pageNumber} page={p} width={widthOf(p)} label={`${title}, ${p.pageNumber}/${pages.length}`} />
              ))}
            </div>
          )
        )}
      </div>
    </div>,
    document.body,
  );
}
