import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { ToastItem, ToastVariant, useToast } from '../../hooks/useToast';
import { cn } from '../../lib/cn';

const variantStyles: Record<
  ToastVariant,
  { border: string; iconColor: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    border: 'border-primary-soft-border',
    iconColor: 'text-primary',
    Icon: Info,
  },
  success: {
    border: 'border-success-soft-border',
    iconColor: 'text-success',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-warning-soft-border',
    iconColor: 'text-warning',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-danger-soft-border',
    iconColor: 'text-danger',
    Icon: AlertCircle,
  },
};

export function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const { border, iconColor, Icon } = variantStyles[item.variant];

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'pointer-events-auto w-full max-w-sm rounded-xl bg-surface border p-4 shadow-elevated',
        'flex items-start gap-3 transition-all duration-150',
        border
      )}
    >
      <Icon className={cn('w-4 h-4 mt-0.5 shrink-0', iconColor)} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-fg leading-snug">{item.title}</p>
        {item.description && (
          <p className="mt-1 text-xs text-fg-muted leading-relaxed">{item.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss notification"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-subtle hover:bg-surface-hover hover:text-fg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastViewport() {
  const { toasts, dismiss } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={dismiss} />
      ))}
    </div>
  );
}
