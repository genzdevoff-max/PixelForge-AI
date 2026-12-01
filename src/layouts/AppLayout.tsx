import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Coins,
  CreditCard,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  Plus,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { ROUTE_META, ROUTES } from '../config';
import { useAuth, useToast } from '../hooks';
import { BrandMark, ThemeToggle } from '../components/shared';
import { Badge, Button } from '../components/ui';
import { cn } from '../lib/cn';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const WORKSPACE_NAV: NavItem[] = [
  { to: ROUTES.APP_DASHBOARD, label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: ROUTES.APP_PROJECTS, label: 'Projects', icon: FolderKanban },
  { to: ROUTES.APP_TEMPLATES, label: 'Templates', icon: LayoutTemplate },
];

const ACCOUNT_NAV: NavItem[] = [
  { to: ROUTES.APP_USAGE, label: 'Usage & Credits', icon: Activity },
  { to: ROUTES.APP_SUBSCRIPTION, label: 'Subscription', icon: CreditCard },
  { to: ROUTES.APP_SETTINGS, label: 'Settings', icon: Settings },
  { to: ROUTES.APP_HELP, label: 'Help & Docs', icon: HelpCircle },
];

function resolveBreadcrumb(pathname: string): string {
  if (ROUTE_META[pathname]) {
    return ROUTE_META[pathname].breadcrumb;
  }
  if (pathname.startsWith('/app/projects/')) {
    const id = pathname.replace('/app/projects/', '');
    return `Projects / ${decodeURIComponent(id)}`;
  }
  return 'Workspace';
}

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { firebaseUser, account, activePlan, isAdmin, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const breadcrumb = resolveBreadcrumb(location.pathname);

  const handleLogout = async () => {
    try {
      await logout();
      toast({
        title: 'Signed out',
        description: 'Your Firebase session has been cleared.',
        variant: 'info',
      });
      navigate(ROUTES.LOGIN);
    } catch {
      toast({
        title: 'Sign out failed',
        description: 'Unable to clear session. Please try again.',
        variant: 'error',
      });
    }
  };

  const renderNavSection = (title: string, items: NavItem[]) => (
    <div className="space-y-1">
      <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-wider uppercase text-fg-subtle">
        {title}
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileMenuOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                isActive
                  ? 'bg-primary-soft text-primary-text'
                  : 'text-fg-muted hover:bg-surface-hover hover:text-fg'
              )
            }
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </div>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-border">
        <Link to={ROUTES.HOME} onClick={() => setMobileMenuOpen(false)}>
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav
        aria-label="Workspace navigation"
        className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
      >
        {renderNavSection('Workspace', WORKSPACE_NAV)}
        {renderNavSection('Account', ACCOUNT_NAV)}
      </nav>

      {/* Credit Summary Card */}
      {account && (
        <div className="mx-3 mb-3 rounded-xl border border-border bg-surface shadow-xs p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-secondary">
              <Coins className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              Credits
            </span>
            <Badge variant="violet">
              {activePlan?.name ?? account.planId}
            </Badge>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-semibold text-fg tabular-nums">
              {account.creditsBalance}
            </span>
            <span className="text-[11px] text-fg-subtle tabular-nums">
              / {activePlan?.monthlyCredits ?? 10} monthly
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-bg-canvas overflow-hidden">
            <div
              className="h-full rounded-full pf-gradient-accent transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(
                    4,
                    Math.round(
                      (account.creditsBalance / Math.max(1, activePlan?.monthlyCredits ?? 10)) * 100
                    )
                  )
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      <div className="p-3 border-t border-border space-y-1.5">
        {isAdmin && (
          <NavLink
            to={ROUTES.ADMIN}
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-accent-text bg-accent-soft border border-accent-soft-border hover:opacity-90 transition-opacity"
          >
            <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Admin Console</span>
          </NavLink>
        )}

        <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-surface border border-border">
          <div className="min-w-0">
            <p className="text-xs font-medium text-fg truncate">
              {firebaseUser?.displayName || account?.displayName || 'Workspace User'}
            </p>
            <p className="text-[11px] text-fg-subtle truncate">
              {firebaseUser?.email || account?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Sign out"
            aria-label="Sign out"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-fg flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-bg-subtle">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--backdrop)' }}
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-bg-subtle border-r border-border shadow-elevated flex flex-col">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-border pf-navbar flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-fg-secondary hover:bg-surface-hover cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-fg-subtle hidden sm:inline whitespace-nowrap">
                PixelForge
              </span>
              <span className="text-border-strong hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-fg truncate">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {account && (
              <Link
                to={ROUTES.APP_USAGE}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface shadow-xs px-2.5 py-1.5 text-xs text-fg hover:border-border-strong hover:bg-surface-hover transition-colors whitespace-nowrap"
              >
                <Coins className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                <span className="font-semibold tabular-nums">{account.creditsBalance}</span>
                <span className="text-fg-muted">credits</span>
              </Link>
            )}
            <ThemeToggle variant="icon" />
            <Link to={ROUTES.APP_PROJECTS_NEW}>
              <Button variant="primary" size="sm" leftIcon={<Plus className="w-3.5 h-3.5" />}>
                New Project
              </Button>
            </Link>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-[1280px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
