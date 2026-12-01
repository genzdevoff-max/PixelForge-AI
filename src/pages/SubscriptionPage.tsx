import React, { useEffect, useState } from 'react';
import { Check, CreditCard, Info, ShieldCheck, X } from 'lucide-react';
import { useAuth, useToast } from '../hooks';
import { analysisService, type ServerPlanConfig } from '../services';
import { formatLimit, formatNumber } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Modal,
  Spinner,
} from '../components/ui';

export function SubscriptionPage() {
  const { account, subscription, activePlan, projectCount } = useAuth();
  const { toast } = useToast();
  const [plans, setPlans] = useState<ServerPlanConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUpgradePlan, setSelectedUpgradePlan] = useState<ServerPlanConfig | null>(null);

  useEffect(() => {
    let active = true;
    analysisService
      .getPlans()
      .then((res) => {
        if (active) setPlans(res.plans);
      })
      .catch(() => {
        if (active) {
          toast({
            title: 'Could not load server plans',
            description: 'Refresh the page to retry fetching configurable plan tiers.',
            variant: 'error',
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [toast]);

  const currentPlanId = account?.planId ?? 'FREE';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Subscription & Plans</h1>
          <p className="mt-1 text-sm text-fg-muted">
            Live server-enforced plan quotas, feature gates, and credit allowances.
          </p>
        </div>
        {subscription && (
          <Badge variant="blue">
            Status: {subscription.status} · Billing Not Yet Connected
          </Badge>
        )}
      </div>

      {/* Honest Billing Status Notice */}
      <Card className="border-primary-soft-border bg-primary-soft/60 shadow-none">
        <div className="flex items-start gap-3">
          <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 text-sm">
            <p className="font-medium text-fg">
              Payment checkout is not yet configured
            </p>
            <p className="text-xs text-fg-muted leading-relaxed">
              Plan quotas, credit balances, and feature gates below are enforced live on the server for your account. Self-serve Stripe/payment checkout is not yet enabled — no fake payments are processed. Administrators can assign plans or grant credits from the Admin Console.
            </p>
          </div>
        </div>
      </Card>

      {/* Current Subscription Summary */}
      {account && activePlan && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CreditCard className="w-4 h-4 text-accent" aria-hidden="true" />
                <CardTitle>Your Active Subscription</CardTitle>
              </div>
              <Badge variant="violet">{activePlan.name} Plan</Badge>
            </div>
            <CardDescription>{activePlan.tagline}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
                <p className="text-[11px] text-fg-subtle">Credits Remaining</p>
                <p className="mt-1 font-mono text-xl font-semibold text-fg tabular-nums">
                  {formatNumber(account.creditsBalance)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
                <p className="text-[11px] text-fg-subtle">Monthly Allowance</p>
                <p className="mt-1 font-mono text-xl font-semibold text-fg tabular-nums">
                  {formatNumber(activePlan.monthlyCredits)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
                <p className="text-[11px] text-fg-subtle">Projects Used</p>
                <p className="mt-1 font-mono text-xl font-semibold text-fg tabular-nums">
                  {projectCount} / {formatLimit(activePlan.maxProjects)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-bg-subtle p-3.5">
                <p className="text-[11px] text-fg-subtle">Allowed Frameworks</p>
                <p className="mt-1 font-mono text-xl font-semibold text-fg tabular-nums">
                  {activePlan.allowedFrameworks.length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Configurable Plan Grid */}
      {loading ? (
        <Card className="py-10 flex items-center justify-center gap-3 text-fg-muted">
          <Spinner size="sm" />
          <span className="text-sm">Loading configurable plans...</span>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {plans.map((plan) => {
            const isCurrent = plan.id === currentPlanId;
            return (
              <Card
                key={plan.id}
                className={
                  isCurrent
                    ? 'border-primary ring-1 ring-primary/20 shadow-elevated bg-surface flex flex-col justify-between'
                    : 'flex flex-col justify-between'
                }
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold text-fg">{plan.name}</h2>
                    {isCurrent && <Badge variant="blue">Current</Badge>}
                  </div>

                  <div>
                    <span className="text-3xl font-bold text-fg tabular-nums">
                      ${plan.monthlyPriceUsd}
                    </span>
                    <span className="text-xs text-fg-muted"> / month</span>
                    <p className="mt-1.5 text-xs text-fg-muted min-h-[32px]">{plan.tagline}</p>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-border text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-fg-muted">Monthly credits</span>
                      <span className="font-mono font-semibold text-fg">
                        {formatNumber(plan.monthlyCredits)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-fg-muted">Projects</span>
                      <span className="font-mono font-semibold text-fg">
                        {plan.maxProjects === null ? 'Unlimited (fair use)' : formatNumber(plan.maxProjects)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-fg-muted">Team seats</span>
                      <span className="font-mono font-semibold text-fg">
                        {formatNumber(plan.maxTeamSeats)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-fg-muted">Frameworks</span>
                      <span className="font-mono font-semibold text-fg">
                        {plan.allowedFrameworks.length} targets
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-2 pt-3 border-t border-border text-xs">
                    {[
                      { label: 'AI Website Editor & Inspector', enabled: plan.allowAiEditor },
                      { label: 'Multi-page screenshots', enabled: plan.allowMultiScreenshot },
                      { label: 'Design Accuracy Analyzer', enabled: plan.allowAccuracyAnalyzer },
                      { label: 'Team Workspace', enabled: plan.allowTeamWorkspace },
                    ].map((feature) => (
                      <li key={feature.label} className="flex items-center gap-2">
                        {feature.enabled ? (
                          <Check className="w-3.5 h-3.5 text-success shrink-0" />
                        ) : (
                          <X className="w-3.5 h-3.5 text-fg-subtle/60 shrink-0" />
                        )}
                        <span className={feature.enabled ? 'text-fg-secondary' : 'text-fg-subtle'}>
                          {feature.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <CardFooter className="mt-6 pt-4 border-t border-border">
                  <Button
                    variant={isCurrent ? 'secondary' : 'primary'}
                    size="sm"
                    fullWidth
                    disabled={isCurrent}
                    onClick={() => setSelectedUpgradePlan(plan)}
                  >
                    {isCurrent ? 'Active Plan' : `Upgrade to ${plan.name}`}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {/* Honest Billing Not Configured Modal */}
      <Modal
        open={Boolean(selectedUpgradePlan)}
        onClose={() => setSelectedUpgradePlan(null)}
        title={`Billing Not Yet Configured (${selectedUpgradePlan?.name ?? ''})`}
        description="Self-serve payment checkout has not been connected to a payment processor yet."
      >
        <div className="space-y-4 text-sm text-fg-secondary">
          <div className="rounded-lg border border-border bg-bg-subtle p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-fg-muted leading-relaxed">
              <p className="text-fg font-medium">
                No payment was charged and your plan was not changed.
              </p>
              <p>
                PixelForge AI enforces plan limits ({selectedUpgradePlan?.monthlyCredits} credits /{' '}
                {selectedUpgradePlan?.maxProjects === null
                  ? 'unlimited fair-use projects'
                  : `${selectedUpgradePlan?.maxProjects} projects`}
                ) on the server. To test higher tiers during evaluation, an administrator can assign the{' '}
                <span className="font-mono text-fg">{selectedUpgradePlan?.id}</span> plan from the Admin Console.
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setSelectedUpgradePlan(null)}>
              Understood
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

