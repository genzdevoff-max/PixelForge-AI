import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Coins, Plus, RefreshCw } from 'lucide-react';
import { buildProjectDetailPath, ROUTES } from '../config';
import { useAuth } from '../hooks';
import { analysisService, type UsageListResponse } from '../services';
import { formatLimit, formatNumber } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Spinner,
} from '../components/ui';

function formatEventLabel(eventType: string): string {
  switch (eventType) {
    case 'DESIGN_ANALYSIS':
    case 'ANALYSIS':
      return 'Screenshot Analysis';
    case 'CODE_GENERATION':
    case 'CODEGEN':
      return 'Code Generation';
    case 'AI_EDIT':
      return 'AI Website Edit';
    case 'ACCURACY_IMPROVEMENT':
    case 'ACCURACY_IMPROVE':
      return 'Accuracy Refinement';
    case 'ACCURACY_CRITIQUE':
      return 'Accuracy Critique';
    case 'CODE_REPAIR':
    case 'REPAIR':
      return 'Auto-Repair';
    case 'ADMIN_ADJUSTMENT':
      return 'Admin Adjustment';
    default:
      return eventType;
  }
}

export function UsagePage() {
  const { refreshAccount } = useAuth();
  const [usageData, setUsageData] = useState<UsageListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsage = async () => {
    setLoading(true);
    setError(null);
    try {
      const [data] = await Promise.all([analysisService.listUsage(), refreshAccount()]);
      setUsageData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load usage records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const records = usageData?.records ?? [];
  const totals = usageData?.totals;
  const account = usageData?.account;
  const plan = usageData?.plan;
  const creditCosts = usageData?.creditCosts ?? {
    ANALYSIS: 1,
    CODEGEN: 2,
    AI_EDIT: 1,
    ACCURACY_IMPROVE: 1,
    ACCURACY_CRITIQUE: 0,
    REPAIR: 0,
  };

  const quotaPct =
    account && plan
      ? Math.min(100, Math.max(0, Math.round((account.creditsBalance / Math.max(1, plan.monthlyCredits)) * 100)))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Usage & Credits</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Server-verified credit ledger, Gemini token consumption, and estimated USD cost per completed operation.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => void loadUsage()}
            disabled={loading}
          >
            Refresh
          </Button>
          <Link to={ROUTES.APP_SUBSCRIPTION}>
            <Button variant="secondary" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
              Manage Plan
            </Button>
          </Link>
        </div>
      </div>

      {loading ? (
        <Card className="py-10 flex items-center justify-center gap-3 text-fg-muted">
          <Spinner size="sm" />
          <span className="text-sm">Loading server credit ledger...</span>
        </Card>
      ) : error ? (
        <ErrorState
          code="USAGE_LOAD_ERROR"
          title="Could not load usage telemetry"
          description={error}
        />
      ) : (
        <div className="space-y-6">
          {/* Account Credit Balance Banner */}
          {account && plan && (
            <Card>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2.5">
                    <Coins className="w-4 h-4 text-primary" aria-hidden="true" />
                    <span className="text-sm font-semibold text-fg">
                      Active Plan: {plan.name}
                    </span>
                    <Badge variant="violet">
                      {plan.id}
                    </Badge>
                  </div>
                  <p className="text-xs text-fg-muted">
                    Credits are deducted server-side only after successful AI completions. Failed or canceled requests are never billed, and idempotency keys prevent duplicate charges.
                  </p>
                  <div className="pt-1 space-y-1.5 max-w-md">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-fg font-medium">
                        {formatNumber(account.creditsBalance)} credits remaining
                      </span>
                      <span className="text-fg-subtle tabular-nums">
                        {formatNumber(account.creditsUsedThisPeriod)} used / {formatNumber(plan.monthlyCredits)} quota
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
                        style={{ width: `${quotaPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:min-w-[260px]">
                  <div className="rounded-lg border border-border bg-bg-subtle p-3">
                    <p className="text-[11px] text-fg-subtle">Project Quota</p>
                    <p className="mt-1 font-mono text-base font-semibold text-fg">
                      {formatLimit(plan.maxProjects)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-bg-subtle p-3">
                    <p className="text-[11px] text-fg-subtle">Team Seats</p>
                    <p className="mt-1 font-mono text-base font-semibold text-fg">
                      {formatNumber(plan.maxTeamSeats)}
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* KPI Summary Grid */}
          {totals && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <p className="text-xs text-fg-muted">Credits Consumed</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-primary-text tabular-nums">
                  {formatNumber(totals.totalCreditsConsumed)}
                </p>
              </Card>
              <Card>
                <p className="text-xs text-fg-muted">Completed AI Calls</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-fg tabular-nums">
                  {formatNumber(totals.totalJobs)}
                </p>
              </Card>
              <Card>
                <p className="text-xs text-fg-muted">Total Gemini Tokens</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-fg tabular-nums">
                  {formatNumber(totals.totalTokens)}
                </p>
              </Card>
              <Card>
                <p className="text-xs text-fg-muted">Estimated AI Cost (USD)</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-success-text tabular-nums">
                  ${totals.totalEstimatedCostUsd.toFixed(5)}
                </p>
              </Card>
            </div>
          )}

          {/* Action Credit Pricing Reference */}
          <Card>
            <CardHeader>
              <CardTitle>Credit Cost Schedule</CardTitle>
              <CardDescription>
                Authoritative server-side credit costs deducted only upon successful completion.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {Object.entries(creditCosts).map(([key, cost]) => (
                  <div
                    key={key}
                    className="rounded-lg border border-border bg-bg-subtle p-3 flex flex-col justify-between"
                  >
                    <span className="text-xs text-fg-muted">{formatEventLabel(key)}</span>
                    <span className="mt-2 font-mono text-sm font-semibold text-fg tabular-nums">
                      {cost === 0 ? 'Included (0)' : `${cost} ${cost === 1 ? 'credit' : 'credits'}`}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Credit & Token Ledger */}
          {records.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Credit & AI Usage Ledger</CardTitle>
                <CardDescription>
                  Immutable server audit log of every credit deduction, adjustment, and Gemini token response.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="border-b border-border text-xs text-fg-muted">
                        <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                        <th className="py-2.5 px-3 font-medium">Operation</th>
                        <th className="py-2.5 px-3 font-medium">Model</th>
                        <th className="py-2.5 px-3 font-medium text-right">Credits</th>
                        <th className="py-2.5 px-3 font-medium text-right">Balance</th>
                        <th className="py-2.5 px-3 font-medium text-right">Tokens</th>
                        <th className="py-2.5 px-3 font-medium text-right">Est. Cost</th>
                        <th className="py-2.5 pl-3 font-medium text-right">Project</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/80 text-xs">
                      {records.map((rec) => (
                        <tr key={rec.id} className="hover:bg-surface-hover/70 transition-colors">
                          <td className="py-3 pr-4 font-mono text-fg-subtle tabular-nums">
                            {new Date(rec.createdAt).toLocaleString()}
                          </td>
                          <td className="py-3 px-3 text-fg font-medium">
                            {formatEventLabel(rec.eventType)}
                            {rec.note ? (
                              <span className="block text-[11px] text-fg-subtle font-normal">
                                {rec.note}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-3 px-3 font-mono text-fg-secondary">{rec.model ?? '—'}</td>
                          <td
                            className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                              rec.creditsConsumed > 0
                                ? 'text-warning-text'
                                : rec.creditsConsumed < 0
                                  ? 'text-success-text'
                                  : 'text-fg-muted'
                            }`}
                          >
                            {rec.creditsConsumed > 0
                              ? `-${rec.creditsConsumed}`
                              : rec.creditsConsumed < 0
                                ? `+${Math.abs(rec.creditsConsumed)}`
                                : '0'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-fg tabular-nums">
                            {formatNumber(rec.balanceAfter)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-fg-secondary tabular-nums">
                            {formatNumber(rec.totalTokens)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-success-text tabular-nums">
                            ${rec.estimatedCostUsd.toFixed(5)}
                          </td>
                          <td className="py-3 pl-3 text-right">
                            {rec.projectId ? (
                              <Link
                                to={buildProjectDetailPath(rec.projectId)}
                                className="text-primary-text hover:underline font-medium"
                              >
                                View
                              </Link>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : (
            <EmptyState
              icon={<Activity className="w-5 h-5" />}
              title="No credit transactions yet"
              description="Analyze a screenshot or generate a website to log real credits, Gemini tokens, and estimated USD costs here."
              action={
                <Link to={ROUTES.APP_PROJECTS_NEW}>
                  <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />}>
                    Analyze Screenshot
                  </Button>
                </Link>
              }
            />
          )}
        </div>
      )}
    </div>
  );
}

