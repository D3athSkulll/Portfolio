import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Info } from "lucide-react";
import { useTheme } from "../theme";

/**
 * Groups a set of <AccordionCard itemKey=…> so that opening one closes the
 * others. Cards without an `itemKey`, or rendered outside a group, keep their
 * own independent open/close state.
 */
const GroupCtx = createContext<{
  openKey: string | null;
  setOpenKey: (k: string | null) => void;
} | null>(null);

export function AccordionGroup({ children }: { children: ReactNode }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  return <GroupCtx.Provider value={{ openKey, setOpenKey }}>{children}</GroupCtx.Provider>;
}

/**
 * Card with an always-visible header and a body that expands on click.
 * `collapsible={false}` renders a plain static card.
 */
export function AccordionCard({
  header,
  right,
  rightAsInfo = false,
  children,
  collapsible = true,
  defaultOpen = false,
  itemKey,
}: {
  header: ReactNode;
  right?: ReactNode;
  /** On small screens, hide `right` behind an (i) button at the top right of the card. */
  rightAsInfo?: boolean;
  children?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  /** Stable id within an <AccordionGroup>; enables "only one open at a time". */
  itemKey?: string | number;
}) {
  const group = useContext(GroupCtx);
  const key = itemKey != null ? String(itemKey) : null;
  const grouped = group != null && key != null;

  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = grouped ? group!.openKey === key : localOpen;
  const canToggle = collapsible && !!children;

  const [info, setInfo] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const hasInfo = rightAsInfo && !!right;
  useEffect(() => {
    if (!info) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !wrap.current?.contains(e.target as Node)) setInfo(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", away);
    };
  }, [info]);

  const toggle = () => {
    if (!canToggle) return;
    if (grouped) group!.setOpenKey(open ? null : key);
    else setLocalOpen((o) => !o);
  };

  const shell =
    "border-2 t-card " +
    "t-card-box " +
    "space-chamfer space-panel t-card-bg";

  return (
    <div ref={wrap} className="relative">
    <div className={shell}>
      <button
        type="button"
        aria-expanded={canToggle ? open : undefined}
        disabled={!canToggle}
        onClick={toggle}
        className={`flex w-full flex-wrap items-start justify-between gap-x-3 gap-y-2 px-3.5 py-3 text-left disabled:cursor-default ${hasInfo ? "max-sm:flex-nowrap" : ""}`}
      >
        {/* the pills drop under the text when the card is too narrow to hold both */}
        <span className={`flex min-w-[min(100%,13rem)] flex-1 flex-col gap-1 [overflow-wrap:anywhere] ${hasInfo ? "max-sm:min-w-0 max-sm:[&>:first-child]:mr-[4.25rem]" : ""}`}>{header}</span>
        {/* lifted out of the row on phones, so only the title makes room for it */}
        <span className={`ml-auto flex shrink-0 items-center gap-2 ${hasInfo ? "max-sm:absolute max-sm:right-3.5 max-sm:top-[1.125rem]" : ""}`}>
          {right && <span className={hasInfo ? "max-sm:hidden" : undefined}>{right}</span>}
          {canToggle && (
            <ChevronDown
              size={16}
              strokeWidth={2}
              className={`opacity-70 transition-transform ${open ? "rotate-180" : ""}`}
              aria-hidden
            />
          )}
        </span>
      </button>
      {canToggle && open && (
        <div className="border-t border-dashed t-card-divider px-4 pb-3 pt-2">
          {children}
        </div>
      )}
    </div>
    {hasInfo && (
      <>
        <button
          type="button"
          onClick={() => setInfo((v) => !v)}
          aria-expanded={info}
          aria-label="Categories"
          className="t-info absolute right-10 top-2.5 z-10 grid h-8 w-8 place-items-center rounded-full sm:hidden"
        >
          <Info size={20} strokeWidth={2} aria-hidden />
        </button>
        {info && (
          <div role="dialog" aria-label="Categories" className="t-card-box t-card-bg bg-panel2 !border-accent [&>span]:!flex-col [&>span]:!items-start absolute right-2 top-12 z-20 max-w-[85%] border-2 p-2.5 shadow-lg sm:hidden">
            {right}
          </div>
        )}
      </>
    )}
    </div>
  );
}

/** Text where `**this**` is bold. */
export function Bold({ text }: { text: string }) {
  return (
    <>
      {text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i} className="font-extrabold t-strong">{part}</strong> : part))}
    </>
  );
}

/** Bulleted list used inside card bodies — ⚡ markers in the retro theme. */
export function Bullets({ items }: { items: string[] }) {
  const { def } = useTheme();
  return (
    <ul className="mt-2 space-y-1.5">
      {items.map((b, i) => (
        <li key={i} className="flex gap-2 text-[1rem] leading-relaxed">
          <span className="shrink-0 select-none text-accent2 t-bullet ">
            {def.bullet}
          </span>
          <span className="min-w-0"><Bold text={b} /></span>
        </li>
      ))}
    </ul>
  );
}
