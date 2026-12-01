import React from 'react';
import { cn } from '../../lib/cn';

export interface BrandMarkProps {
  showWordmark?: boolean;
  className?: string;
}

export function BrandMark({ showWordmark = true, className }: BrandMarkProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 whitespace-nowrap shrink-0', className)}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="pf-mark-grad" x1="1" y1="1" x2="27" y2="27" gradientUnits="userSpaceOnUse">
            <stop stopColor="#2563EB" />
            <stop offset="1" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          rx="7.5"
          fill="url(#pf-mark-grad)"
        />
        <rect x="6.5" y="6.5" width="6.25" height="6.25" rx="1.5" fill="#FFFFFF" />
        <rect x="15.25" y="6.5" width="6.25" height="6.25" rx="1.5" fill="#FFFFFF" fillOpacity="0.82" />
        <rect x="6.5" y="15.25" width="6.25" height="6.25" rx="1.5" fill="#FFFFFF" fillOpacity="0.55" />
        <path
          d="M15.65 18.35L18.35 15.65L21.05 18.35L18.35 21.05L15.65 18.35Z"
          fill="#FFFFFF"
        />
      </svg>
      {showWordmark && (
        <span className="text-[15px] font-semibold tracking-tight text-fg">
          PixelForge AI
        </span>
      )}
    </span>
  );
}
