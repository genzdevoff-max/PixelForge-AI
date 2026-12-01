import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from '../../hooks/useTheme';
import { cn } from '../../lib/cn';

const OPTIONS: { id: ThemePreference; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
  { id: 'system', label: 'System', Icon: Monitor },
];

export function ThemeToggle({
  variant = 'icon',
  className,
}: {
  variant?: 'icon' | 'segmented';
  className?: string;
}) {
  const { preference, resolvedTheme, setPreference, cycleTheme } = useTheme();

  if (variant === 'segmented') {
    return (
      <div
        role="group"
        aria-label="Theme preference"
        className={cn(
          'inline-flex items-center gap-1 rounded-lg bg-bg-subtle border border-border p-1',
          className
        )}
      >
        {OPTIONS.map(({ id, label, Icon }) => {
          const active = preference === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setPreference(id)}
              aria-pressed={active}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-ring-offset',
                active
                  ? 'bg-surface text-fg shadow-xs border border-border'
                  : 'text-fg-muted hover:text-fg border border-transparent'
              )}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const ActiveIcon =
    preference === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;
  const label =
    preference === 'light'
      ? 'Theme: Light (switch to Dark)'
      : preference === 'dark'
        ? 'Theme: Dark (switch to System)'
        : 'Theme: System (switch to Light)';

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={label}
      aria-label={label}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-fg-muted',
        'hover:bg-surface-hover hover:text-fg hover:border-border-strong transition-all duration-150 cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset',
        className
      )}
    >
      <ActiveIcon className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}
