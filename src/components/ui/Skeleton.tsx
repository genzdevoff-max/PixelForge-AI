import React from 'react';
import { cn } from '../../lib/cn';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'rect' | 'circle';
}

export function Skeleton({
  variant = 'rect',
  className,
  ...props
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse bg-skeleton',
        variant === 'text' && 'h-4 rounded',
        variant === 'rect' && 'rounded-lg',
        variant === 'circle' && 'rounded-full',
        className
      )}
      {...props}
    />
  );
}

export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex items-center justify-between gap-4 py-3 border-b border-border',
        className
      )}
    >
      <div className="flex items-center gap-3 flex-1">
        <Skeleton variant="rect" className="w-9 h-9 shrink-0" />
        <div className="flex flex-col gap-2 flex-1 max-w-xs">
          <Skeleton variant="text" className="w-3/4 h-3.5" />
          <Skeleton variant="text" className="w-1/2 h-3" />
        </div>
      </div>
      <Skeleton variant="text" className="w-20 h-3.5" />
    </div>
  );
}
