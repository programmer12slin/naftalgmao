import { ReactNode } from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
}

export function KpiCard({ label, value, icon }: KpiCardProps) {
  return (
    <article className="h-full p-4 rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-md font-semibold text-light-on-surface-variant">
          {label}
        </span>
        <span className="shrink-0">{icon}</span>
      </div>
      <span className="font-display text-headline-lg font-bold text-light-on-surface tabular-nums leading-tight">
        {value}
      </span>
    </article>
  );
}
