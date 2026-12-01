import React from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogOut, Shield } from 'lucide-react';
import { ROUTES } from '../config';
import { useAuth } from '../hooks';
import { BrandMark, ThemeToggle } from '../components/shared';
import { Badge, Button } from '../components/ui';

export function AdminLayout() {
  const { firebaseUser, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate(ROUTES.LOGIN);
  };

  return (
    <div className="min-h-screen flex flex-col bg-bg-subtle text-fg">
      <header className="sticky top-0 z-30 h-16 px-6 border-b border-border pf-navbar flex items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <Link to={ROUTES.HOME}>
            <BrandMark />
          </Link>
          <span className="text-border-strong" aria-hidden="true">
            /
          </span>
          <div className="flex items-center gap-2 text-sm font-medium text-fg whitespace-nowrap">
            <Shield className="w-4 h-4 text-accent" aria-hidden="true" />
            <span>Admin Console</span>
          </div>
          {firebaseUser?.email && (
            <Badge variant="violet" className="hidden md:inline-flex">
              {firebaseUser.email}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeToggle variant="icon" />
          <Link to={ROUTES.APP_DASHBOARD}>
            <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}>
              Workspace
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<LogOut className="w-3.5 h-3.5" />}
            onClick={() => void handleLogout()}
          >
            Sign Out
          </Button>
        </div>
      </header>

      <main className="flex-1 px-6 py-8 max-w-[1280px] w-full mx-auto">
        <Outlet />
      </main>
    </div>
  );
}
