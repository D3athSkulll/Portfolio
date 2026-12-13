import type { ReactNode } from "react";
import { useTheme } from "../theme";

/** Section heading — a terminal prompt (retro/vim) or a telemetry tag (space). */
export function SectionHead({ name, right }: { name: string; right?: ReactNode }) {
  const { def } = useTheme();
  const label = def.sectionNames[name] ?? name;
  return (
    <div className="mb-4 flex items-end justify-between gap-3 border-b-2 retro:border-black vim:border-b vim:border-line space:border-b-2 space:border-accent2/40 pb-2">
      <h2 className="m-0 flex items-center gap-2 font-mono text-2xl sm:text-[1.7rem] font-bold uppercase tracking-wider text-fg retro:text-black vim:text-accent space:font-body space:font-semibold space:tracking-[0.22em] space:text-accent2">
        <span className="text-accent2 space:text-accent">
          {def.prompt}
        </span>
        {label}
        <span className="blink text-accent space:hidden">_</span>
      </h2>
      {def.headingBadge ? (
        <span className="shrink-0 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.2em] text-hud">
          {def.headingBadge}
        </span>
      ) : (
        right && <div className="shrink-0">{right}</div>
      )}
    </div>
  );
}

export function Eof() {
  const { def } = useTheme();
  return (
    <p className="mt-6 font-mono text-xs uppercase tracking-widest text-muted">
      {def.eof}
    </p>
  );
}

export function Loading() {
  const { def } = useTheme();
  return (
    <p className="font-mono text-sm text-muted">
      {def.loading}
    </p>
  );
}

export function Broken({ msg }: { msg: string }) {
  const { def } = useTheme();
  return (
    <p className="font-mono text-sm text-accent">
      {def.broken(msg)}
    </p>
  );
}
