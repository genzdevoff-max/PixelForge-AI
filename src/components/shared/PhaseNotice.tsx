import React from 'react';
import { Clock } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface PhaseNoticeProps {
  feature: string;
  phase?: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function PhaseNotice({
  feature,
  phase = 'Coming in a later phase',
  description,
  action,
  className,
}: PhaseNoticeProps) {
  return (
    <div
      className={cn(
        'rounded-xl border border-border bg-surface shadow-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
        className
      )}
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft border border-primary-soft-border text-primary mt-0.5">
          <Clock className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
            <span className="font-semibold text-fg">{feature}</span>
            <span aria-hidden="true">·</span>
            <span className="text-accent-text font-medium">{phase}</span>
          </div>
          <p className="mt-1 text-sm text-fg-muted leading-relaxed">{description}</p>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
