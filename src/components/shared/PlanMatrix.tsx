import React, { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { PLAN_LIST } from '../../config';
import { BillingInterval, Plan } from '../../types';
import { formatCurrencyUsd, formatLimit, formatNumber } from '../../lib/format';
import { Badge, Button, Card, Modal } from '../ui';
import { cn } from '../../lib/cn';

export interface PlanMatrixProps {
  showComparisonTable?: boolean;
}

export function PlanMatrix({ showComparisonTable = true }: PlanMatrixProps) {
  const [interval, setInterval] = useState<BillingInterval>(BillingInterval.MONTHLY);
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-fg tracking-tight">
            Configurable plan tiers
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            All limits, monthly credit quotas, and seats are sourced directly from central plan configuration.
          </p>
        </div>

        <div
          role="group"
          aria-label="Billing interval"
          className="inline-flex items-center gap-1 rounded-lg bg-bg-subtle border border-border p-1 self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setInterval(BillingInterval.MONTHLY)}
            aria-pressed={interval === BillingInterval.MONTHLY}
            className={cn(
              'px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-all',
              interval === BillingInterval.MONTHLY
                ? 'bg-surface text-fg shadow-xs border border-border'
                : 'text-fg-muted hover:text-fg border border-transparent'
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setInterval(BillingInterval.ANNUAL)}
            aria-pressed={interval === BillingInterval.ANNUAL}
            className={cn(
              'px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-all',
              interval === BillingInterval.ANNUAL
                ? 'bg-surface text-fg shadow-xs border border-border'
                : 'text-fg-muted hover:text-fg border border-transparent'
            )}
          >
            Annual (Save 20%)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {PLAN_LIST.map((plan) => {
          const price =
            interval === BillingInterval.ANNUAL ? plan.annualPriceUsd : plan.monthlyPriceUsd;

          return (
            <Card
              key={plan.id}
              className={cn(
                'flex flex-col justify-between transition-all duration-150',
                plan.highlighted && 'border-primary ring-1 ring-primary/20 shadow-elevated'
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-fg-subtle">{plan.audience}</p>
                  {plan.highlighted && <Badge variant="blue">Recommended</Badge>}
                </div>
                <h3 className="mt-2.5 text-lg font-semibold text-fg">{plan.name}</h3>
                <p className="mt-1.5 text-sm text-fg-muted leading-relaxed min-h-[42px]">
                  {plan.description}
                </p>

                <div className="mt-5 pb-5 border-b border-border flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold text-fg tabular-nums tracking-tight">
                    {formatCurrencyUsd(price)}
                  </span>
                  <span className="text-xs text-fg-subtle">
                    {price === 0 ? '/ forever' : '/ month'}
                  </span>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-fg-subtle">Monthly credits</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-fg tabular-nums">
                      {formatNumber(plan.limits.monthlyCredits)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-fg-subtle">Active projects</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-fg tabular-nums">
                      {formatLimit(plan.limits.maxProjects)}
                    </dd>
                  </div>
                </dl>

                <ul className="mt-5 space-y-2.5 text-sm text-fg-secondary">
                  {plan.includedCapabilities.map((cap) => (
                    <li key={cap} className="flex items-start gap-2.5">
                      <Check
                        className="w-4 h-4 text-primary shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span className="text-xs text-fg-secondary leading-relaxed">{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-4 border-t border-border">
                <Button
                  variant={plan.highlighted ? 'accent' : 'secondary'}
                  fullWidth
                  rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                  onClick={() => setSelectedPlan(plan)}
                >
                  Select {plan.name}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {showComparisonTable && (
        <div className="rounded-xl border border-border bg-surface shadow-card overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-border bg-bg-subtle text-xs text-fg-muted">
                <th className="py-3.5 px-5 font-semibold">Resource Limit</th>
                {PLAN_LIST.map((plan) => (
                  <th
                    key={plan.id}
                    className={cn(
                      'py-3.5 px-4 font-semibold text-right',
                      plan.highlighted ? 'text-primary-text' : 'text-fg'
                    )}
                  >
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm">
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">Monthly generation credits</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right font-mono text-xs text-fg tabular-nums">
                    {formatNumber(p.limits.monthlyCredits)}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">Maximum active projects</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right font-mono text-xs text-fg tabular-nums">
                    {formatLimit(p.limits.maxProjects)}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">Max screenshot upload size</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right font-mono text-xs text-fg tabular-nums">
                    {p.limits.maxUploadSizeMb} MB
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">Files per project</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right font-mono text-xs text-fg tabular-nums">
                    {formatNumber(p.limits.maxFilesPerProject)}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">Team seats</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right font-mono text-xs text-fg tabular-nums">
                    {formatNumber(p.limits.maxTeamSeats)}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">Concurrent generation jobs</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right font-mono text-xs text-fg tabular-nums">
                    {formatNumber(p.limits.concurrentJobs)}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">Custom design token export</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right text-xs text-fg-muted">
                    {p.limits.customDesignTokens ? (
                      <span className="font-medium text-success-text">Included</span>
                    ) : (
                      'Not included'
                    )}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">GitHub repository export</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right text-xs text-fg-muted">
                    {p.limits.githubExport ? (
                      <span className="font-medium text-success-text">Included</span>
                    ) : (
                      'Not included'
                    )}
                  </td>
                ))}
              </tr>
              <tr className="hover:bg-bg-subtle/70 transition-colors">
                <td className="py-3 px-5 text-fg-secondary">REST API access</td>
                {PLAN_LIST.map((p) => (
                  <td key={p.id} className="py-3 px-4 text-right text-xs text-fg-muted">
                    {p.limits.apiAccess ? (
                      <span className="font-medium text-success-text">Included</span>
                    ) : (
                      'Not included'
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={selectedPlan !== null}
        onClose={() => setSelectedPlan(null)}
        title={selectedPlan ? `${selectedPlan.name} Plan — Billing Coming Soon` : 'Billing'}
        description="Subscription checkout and payment webhooks will be enabled in a later phase."
        footer={
          <Button variant="primary" onClick={() => setSelectedPlan(null)}>
            Understood
          </Button>
        }
      >
        {selectedPlan && (
          <div className="space-y-4">
            <p className="text-sm text-fg-secondary leading-relaxed">
              You selected the <strong className="text-fg">{selectedPlan.name}</strong> tier (
              <span className="font-mono tabular-nums">
                {formatCurrencyUsd(
                  interval === BillingInterval.ANNUAL
                    ? selectedPlan.annualPriceUsd
                    : selectedPlan.monthlyPriceUsd
                )}
              </span>
              /month, {interval === BillingInterval.ANNUAL ? 'billed annually' : 'billed monthly'}).
            </p>
            <div className="rounded-lg border border-border bg-bg-subtle p-4 text-xs text-fg-muted space-y-1.5">
              <div className="flex justify-between">
                <span>Monthly credits</span>
                <span className="font-mono font-medium text-fg tabular-nums">
                  {formatNumber(selectedPlan.limits.monthlyCredits)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Active project quota</span>
                <span className="font-mono font-medium text-fg tabular-nums">
                  {formatLimit(selectedPlan.limits.maxProjects)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Max upload size</span>
                <span className="font-mono font-medium text-fg tabular-nums">
                  {selectedPlan.limits.maxUploadSizeMb} MB
                </span>
              </div>
            </div>
            <p className="text-xs text-fg-subtle">
              Online card checkout is not yet enabled. No payment is collected here—administrators can assign plan tiers and credit grants from the Admin Console.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
