import { useTheme } from "../theme";

/** A row of toggle-filter buttons. Pass `null` for the active value to mean "all". */
export function FilterBar({
  options,
  value,
  onChange,
  allLabel,
}: {
  options: string[];
  value: string | null;
  onChange: (v: string | null) => void;
  allLabel?: string;
}) {
  const { def } = useTheme();
  const btn =
    "inline-flex items-center font-mono text-[13px] sm:text-sm uppercase tracking-wider px-3 py-1.5 border-2 t-filter " +
    "t-filter-box space-chamfer cursor-pointer transition-colors";
  const on = "bg-accent text-black t-filter-on font-bold";
  const off =
    "bg-transparent text-fg t-filter-off hover:bg-accent hover:text-black ";
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <button className={`${btn} ${value === null ? on : off}`} onClick={() => onChange(null)}>
        {allLabel ?? def.text.all}
      </button>
      {options.map((o) => (
        <button
          key={o}
          className={`${btn} ${value === o ? on : off}`}
          onClick={() => onChange(o === value ? null : o)}
        >
          {o}
        </button>
      ))}
    </div>
  );
}
