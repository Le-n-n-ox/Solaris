import type { ReactNode } from 'react';

/** Standard dashboard card: eyebrow + title row, optional right slot, soft accent glow (gradient, no blur filter). */
export function Panel({
  eyebrow,
  title,
  right,
  children,
  className = '',
}: {
  eyebrow?: string;
  title: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel-surface relative flex h-full flex-col overflow-hidden rounded-3xl p-4 sm:p-5 ${className}`}>
      <div
        className="pointer-events-none absolute -top-24 -right-24 h-60 w-60 opacity-[0.14]"
        style={{ background: 'radial-gradient(closest-side, var(--c-accent), transparent)' }}
        aria-hidden
      />
      <div className="relative mb-3 flex items-start justify-between gap-3">
        <div>
          {eyebrow !== undefined && <div className="eyebrow-lime">{eyebrow}</div>}
          <h2 className="font-display mt-0.5 text-base font-semibold text-[var(--c-text)]">{title}</h2>
        </div>
        {right !== undefined && <div className="flex shrink-0 items-center gap-2 text-xs text-[var(--c-muted)]">{right}</div>}
      </div>
      <div className="relative min-h-0 flex-1">{children}</div>
    </section>
  );
}
