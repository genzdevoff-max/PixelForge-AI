import React from 'react';
import { cn } from '../../lib/cn';

export type BadgeVariant = 'neutral' | 'blue' | 'violet' | 'success' | 'warning' | 'danger';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  icon?: React.ReactNode;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-bg-subtle text-fg-secondary border-border',
  blue: 'bg-primary-soft text-primary-text border-primary-soft-border',
  violet: 'bg-accent-soft text-accent-text border-accent-soft-border',
  success: 'bg-success-soft text-success-text border-success-soft-border',
  warning: 'bg-warning-soft text-warning-text border-warning-soft-border',
  danger: 'bg-danger-soft text-danger-text border-danger-soft-border',
};

export function Badge({
  variant = 'neutral',
  icon,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0',
        variantClasses[variant],
        className
      )}
      {...props}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}
