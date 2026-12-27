import { Check, X } from 'lucide-react';
import { TimelineEntry } from '../../types/gmao';

export function RequestTimeline({
  timeline,
}: {
  timeline: TimelineEntry[];
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-label text-label-md font-semibold text-light-on-surface mb-2">
        État d&apos;avancement du traitement
      </span>

      <ol className="flex flex-col">
        {timeline.map((step, index) => {
          const isLast = index === timeline.length - 1;
          const lineClass =
            step.state === 'done'
              ? 'bg-success'
              : step.state === 'active'
                ? 'bg-light-primary'
                : step.state === 'rejected'
                  ? 'bg-light-error'
                  : 'bg-light-outline-variant';

          return (
            <li
              key={step.step}
              aria-current={step.state === 'active' ? 'step' : undefined}
              className={`flex items-start gap-3 ${isLast ? '' : 'pb-4'}`}
            >
              <div className="flex flex-col items-center shrink-0">
                {step.state === 'done' && (
                  <span className="w-6 h-6 rounded-full bg-success text-on-success flex items-center justify-center">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                )}
                {step.state === 'active' && (
                  <span className="w-6 h-6 rounded-full border-2 border-light-primary bg-light-primary-container flex items-center justify-center">
                    <span className="w-2 h-2 rounded-full bg-light-primary animate-pulse motion-reduce:animate-none" />
                  </span>
                )}
                {step.state === 'rejected' && (
                  <span className="w-6 h-6 rounded-full bg-light-error text-light-on-error flex items-center justify-center">
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                )}
                {step.state === 'pending' && (
                  <span className="w-6 h-6 rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface-variant flex items-center justify-center">
                    <span className="font-mono text-mono-sm">{step.step}</span>
                  </span>
                )}
                {!isLast && (
                  <span
                    className={`w-0.5 h-8 ${lineClass}`}
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="flex flex-col">
                <span
                  className={`font-label text-label-md font-semibold ${
                    step.state === 'active'
                      ? 'text-light-primary'
                      : step.state === 'rejected'
                        ? 'text-light-error'
                        : step.state === 'done'
                          ? 'text-light-on-surface'
                          : 'text-light-on-surface-variant'
                  }`}
                >
                  {step.title}
                </span>
                {step.meta && (
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {step.meta}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
