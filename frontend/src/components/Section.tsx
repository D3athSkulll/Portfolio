import type { ReactNode } from "react";
import { useTheme } from "../theme";

/** Section heading — a terminal prompt (retro/vim) or a telemetry tag (space). */
export function SectionHead({ name, right }: { name: string; right?: ReactNode }) {
  const { def } = useTheme();
  const label = def.sectionNames[name] ?? name;
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-b-2 t-heading-rule pb-2">
      <h2 className="m-0 flex min-w-0 max-w-full flex-wrap items-center gap-x-2 [overflow-wrap:anywhere] font-mono text-[1.3rem] min-[380px]:text-2xl sm:text-[1.7rem] font-bold uppercase tracking-wide sm:tracking-wider text-fg t-heading ">
        <span className="text-accent2 t-heading-prompt">
          {def.prompt}
        </span>
        {label}
        <span className="blink text-accent t-heading-cursor">_</span>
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
    <div role="status">
      <p className="font-mono text-sm text-muted">
        {def.loading}
      </p>
      <div aria-hidden="true" className="mt-5 space-y-3.5 motion-safe:animate-pulse">
        {["w-1/2", "w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"].map((w, i) => (
          <div key={i} className={`h-3.5 bg-muted opacity-25 ${w}`} />
        ))}
      </div>
    </div>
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
