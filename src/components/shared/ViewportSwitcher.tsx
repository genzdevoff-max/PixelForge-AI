import React from 'react';
import { Laptop, Monitor, Smartphone, Tablet } from 'lucide-react';
import { SUPPORTED_VIEWPORTS, ViewportCategory, ViewportConfig } from '../../config';
import { cn } from '../../lib/cn';

export interface ViewportSwitcherProps {
  value: string;
  onChange: (viewportId: string) => void;
  viewports?: ViewportConfig[];
  className?: string;
}

const categoryIcons: Record<ViewportCategory, React.ComponentType<{ className?: string }>> = {
  [ViewportCategory.DESKTOP]: Monitor,
  [ViewportCategory.LAPTOP]: Laptop,
  [ViewportCategory.TABLET]: Tablet,
  [ViewportCategory.MOBILE]: Smartphone,
};

export function ViewportSwitcher({
  value,
  onChange,
  viewports = SUPPORTED_VIEWPORTS,
  className,
}: ViewportSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Preview viewport"
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-lg bg-bg-subtle border border-border p-1',
        className
      )}
    >
      {viewports.map((vp) => {
        const Icon = categoryIcons[vp.category];
        const active = vp.id === value;
        return (
          <button
            key={vp.id}
            type="button"
            onClick={() => onChange(vp.id)}
            aria-pressed={active}
            className={cn(
              'inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer',
              'transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              active
                ? 'bg-surface text-fg border border-border shadow-xs'
                : 'text-fg-muted hover:text-fg border border-transparent'
            )}
          >
            <Icon className={cn('w-3.5 h-3.5 shrink-0', active && 'text-primary')} aria-hidden="true" />
            <span>{vp.name}</span>
            <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
              {vp.widthPx}px
            </span>
          </button>
        );
      })}
    </div>
  );
}
