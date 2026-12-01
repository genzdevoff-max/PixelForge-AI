import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ROUTES } from '../config';
import { BrandMark, ThemeToggle } from '../components/shared';

export function AuthLayout() {
  return (
    <div className="min-h-screen flex flex-col bg-bg-subtle pf-hero-glow text-fg">
      <header className="h-16 px-6 flex items-center justify-between max-w-[1200px] w-full mx-auto">
        <Link
          to={ROUTES.HOME}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset rounded-lg"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-3 shrink-0">
          <ThemeToggle variant="icon" />
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
