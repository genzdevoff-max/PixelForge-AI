import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface ErrorStateProps {
  title?: string;
  description: string;
  code?: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  code,
  action,
  secondaryAction,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center text-center rounded-xl border border-danger-soft-border bg-danger-soft px-6 py-12',
        className
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface border border-danger-soft-border text-danger shadow-xs mb-4">
        <AlertTriangle className="w-5 h-5" aria-hidden="true" />
      </div>
      {code && (
        <p className="font-mono text-xs text-danger-text tabular-nums mb-1">{code}</p>
      )}
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-fg-secondary leading-relaxed">
        {description}
      </p>
      {(action || secondaryAction) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
