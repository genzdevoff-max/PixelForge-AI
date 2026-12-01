import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Coins,
  CreditCard,
  DollarSign,
  FolderKanban,
  RefreshCw,
  Search,
  Server,
  Sliders,
  Users,
} from 'lucide-react';
import { SUPPORTED_FRAMEWORKS } from '../config';
import { useAuth, useToast } from '../hooks';
import { formatLimit, formatNumber } from '../lib/format';
import {
  analysisService,
  syncPlanConfigToFirestore,
  type AdminOverviewResponse,
  type AdminUserListItem,
  type ServerPlanConfig,
  type ServerPlanId,
} from '../services';
import { ApiKeySetupNotice } from '../components/analysis';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Select,
  Spinner,
  Toggle,
} from '../components/ui';

type AdminTab = 'overview' | 'users' | 'plans' | 'system';

export function AdminPage() {
  const { toast } = useToast();
  const { refreshAccount } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // User search & mutations
  const [userSearch, setUserSearch] = useState('');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [customCreditDraft, setCustomCreditDraft] = useState<Record<string, string>>({});

  // Plan editor drafts
  const [planDrafts, setPlanDrafts] = useState<Record<ServerPlanId, ServerPlanConfig> | null>(null);
  const [savingPlanId, setSavingPlanId] = useState<ServerPlanId | null>(null);

  // System settings & usage limits state
  const [savingSystem, setSavingSystem] = useState(false);
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [selectedRetries, setSelectedRetries] = useState('2');
  const [selectedRepairRetries, setSelectedRepairRetries] = useState('2');
  const [selectedAccuracyIterations, setSelectedAccuracyIterations] = useState('2');
  const [selectedMaxMb, setSelectedMaxMb] = useState('10');
  const [selectedRateLimitMax, setSelectedRateLimitMax] = useState('10');
  const [selectedRateLimitWindowSec, setSelectedRateLimitWindowSec] = useState('60');

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [ov, usr] = await Promise.all([
        analysisService.getAdminOverview(),
        analysisService.getAdminUsers(),
      ]);
      setOverview(ov);
      setUsers(usr.users);

      const drafts = {} as Record<ServerPlanId, ServerPlanConfig>;
      for (const plan of ov.plans) {
        drafts[plan.id] = { ...plan, allowedFrameworks: [...plan.allowedFrameworks] };
      }
      setPlanDrafts(drafts);

      setSelectedModel(ov.capabilities.model);
      setSelectedRetries(String(ov.capabilities.maxRetries));
      setSelectedRepairRetries(String(ov.capabilities.maxRepairRetries ?? 2));
      setSelectedAccuracyIterations(String(ov.capabilities.maxAccuracyIterations ?? 2));
      setSelectedMaxMb(String(ov.capabilities.maxFileSizeMb));
      setSelectedRateLimitMax(String(ov.capabilities.rateLimit?.maxRequests ?? 10));
      setSelectedRateLimitWindowSec(
        String(Math.max(10, Math.round((ov.capabilities.rateLimit?.windowMs ?? 60_000) / 1000)))
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load admin telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        u.planId.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const handleUpdateUser = async (
    uid: string,
    payload: {
      suspended?: boolean;
      planId?: ServerPlanId;
      creditDelta?: number;
      setCreditsBalance?: number;
      reason?: string;
    },
    successLabel: string
  ) => {
    setUpdatingUid(uid);
    try {
      await analysisService.updateAdminUser(uid, payload);
      await Promise.all([loadAdminData(), refreshAccount()]);
      toast({
        title: 'User updated',
        description: successLabel,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Admin update failed',
        description: err instanceof Error ? err.message : 'Unexpected server error.',
        variant: 'error',
      });
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleSavePlan = async (planId: ServerPlanId) => {
    if (!planDrafts?.[planId]) return;
    const draft = planDrafts[planId];
    setSavingPlanId(planId);
    try {
      const res = await analysisService.updateAdminPlan(planId, {
        monthlyCredits: draft.monthlyCredits,
        maxProjects: draft.maxProjects,
        maxTeamSeats: draft.maxTeamSeats,
        monthlyPriceUsd: draft.monthlyPriceUsd,
        allowedFrameworks: draft.allowedFrameworks,
        allowMultiScreenshot: draft.allowMultiScreenshot,
        allowAiEditor: draft.allowAiEditor,
        allowAccuracyAnalyzer: draft.allowAccuracyAnalyzer,
        allowTeamWorkspace: draft.allowTeamWorkspace,
      });

      // Mirror updated plan to Firestore /plans/{planId} (enforced by admin rules)
      void syncPlanConfigToFirestore({
        id: res.plan.id,
        name: res.plan.name,
        monthlyCredits: res.plan.monthlyCredits,
        maxProjects: res.plan.maxProjects,
        monthlyPriceUsd: res.plan.monthlyPriceUsd,
        allowedFrameworks: res.plan.allowedFrameworks,
        allowMultiScreenshot: res.plan.allowMultiScreenshot,
        allowAiEditor: res.plan.allowAiEditor,
        allowAccuracyAnalyzer: res.plan.allowAccuracyAnalyzer,
        allowTeamWorkspace: res.plan.allowTeamWorkspace,
      });

      await Promise.all([loadAdminData(), refreshAccount()]);
      toast({
        title: `${planId} plan updated`,
        description: `Quota saved on server (${res.plan.monthlyCredits} credits, ${formatLimit(res.plan.maxProjects)} projects).`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Could not update plan',
        description: err instanceof Error ? err.message : 'Server rejected plan update.',
        variant: 'error',
      });
    } finally {
      setSavingPlanId(null);
    }
  };

  const handleSaveServerSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingSystem(true);
    try {
      const data = await analysisService.updateServerCapabilities({
        model: selectedModel,
        maxRetries: Number.parseInt(selectedRetries, 10),
        maxRepairRetries: Number.parseInt(selectedRepairRetries, 10),
        maxAccuracyIterations: Number.parseInt(selectedAccuracyIterations, 10),
        maxFileSizeMb: Number.parseInt(selectedMaxMb, 10),
        rateLimitMaxRequests: Number.parseInt(selectedRateLimitMax, 10),
        rateLimitWindowSeconds: Number.parseInt(selectedRateLimitWindowSec, 10),
      });
      await loadAdminData();
      toast({
        title: 'System settings & usage limits updated',
        description: `Model: ${data.model} · Repair retries: ${data.maxRepairRetries} · Upload cap: ${data.maxFileSizeMb} MB · Rate limit: ${data.rateLimit.maxRequests} req/${Math.round(data.rateLimit.windowMs / 1000)}s.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Failed to update settings',
        description: err instanceof Error ? err.message : 'Unexpected server error.',
        variant: 'error',
      });
    } finally {
      setSavingSystem(false);
    }
  };

  const capabilities = overview?.capabilities ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Admin Console</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Server-enforced operations dashboard for users, subscriptions, plans, AI costs, and Gemini pipeline guardrails.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          onClick={() => void loadAdminData()}
          disabled={loading}
        >
          Refresh Metrics
        </Button>
      </div>

      {capabilities && !capabilities.configured && (
        <ApiKeySetupNotice
          model={capabilities.model}
          onRecheck={() => void loadAdminData()}
          checking={loading}
        />
      )}

      {loading && !overview ? (
        <Card className="py-12 flex items-center justify-center gap-3 text-fg-muted">
          <Spinner size="md" />
          <span className="text-sm">Verifying admin privileges & loading telemetry...</span>
        </Card>
      ) : loadError ? (
        <ErrorState
          code="ADMIN_LOAD_ERROR"
          title="Could not load admin dashboard"
          description={loadError}
          action={
            <Button variant="primary" size="sm" onClick={() => void loadAdminData()}>
              Retry
            </Button>
          }
        />
      ) : overview ? (
        <>
          {/* Global KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3.5">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Total Users</span>
                <Users className="w-3.5 h-3.5 text-primary" />
              </div>
              <p className="mt-2 font-mono text-xl font-semibold text-fg tabular-nums">
                {formatNumber(overview.totalUsers)}
              </p>
              <p className="mt-1 text-[11px] text-fg-subtle">
                {overview.suspendedUsers} suspended
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Active Subs</span>
                <CreditCard className="w-3.5 h-3.5 text-accent" />
              </div>
              <p className="mt-2 font-mono text-xl font-semibold text-fg tabular-nums">
                {formatNumber(overview.activeSubscriptions)}
              </p>
              <p className="mt-1 text-[11px] text-fg-subtle">
                {overview.subscriptionsByPlan.PRO + overview.subscriptionsByPlan.BUSINESS} Pro/Biz
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Generated Sites</span>
                <FolderKanban className="w-3.5 h-3.5 text-success" />
              </div>
              <p className="mt-2 font-mono text-xl font-semibold text-fg tabular-nums">
                {formatNumber(overview.totalGeneratedWebsites)}
              </p>
              <p className="mt-1 text-[11px] text-fg-subtle">
                {overview.totalProjects} total projects
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>AI API Calls</span>
                <Activity className="w-3.5 h-3.5 text-primary" />
              </div>
              <p className="mt-2 font-mono text-xl font-semibold text-fg tabular-nums">
                {formatNumber(overview.totalApiCalls)}
              </p>
              <p className="mt-1 text-[11px] text-fg-subtle truncate">
                {formatNumber(overview.totalTokens)} tokens
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Credits Used</span>
                <Coins className="w-3.5 h-3.5 text-warning" />
              </div>
              <p className="mt-2 font-mono text-xl font-semibold text-warning-text tabular-nums">
                {formatNumber(overview.totalCreditsConsumed)}
              </p>
              <p className="mt-1 text-[11px] text-fg-subtle">Post-success only</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Est. API Cost</span>
                <DollarSign className="w-3.5 h-3.5 text-success" />
              </div>
              <p className="mt-2 font-mono text-xl font-semibold text-success-text tabular-nums">
                ${overview.totalEstimatedCostUsd.toFixed(4)}
              </p>
              <p className="mt-1 text-[11px] text-fg-subtle">Gemini token rates</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-fg-muted">
                <span>Failed Jobs</span>
                <AlertTriangle className="w-3.5 h-3.5 text-danger" />
              </div>
              <p className="mt-2 font-mono text-xl font-semibold text-danger-text tabular-nums">
                {formatNumber(overview.failedGenerations)}
              </p>
              <p className="mt-1 text-[11px] text-fg-subtle">0 credits billed</p>
            </Card>
          </div>

          {/* Section Switcher */}
          <div className="flex flex-wrap gap-2 border-b border-border pb-3">
            {(
              [
                { id: 'overview', label: 'Overview & Audit Log', icon: Activity },
                { id: 'users', label: `Users & Subscriptions (${users.length})`, icon: Users },
                { id: 'plans', label: 'Plan Configuration', icon: Sliders },
                { id: 'system', label: 'System & Usage Limits', icon: Server },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary-soft text-primary-text border border-primary-soft-border shadow-xs'
                      : 'text-fg-muted hover:bg-surface-hover hover:text-fg border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: Overview & Global Audit */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Subscription Distribution</CardTitle>
                    <CardDescription>Active user accounts grouped by configured plan tier.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {(['FREE', 'STARTER', 'PRO', 'BUSINESS'] as ServerPlanId[]).map((pid) => {
                      const count = overview.subscriptionsByPlan[pid] ?? 0;
                      const pct =
                        overview.totalUsers > 0
                          ? Math.round((count / overview.totalUsers) * 100)
                          : 0;
                      return (
                        <div key={pid} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-medium text-fg">{pid}</span>
                            <span className="text-fg-muted tabular-nums">
                              {count} users ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-primary to-accent"
                              style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Projects by Framework</CardTitle>
                    <CardDescription>Target frameworks selected across generated websites.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {Object.keys(overview.byFramework).length === 0 ? (
                      <p className="text-xs text-fg-subtle py-4">No projects generated yet.</p>
                    ) : (
                      <div className="divide-y divide-border border border-border rounded-lg">
                        {Object.entries(overview.byFramework).map(([fwId, count]) => (
                          <div
                            key={fwId}
                            className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                          >
                            <span className="font-mono text-fg">{fwId}</span>
                            <Badge variant="blue">
                              {count} {count === 1 ? 'project' : 'projects'}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Recent Global AI & Credit Ledger</CardTitle>
                  <CardDescription>
                    Last 40 server-verified credit deductions, token calls, and admin adjustments.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {overview.recentTransactions.length === 0 ? (
                    <p className="text-xs text-fg-subtle py-4">No transactions recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[780px]">
                        <thead>
                          <tr className="border-b border-border text-xs text-fg-muted">
                            <th className="py-2 pr-3 font-medium">Time</th>
                            <th className="py-2 px-3 font-medium">User UID</th>
                            <th className="py-2 px-3 font-medium">Event</th>
                            <th className="py-2 px-3 font-medium">Model</th>
                            <th className="py-2 px-3 font-medium text-right">Credits</th>
                            <th className="py-2 px-3 font-medium text-right">Tokens</th>
                            <th className="py-2 pl-3 font-medium text-right">Est. Cost</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/80 text-xs">
                          {overview.recentTransactions.map((tx) => (
                            <tr key={tx.id} className="hover:bg-surface-hover/70 transition-colors">
                              <td className="py-2.5 pr-3 font-mono text-fg-subtle tabular-nums">
                                {new Date(tx.createdAt).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-fg-secondary">
                                {tx.userId.slice(0, 12)}…
                              </td>
                              <td className="py-2.5 px-3 text-fg font-medium">
                                {tx.eventType}
                                {tx.note ? (
                                  <span className="block text-[11px] font-normal text-fg-subtle">{tx.note}</span>
                                ) : null}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-fg-muted">
                                {tx.model ?? '—'}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono font-semibold tabular-nums ${
                                  tx.creditsConsumed > 0
                                    ? 'text-warning-text'
                                    : tx.creditsConsumed < 0
                                      ? 'text-success-text'
                                      : 'text-fg-muted'
                                }`}
                              >
                                {tx.creditsConsumed > 0
                                  ? `-${tx.creditsConsumed}`
                                  : tx.creditsConsumed < 0
                                    ? `+${Math.abs(tx.creditsConsumed)}`
                                    : '0'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-fg-secondary tabular-nums">
                                {formatNumber(tx.totalTokens)}
                              </td>
                              <td className="py-2.5 pl-3 text-right font-mono text-success-text tabular-nums">
                                ${tx.estimatedCostUsd.toFixed(5)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 2: Users & Subscription Management */}
          {activeTab === 'users' && (
            <Card>
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle>User & Subscription Directory</CardTitle>
                    <CardDescription>
                      Suspend accounts, adjust server credit balances, or assign subscription tiers.
                    </CardDescription>
                  </div>
                  <div className="w-full sm:w-64">
                    <Input
                      placeholder="Filter by email, name, plan..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      leftIcon={<Search className="w-3.5 h-3.5" />}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[920px]">
                    <thead>
                      <tr className="border-b border-border text-xs text-fg-muted">
                        <th className="py-2.5 pr-3 font-medium">User</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium">Plan</th>
                        <th className="py-2.5 px-3 font-medium text-right">Projects</th>
                        <th className="py-2.5 px-3 font-medium text-right">Credits</th>
                        <th className="py-2.5 px-3 font-medium">Credit Adjustments</th>
                        <th className="py-2.5 pl-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/80 text-xs">
                      {filteredUsers.map((user) => {
                        const busy = updatingUid === user.uid;
                        const draftVal = customCreditDraft[user.uid] ?? '';
                        return (
                          <tr key={user.uid} className="hover:bg-surface-hover/70 transition-colors">
                            <td className="py-3 pr-3">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-fg">{user.displayName}</span>
                                {user.role === 'ADMIN' && (
                                  <Badge variant="violet">
                                    ADMIN
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] text-fg-muted">{user.email}</p>
                              <p className="text-[10px] font-mono text-fg-subtle">{user.uid}</p>
                            </td>
                            <td className="py-3 px-3">
                              <Badge variant={user.suspended ? 'danger' : 'success'}>
                                {user.suspended ? 'Suspended' : 'Active'}
                              </Badge>
                            </td>
                            <td className="py-3 px-3">
                              <select
                                value={user.planId}
                                disabled={busy}
                                onChange={(e) =>
                                  void handleUpdateUser(
                                    user.uid,
                                    { planId: e.target.value as ServerPlanId },
                                    `Changed ${user.email} to ${e.target.value} plan.`
                                  )
                                }
                                className="rounded-md border border-border-strong bg-surface px-2 py-1 text-xs text-fg focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                              >
                                <option value="FREE">FREE</option>
                                <option value="STARTER">STARTER</option>
                                <option value="PRO">PRO</option>
                                <option value="BUSINESS">BUSINESS</option>
                              </select>
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-fg-secondary tabular-nums">
                              {user.projectCount}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <span className="font-mono font-semibold text-fg tabular-nums">
                                {formatNumber(user.creditsBalance)}
                              </span>
                              <span className="block text-[10px] text-fg-subtle tabular-nums">
                                {formatNumber(user.creditsUsedThisPeriod)} used
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleUpdateUser(
                                      user.uid,
                                      { creditDelta: 25, reason: 'Admin grant +25' },
                                      `Added 25 credits to ${user.email}.`
                                    )
                                  }
                                >
                                  +25
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleUpdateUser(
                                      user.uid,
                                      { creditDelta: 100, reason: 'Admin grant +100' },
                                      `Added 100 credits to ${user.email}.`
                                    )
                                  }
                                >
                                  +100
                                </Button>
                                <input
                                  type="number"
                                  min={0}
                                  placeholder="Set"
                                  value={draftVal}
                                  onChange={(e) =>
                                    setCustomCreditDraft((prev) => ({
                                      ...prev,
                                      [user.uid]: e.target.value,
                                    }))
                                  }
                                  className="w-16 rounded-md border border-border-strong bg-surface px-2 py-1 text-xs font-mono text-fg placeholder:text-fg-placeholder focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy || draftVal.trim() === ''}
                                  onClick={() => {
                                    const parsed = Number.parseInt(draftVal, 10);
                                    if (!Number.isFinite(parsed) || parsed < 0) return;
                                    void handleUpdateUser(
                                      user.uid,
                                      {
                                        setCreditsBalance: parsed,
                                        reason: `Admin set balance to ${parsed}`,
                                      },
                                      `Set ${user.email} balance to ${parsed} credits.`
                                    );
                                    setCustomCreditDraft((prev) => ({ ...prev, [user.uid]: '' }));
                                  }}
                                >
                                  Apply
                                </Button>
                              </div>
                            </td>
                            <td className="py-3 pl-3 text-right">
                              <Button
                                type="button"
                                variant={user.suspended ? 'secondary' : 'danger'}
                                size="sm"
                                disabled={busy || user.role === 'ADMIN'}
                                leftIcon={
                                  user.suspended ? (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  ) : (
                                    <Ban className="w-3.5 h-3.5" />
                                  )
                                }
                                onClick={() =>
                                  void handleUpdateUser(
                                    user.uid,
                                    { suspended: !user.suspended },
                                    user.suspended
                                      ? `Restored access for ${user.email}.`
                                      : `Suspended account ${user.email}.`
                                  )
                                }
                              >
                                {user.suspended ? 'Unsuspend' : 'Suspend'}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* TAB 3: Plan Configuration Editor */}
          {activeTab === 'plans' && planDrafts && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {(['FREE', 'STARTER', 'PRO', 'BUSINESS'] as ServerPlanId[]).map((planId) => {
                const draft = planDrafts[planId];
                if (!draft) return null;
                const updateDraft = (patch: Partial<ServerPlanConfig>) =>
                  setPlanDrafts((prev) =>
                    prev ? { ...prev, [planId]: { ...prev[planId], ...patch } } : prev
                  );

                return (
                  <Card key={planId}>
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle>
                          {draft.name} ({planId})
                        </CardTitle>
                        <Badge variant="violet">
                          ${draft.monthlyPriceUsd}/mo
                        </Badge>
                      </div>
                      <CardDescription>{draft.tagline}</CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-3 gap-3">
                        <Input
                          label="Monthly Credits"
                          type="number"
                          min={0}
                          value={String(draft.monthlyCredits)}
                          onChange={(e) =>
                            updateDraft({
                              monthlyCredits: Math.max(0, Number.parseInt(e.target.value || '0', 10)),
                            })
                          }
                        />
                        <Input
                          label="Max Projects (blank=∞)"
                          type="number"
                          min={1}
                          placeholder="Unlimited"
                          value={draft.maxProjects === null ? '' : String(draft.maxProjects)}
                          onChange={(e) => {
                            const v = e.target.value.trim();
                            updateDraft({
                              maxProjects: v === '' ? null : Math.max(1, Number.parseInt(v, 10)),
                            });
                          }}
                        />
                        <Input
                          label="Team Seats"
                          type="number"
                          min={1}
                          value={String(draft.maxTeamSeats)}
                          onChange={(e) =>
                            updateDraft({
                              maxTeamSeats: Math.max(1, Number.parseInt(e.target.value || '1', 10)),
                            })
                          }
                        />
                      </div>

                      <div className="space-y-2 pt-2 border-t border-border">
                        <p className="text-xs font-medium text-fg-secondary">Allowed Frameworks</p>
                        <div className="flex flex-wrap gap-2">
                          {SUPPORTED_FRAMEWORKS.map((fw) => {
                            const checked = draft.allowedFrameworks.includes(fw.id);
                            return (
                              <button
                                key={fw.id}
                                type="button"
                                onClick={() => {
                                  const next = checked
                                    ? draft.allowedFrameworks.filter((id) => id !== fw.id)
                                    : [...draft.allowedFrameworks, fw.id];
                                  if (next.length > 0) {
                                    updateDraft({ allowedFrameworks: next });
                                  }
                                }}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-primary-soft border-primary/40 text-primary-text'
                                    : 'bg-bg-subtle border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
                                }`}
                              >
                                {fw.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-3 pt-2 border-t border-border">
                        <Toggle
                          checked={draft.allowAiEditor}
                          onChange={(v) => updateDraft({ allowAiEditor: v })}
                          label="AI Website Editor & Element Inspector"
                        />
                        <Toggle
                          checked={draft.allowMultiScreenshot}
                          onChange={(v) => updateDraft({ allowMultiScreenshot: v })}
                          label="Multi-page screenshot uploads"
                        />
                        <Toggle
                          checked={draft.allowAccuracyAnalyzer}
                          onChange={(v) => updateDraft({ allowAccuracyAnalyzer: v })}
                          label="Design Accuracy Analyzer & Refinement"
                        />
                        <Toggle
                          checked={draft.allowTeamWorkspace}
                          onChange={(v) => updateDraft({ allowTeamWorkspace: v })}
                          label="Team Workspace capabilities"
                        />
                      </div>
                    </CardContent>

                    <CardFooter>
                      <span className="text-[11px] text-fg-subtle">
                        Updated {new Date(draft.updatedAt).toLocaleTimeString()}
                      </span>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        isLoading={savingPlanId === planId}
                        onClick={() => void handleSavePlan(planId)}
                      >
                        Save {planId} Plan
                      </Button>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}

          {/* TAB 4: System & Gemini Settings */}
          {activeTab === 'system' && (
            <form onSubmit={handleSaveServerSettings}>
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Server className="w-4 h-4 text-primary" aria-hidden="true" />
                      <CardTitle>Server-Side Gemini Pipeline Settings</CardTitle>
                    </div>
                    {capabilities && (
                      <Badge variant={capabilities.configured ? 'success' : 'warning'}>
                        {capabilities.configured ? 'GEMINI_API_KEY Loaded' : 'GEMINI_API_KEY Missing'}
                      </Badge>
                    )}
                  </div>
                  <CardDescription>
                    Configure the active Gemini model, Zod validation retry budget, auto-repair retry limit, accuracy improvement loop cap, and upload cap. Enforced strictly on the server with admin verification.
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    <Select
                      label="Gemini model (server-side)"
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      options={(
                        capabilities?.availableModels ?? [
                          {
                            id: 'gemini-4-hydrogen',
                            label: 'Gemini 4 Hydrogen (Default)',
                            description: '',
                          },
                        ]
                      ).map((m) => ({
                        value: m.id,
                        label: m.label,
                      }))}
                      helperText="Overrides GEMINI_MODEL for the running server process."
                    />

                    <Select
                      label="Schema validation retries"
                      value={selectedRetries}
                      onChange={(e) => setSelectedRetries(e.target.value)}
                      options={[
                        { value: '0', label: '0 retries (1 attempt total)' },
                        { value: '1', label: '1 retry (up to 2 attempts)' },
                        { value: '2', label: '2 retries (up to 3 attempts)' },
                        { value: '3', label: '3 retries (up to 4 attempts)' },
                      ]}
                      helperText="Retries Gemini with exact Zod error paths if JSON is invalid."
                    />

                    <Select
                      label="Auto-repair loop retries"
                      value={selectedRepairRetries}
                      onChange={(e) => setSelectedRepairRetries(e.target.value)}
                      options={[
                        { value: '0', label: '0 repairs (fail immediately)' },
                        { value: '1', label: '1 auto-repair cycle' },
                        { value: '2', label: '2 auto-repair cycles' },
                        { value: '3', label: '3 auto-repair cycles' },
                        { value: '4', label: '4 auto-repair cycles' },
                        { value: '5', label: '5 auto-repair cycles' },
                      ]}
                      helperText="Max Gemini targeted patch retries when build validation fails."
                    />

                    <Select
                      label="Accuracy improvement iterations"
                      value={selectedAccuracyIterations}
                      onChange={(e) => setSelectedAccuracyIterations(e.target.value)}
                      options={[
                        { value: '1', label: '1 iteration max' },
                        { value: '2', label: '2 iterations max (default)' },
                        { value: '3', label: '3 iterations max' },
                        { value: '4', label: '4 iterations max' },
                        { value: '5', label: '5 iterations max' },
                      ]}
                      helperText="Upper bound for automated Improve Design Accuracy refinement passes."
                    />

                    <Select
                      label="Max screenshot size"
                      value={selectedMaxMb}
                      onChange={(e) => setSelectedMaxMb(e.target.value)}
                      options={[
                        { value: '5', label: '5 MB' },
                        { value: '10', label: '10 MB' },
                        { value: '15', label: '15 MB' },
                        { value: '25', label: '25 MB' },
                      ]}
                      helperText="Enforced on POST /api/analyze alongside magic-byte checks."
                    />

                    <Input
                      label="API rate limit (requests per window)"
                      type="number"
                      min={1}
                      max={120}
                      value={selectedRateLimitMax}
                      onChange={(e) => setSelectedRateLimitMax(e.target.value)}
                      helperText="Max AI requests per user/IP across analyze, generate, repair, edit, and accuracy routes."
                    />

                    <Select
                      label="Rate limit window duration"
                      value={selectedRateLimitWindowSec}
                      onChange={(e) => setSelectedRateLimitWindowSec(e.target.value)}
                      options={[
                        { value: '30', label: '30 seconds' },
                        { value: '60', label: '60 seconds (1 minute)' },
                        { value: '120', label: '120 seconds (2 minutes)' },
                        { value: '300', label: '300 seconds (5 minutes)' },
                        { value: '600', label: '600 seconds (10 minutes)' },
                      ]}
                      helperText="Sliding window used to compute X-RateLimit-Remaining and HTTP 429 Retry-After."
                    />
                  </div>
                </CardContent>

                <CardFooter>
                  <span className="text-xs text-fg-muted font-mono tabular-nums">
                    Active usage limit: {capabilities?.rateLimit.maxRequests ?? 10} req /{' '}
                    {Math.round((capabilities?.rateLimit.windowMs ?? 60000) / 1000)}s
                  </span>
                  <Button type="submit" variant="primary" size="sm" isLoading={savingSystem}>
                    Apply Server Settings
                  </Button>
                </CardFooter>
              </Card>
            </form>
          )}
        </>
      ) : null}
    </div>
  );
}

