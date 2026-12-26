import { useEffect, useRef, useState } from "react";
import { X, ZoomIn, ZoomOut } from "lucide-react";
import { text } from "./text";

export interface Picture {
  src: string;
  alt: string;
}

/** Full-screen image viewer: scroll / drag to pan, pinch or tap to zoom. */
export function Lightbox({ picture, onClose }: { picture: Picture; onClose: () => void }) {
  // a wide diagram is unreadable when fitted to a phone, so it opens enlarged there
  const [zoomed, setZoomed] = useState(() => window.innerWidth <= 700 && /\.svg$/.test(picture.src));
  const close = useRef<HTMLButtonElement>(null);
  const closeFn = useRef(onClose);
  closeFn.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFn.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="b-viewer" role="dialog" aria-modal="true" aria-label={picture.alt || text.openImage}>
      <div className="b-viewer-bar">
        <button className="b-btn" onClick={() => setZoomed((z) => !z)} aria-label={zoomed ? text.zoomOut : text.zoomIn}>
          {zoomed ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
        </button>
        <button ref={close} className="b-btn" onClick={onClose} aria-label={text.close}>
          <X size={20} />
        </button>
      </div>
      <div
        className={`b-viewer-scroll${zoomed ? " is-zoomed" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img src={picture.src} alt={picture.alt} onClick={() => setZoomed((z) => !z)} />
      </div>
    </div>
  );
}
