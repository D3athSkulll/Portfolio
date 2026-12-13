/**
 * Tag / pill used across the app.
 *
 * - default: one neutral look (skill items, blog tags, POR/exam/like badges)
 * - `colored`: a per-category colour (work / project / collab category tags) —
 *   readable on both the retro cream panel and the vim dark panel.
 */

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

// Full literal class strings so Tailwind's JIT keeps them.
const VARIANTS: Record<string, string> = {
  blue: "t-chip-blue ",
  cyan: "t-chip-cyan ",
  green: "t-chip-green ",
  amber: "t-chip-amber ",
  orange: "t-chip-orange ",
  red: "t-chip-red ",
  pink: "t-chip-pink ",
  purple: "t-chip-purple ",
};
const PALETTE = Object.keys(VARIANTS);

const CATEGORY_VARIANT: Record<string, string> = {
  // project / collab categories
  backend: "blue",
  "full-stack": "blue",
  sde: "blue",
  cloud: "cyan",
  communications: "cyan",
  systems: "amber",
  "low-level": "amber",
  intern: "amber",
  ml: "purple",
  collaboration: "pink",
  hci: "orange",
  "ui-ux": "orange",
  cybersecurity: "red",
  "open-source": "green",
  "embedded-systems": "green",
  embedded: "green",
};

const hashPick = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
};

const BASE =
  "inline-flex items-center whitespace-nowrap rounded-sm border-2 px-2 py-0.5 " +
  "font-mono t-chip-font text-[11px] font-bold uppercase tracking-widest " +
  "t-chip " +
  "t-chip-outline " +
  "t-chip-hud " +
  "t-chip-open " +
  "t-chip-close ";

export function Chip({ label, colored = false }: { label: string; colored?: boolean; tone?: boolean }) {
  const variant = colored ? VARIANTS[CATEGORY_VARIANT[slugify(label)] ?? hashPick(label)] : "";
  return <span className={`${BASE} ${variant}`}>{label}</span>;
}

/** A horizontal wrap of chips. */
export function Chips({
  items,
  colored = false,
}: {
  items: string[];
  colored?: boolean;
  tone?: boolean;
}) {
  if (!items.length) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((c) => (
        <Chip key={c} label={c} colored={colored} />
      ))}
    </span>
  );
}
