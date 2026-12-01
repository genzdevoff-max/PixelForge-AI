import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { ROUTES } from '../config';
import { BrandMark, ThemeToggle } from '../components/shared';
import { Button } from '../components/ui';

export function PublicLayout() {
  return (
    <div className="min-h-screen flex flex-col bg-bg text-fg">
      <header className="sticky top-0 z-40 border-b border-border pf-navbar">
        <div className="mx-auto max-w-[1200px] h-16 px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to={ROUTES.HOME}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-ring-offset rounded-lg"
          >
            <BrandMark />
          </Link>

          {/* Zone 2: Single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-fg-muted"
          >
            <a
              href="#architecture"
              className="hover:text-fg transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#plans"
              className="hover:text-fg transition-colors whitespace-nowrap shrink-0"
            >
              Plans
            </a>
            <a
              href="#faq"
              className="hover:text-fg transition-colors whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
            <Link
              to={ROUTES.LOGIN}
              className="hover:text-fg transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
          </nav>

          {/* Zone 3: Theme toggle + primary CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle variant="icon" />
            <Link to={ROUTES.APP_DASHBOARD}>
              <Button variant="primary" size="sm">
                Open Workspace
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-border bg-bg-subtle">
        <div className="mx-auto max-w-[1200px] px-6 py-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex flex-col gap-2">
            <BrandMark />
            <p className="text-xs text-fg-subtle">
              AI screenshot-to-website synthesis & design accuracy platform
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-fg-muted">
            <Link to={ROUTES.APP_DASHBOARD} className="hover:text-fg transition-colors">
              Workspace
            </Link>
            <Link to={ROUTES.APP_SUBSCRIPTION} className="hover:text-fg transition-colors">
              Pricing
            </Link>
            <Link to={ROUTES.APP_HELP} className="hover:text-fg transition-colors">
              Documentation
            </Link>
            <Link to={ROUTES.ADMIN} className="hover:text-fg transition-colors">
              Admin
            </Link>
            <Link to={ROUTES.SIGNUP} className="hover:text-fg transition-colors">
              Sign Up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
