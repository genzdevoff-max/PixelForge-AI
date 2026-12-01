import React, { useEffect, useState } from 'react';
import { LogOut, Palette, ShieldCheck, UserCheck } from 'lucide-react';
import {
  DEFAULT_FRAMEWORK_ID,
  DEFAULT_VIEWPORT_ID,
  SUPPORTED_FRAMEWORKS,
  SUPPORTED_VIEWPORTS,
} from '../config';
import { useAuth, useToast } from '../hooks';
import { ThemeToggle } from '../components/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Toggle,
} from '../components/ui';

const PREFS_STORAGE_KEY = 'pixelforge_user_prefs_v1';

export function SettingsPage() {
  const { toast } = useToast();
  const { firebaseUser, account, activePlan, logout } = useAuth();

  const [displayName, setDisplayName] = useState(
    firebaseUser?.displayName || account?.displayName || ''
  );
  const [defaultFrameworkId, setDefaultFrameworkId] = useState(DEFAULT_FRAMEWORK_ID);
  const [defaultViewportId, setDefaultViewportId] = useState(DEFAULT_VIEWPORT_ID);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [compactFileTree, setCompactFileTree] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          defaultFrameworkId?: string;
          defaultViewportId?: string;
          emailNotifications?: boolean;
          compactFileTree?: boolean;
        };
        if (parsed.defaultFrameworkId) setDefaultFrameworkId(parsed.defaultFrameworkId);
        if (parsed.defaultViewportId) setDefaultViewportId(parsed.defaultViewportId);
        if (typeof parsed.emailNotifications === 'boolean') {
          setEmailNotifications(parsed.emailNotifications);
        }
        if (typeof parsed.compactFileTree === 'boolean') {
          setCompactFileTree(parsed.compactFileTree);
        }
      }
    } catch {
      // Ignore invalid local preference payloads
    }
  }, []);

  useEffect(() => {
    if (firebaseUser?.displayName || account?.displayName) {
      setDisplayName(firebaseUser?.displayName || account?.displayName || '');
    }
  }, [firebaseUser?.displayName, account?.displayName]);

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          defaultFrameworkId,
          defaultViewportId,
          emailNotifications,
          compactFileTree,
        })
      );
      toast({
        title: 'Preferences saved',
        description: 'Workspace defaults updated for this browser.',
        variant: 'success',
      });
    } catch {
      toast({
        title: 'Save failed',
        description: 'Could not write preferences to local storage.',
        variant: 'error',
      });
    }
  };

  const handleReset = () => {
    setDefaultFrameworkId(DEFAULT_FRAMEWORK_ID);
    setDefaultViewportId(DEFAULT_VIEWPORT_ID);
    setEmailNotifications(true);
    setCompactFileTree(false);
    localStorage.removeItem(PREFS_STORAGE_KEY);
    toast({
      title: 'Defaults restored',
      description: 'Form fields reset to central config defaults.',
      variant: 'success',
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Settings</h1>
        <p className="mt-1 text-sm text-fg-muted">
          Verified Firebase account details, appearance theme, and workspace defaults.
        </p>
      </div>

      {/* Appearance Theme Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4 text-accent" aria-hidden="true" />
            <CardTitle>Appearance</CardTitle>
          </div>
          <CardDescription>
            Switch between Light (default), Dark, or System appearance. Your choice persists locally and automatically updates the Monaco code editor theme.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-border bg-bg-subtle p-4">
            <div>
              <p className="text-sm font-medium text-fg">Interface theme</p>
              <p className="text-xs text-fg-muted">
                Applies cleanly across the landing page, workspace, code editor, and admin console.
              </p>
            </div>
            <ThemeToggle variant="segmented" />
          </div>
        </CardContent>
      </Card>

      {/* Authenticated Firebase Account Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-primary" aria-hidden="true" />
              <CardTitle>Firebase Account</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={account?.role === 'ADMIN' ? 'violet' : 'blue'}>
                Role: {account?.role ?? 'USER'}
              </Badge>
              <Badge variant="neutral">Plan: {activePlan?.name ?? account?.planId ?? 'Free'}</Badge>
            </div>
          </div>
          <CardDescription>
            Every API request is authenticated with a short-lived Firebase ID token verified on the server.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
              <p className="text-fg-subtle">Email</p>
              <p className="mt-1 font-medium text-fg truncate">
                {firebaseUser?.email || account?.email || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
              <p className="text-fg-subtle">Firebase UID</p>
              <p className="mt-1 font-mono text-fg-secondary truncate">
                {firebaseUser?.uid || account?.uid || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
              <p className="text-fg-subtle">Email Verification</p>
              <p className="mt-1 flex items-center gap-1.5 font-medium text-fg">
                <ShieldCheck className="w-3.5 h-3.5 text-success" />
                {firebaseUser?.emailVerified ? 'Verified' : 'Unverified'}
              </p>
            </div>
          </div>
        </CardContent>
        <CardFooter>
          <span className="text-xs text-fg-subtle">
            Credits balance: <span className="font-mono text-fg font-medium">{account?.creditsBalance ?? 0}</span>
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<LogOut className="w-3.5 h-3.5" />}
            onClick={() => void logout()}
          >
            Sign Out
          </Button>
        </CardFooter>
      </Card>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Workspace Defaults</CardTitle>
            <CardDescription>
              Options are populated dynamically from central framework and viewport configurations.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <Input
              label="Display name (from Firebase profile)"
              value={displayName}
              readOnly
              helperText="Managed through your Firebase Authentication identity."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <Select
                label="Default target framework"
                value={defaultFrameworkId}
                onChange={(e) => setDefaultFrameworkId(e.target.value)}
                options={SUPPORTED_FRAMEWORKS.map((fw) => ({
                  value: fw.id,
                  label: fw.name,
                }))}
              />

              <Select
                label="Default preview viewport"
                value={defaultViewportId}
                onChange={(e) => setDefaultViewportId(e.target.value)}
                options={SUPPORTED_VIEWPORTS.map((vp) => ({
                  value: vp.id,
                  label: `${vp.name} (${vp.widthPx} × ${vp.heightPx})`,
                }))}
              />
            </div>

            <div className="pt-4 border-t border-border space-y-4">
              <Toggle
                checked={emailNotifications}
                onChange={setEmailNotifications}
                label="Generation completion alerts"
                description="Show completion notifications when multi-page synthesis jobs finish."
              />

              <Toggle
                checked={compactFileTree}
                onChange={setCompactFileTree}
                label="Compact project file tree"
                description="Use dense row height inside the generated ProjectFile explorer."
              />
            </div>
          </CardContent>

          <CardFooter>
            <Button type="button" variant="ghost" onClick={handleReset}>
              Reset Defaults
            </Button>
            <Button type="submit" variant="primary">
              Save Preferences
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}

