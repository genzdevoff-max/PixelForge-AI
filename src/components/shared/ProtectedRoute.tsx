import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { ROUTES } from '../../config';
import { useAuth } from '../../hooks/useAuth';
import { Button, Card, ErrorState, Spinner } from '../ui';

export interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
}

export function ProtectedRoute({ children, requireAdmin = false }: ProtectedRouteProps) {
  const { firebaseUser, authReady, account, isAdmin, logout } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-bg flex flex-col items-center justify-center gap-3 text-fg-muted">
        <Spinner size="md" />
        <p className="text-sm">Verifying Firebase session...</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (account?.suspended) {
    return (
      <div className="min-h-screen bg-bg-subtle flex items-center justify-center p-6">
        <Card className="max-w-md w-full space-y-4">
          <ErrorState
            code="ACCOUNT_SUSPENDED"
            title="Account Suspended"
            description="Your account has been suspended by an administrator. Contact support to restore workspace access."
            action={
              <Button variant="secondary" size="sm" onClick={() => void logout()}>
                Sign Out
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  if (requireAdmin && !isAdmin) {
    return (
      <div className="min-h-screen bg-bg-subtle flex items-center justify-center p-6">
        <Card className="max-w-lg w-full text-center space-y-4 p-8">
          <div className="w-11 h-11 rounded-xl bg-danger-soft border border-danger-soft-border flex items-center justify-center mx-auto text-danger-text">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold text-fg">Administrator Access Required</h1>
            <p className="text-sm text-fg-muted">
              Your verified Firebase account (<span className="font-mono text-fg-secondary">{firebaseUser.email}</span>) does not have admin privileges on the server.
            </p>
          </div>
          <div className="pt-2">
            <Link to={ROUTES.APP_DASHBOARD}>
              <Button variant="primary" size="sm">
                Return to Workspace
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
