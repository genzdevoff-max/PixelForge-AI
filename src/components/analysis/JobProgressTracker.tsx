import React from 'react';
import { AlertCircle, CheckCircle2, Circle, Loader2 } from 'lucide-react';
import { GenerationJob, GenerationStatus } from '../../types';
import { formatNumber } from '../../lib/format';
import { Card } from '../ui';
import { cn } from '../../lib/cn';

const ANALYSIS_STEPS: Array<{ status: GenerationStatus; label: string }> = [
  { status: GenerationStatus.QUEUED, label: 'Queued' },
  { status: GenerationStatus.ANALYZING_DESIGN, label: 'Analyzing Screenshot' },
  { status: GenerationStatus.EXTRACTING_TOKENS, label: 'Extracting Tokens' },
  { status: GenerationStatus.VALIDATING_OUTPUT, label: 'Validating Schema' },
  { status: GenerationStatus.COMPLETED, label: 'Complete' },
];

const CODEGEN_STEPS: Array<{ status: GenerationStatus; label: string }> = [
  { status: GenerationStatus.QUEUED, label: 'Queued' },
  { status: GenerationStatus.SYNTHESIZING_CODE, label: 'Generating Code' },
  { status: GenerationStatus.BUILDING_PREVIEW, label: 'Building Preview' },
  { status: GenerationStatus.REPAIRING_CODE, label: 'Auto-Repair' },
  { status: GenerationStatus.COMPLETED, label: 'Complete' },
];

const REPAIR_STEPS: Array<{ status: GenerationStatus; label: string }> = [
  { status: GenerationStatus.QUEUED, label: 'Queued' },
  { status: GenerationStatus.REPAIRING_CODE, label: 'Patching Affected Files' },
  { status: GenerationStatus.BUILDING_PREVIEW, label: 'Rebuilding Sandbox' },
  { status: GenerationStatus.COMPLETED, label: 'Complete' },
];

function getStepIndex(
  steps: Array<{ status: GenerationStatus; label: string }>,
  job: GenerationJob
): number {
  const direct = steps.findIndex((s) => s.status === job.status);
  if (direct >= 0) return direct;

  for (let i = job.stageHistory.length - 1; i >= 0; i--) {
    const idx = steps.findIndex((s) => s.status === job.stageHistory[i].status);
    if (idx >= 0) return idx;
  }
  return 1;
}

function getJobHeading(job: GenerationJob): string {
  const isCompleted = job.status === GenerationStatus.COMPLETED;
  const isFailed = job.status === GenerationStatus.FAILED;

  if (job.kind === 'CODE_GENERATION') {
    if (isCompleted) return 'Website Code Generated & Validated';
    if (isFailed) return 'Website Code Generation Failed';
    if (job.status === GenerationStatus.REPAIRING_CODE) {
      return 'Auto-Repairing Affected Files with Gemini';
    }
    if (job.status === GenerationStatus.BUILDING_PREVIEW) {
      return 'Bundling & Validating Sandboxed Preview';
    }
    return 'Generating Multi-File Website Code';
  }

  if (job.kind === 'CODE_REPAIR') {
    if (isCompleted) return 'Targeted Auto-Repair Completed';
    if (isFailed) return 'Auto-Repair Failed';
    return 'Repairing Affected Files with Gemini';
  }

  if (isCompleted) return 'Design Analysis Completed';
  if (isFailed) return 'Design Analysis Failed';
  return 'Analyzing Screenshot with Gemini';
}

export interface JobProgressTrackerProps {
  job: GenerationJob;
  className?: string;
}

export function JobProgressTracker({ job, className }: JobProgressTrackerProps) {
  const isFailed = job.status === GenerationStatus.FAILED;
  const isCompleted = job.status === GenerationStatus.COMPLETED;

  const steps =
    job.kind === 'CODE_GENERATION'
      ? CODEGEN_STEPS
      : job.kind === 'CODE_REPAIR'
      ? REPAIR_STEPS
      : ANALYSIS_STEPS;

  const currentIdx = getStepIndex(steps, job);
  const repairAttempted = (job.repairAttempts ?? 0) > 0;

  return (
    <Card className={cn('space-y-5', className)}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs text-fg-subtle font-mono">
            Job {job.id} · Model {job.model} · Attempt {Math.max(1, job.attempts)}/
            {1 + job.maxRetries}
            {job.maxRepairRetries !== undefined && job.kind !== 'DESIGN_ANALYSIS'
              ? ` · Repairs ${job.repairAttempts ?? 0}/${job.maxRepairRetries}`
              : ''}
          </p>
          <h3 className="mt-1 text-base font-semibold text-fg">{getJobHeading(job)}</h3>
        </div>

        {job.tokenUsage && (
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-fg-secondary">
            <span>{formatNumber(job.tokenUsage.totalTokens)} tokens</span>
            <span aria-hidden="true" className="text-border-strong">
              ·
            </span>
            <span>est. ${job.tokenUsage.estimatedCostUsd.toFixed(5)}</span>
          </div>
        )}
      </div>

      {/* Horizontal real-pipeline stage stepper */}
      <div
        className={cn(
          'grid gap-2.5',
          steps.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-5'
        )}
      >
        {steps.map((step, idx) => {
          const isSkippedRepair =
            job.kind === 'CODE_GENERATION' &&
            step.status === GenerationStatus.REPAIRING_CODE &&
            isCompleted &&
            !repairAttempted;

          const completedStep =
            !isSkippedRepair && (isCompleted || (!isFailed && idx < currentIdx));
          const activeStep = !isFailed && !isCompleted && idx === currentIdx;
          const failedHere = isFailed && idx === currentIdx;

          return (
            <div
              key={step.status}
              className={cn(
                'rounded-lg border px-3 py-2.5 flex items-center gap-2 text-xs font-medium',
                completedStep && 'border-success-soft-border bg-success-soft text-success-text',
                activeStep && 'border-primary-soft-border bg-primary-soft text-primary-text',
                failedHere && 'border-danger-soft-border bg-danger-soft text-danger-text',
                isSkippedRepair && 'border-border bg-bg-subtle text-fg-subtle',
                !completedStep &&
                  !activeStep &&
                  !failedHere &&
                  !isSkippedRepair &&
                  'border-border bg-bg-subtle text-fg-subtle'
              )}
            >
              {completedStep ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : activeStep ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : failedHere ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Circle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {isSkippedRepair ? 'No Repair Needed' : step.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Stage log history */}
      <div className="rounded-lg border border-border bg-bg-subtle divide-y divide-border">
        {job.stageHistory.map((entry, idx) => (
          <div
            key={`${entry.timestamp}-${idx}`}
            className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-mono text-[11px] font-medium text-fg-subtle shrink-0">
                {entry.status}
              </span>
              <span className="text-fg-secondary leading-relaxed">{entry.message}</span>
            </div>
            <span className="font-mono text-[11px] text-fg-subtle tabular-nums shrink-0">
              {new Date(entry.timestamp).toLocaleTimeString()}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
