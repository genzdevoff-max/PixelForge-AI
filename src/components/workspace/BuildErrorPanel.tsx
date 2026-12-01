import React from 'react';
import { AlertTriangle, CheckCircle2, FileWarning, Wrench } from 'lucide-react';
import type { BuildDiagnostic } from '../../types';
import { Badge, Button, Card } from '../ui';
import { cn } from '../../lib/cn';

export interface BuildErrorPanelProps {
  buildDiagnostics: BuildDiagnostic[];
  runtimeDiagnostics: BuildDiagnostic[];
  onTriggerRepair: (diagnostics: BuildDiagnostic[]) => void;
  isRepairing: boolean;
  repairAttempts?: number;
  maxRepairRetries?: number;
  className?: string;
}

const KIND_LABELS: Record<BuildDiagnostic['kind'], string> = {
  'compile-error': 'Compile Error',
  'missing-import': 'Missing Import',
  'console-error': 'Console Error',
  'runtime-error': 'Runtime Error',
  'broken-image': 'Broken Image',
  'validation-error': 'Validation Error',
};

export function BuildErrorPanel({
  buildDiagnostics,
  runtimeDiagnostics,
  onTriggerRepair,
  isRepairing,
  repairAttempts = 0,
  maxRepairRetries = 2,
  className,
}: BuildErrorPanelProps) {
  const combined = [...buildDiagnostics, ...runtimeDiagnostics];
  const errors = combined.filter((d) => d.severity === 'error');
  const warnings = combined.filter((d) => d.severity === 'warning');

  if (combined.length === 0) {
    return (
      <Card
        padding="sm"
        className={cn(
          'flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-success-soft-border bg-success-soft shadow-none',
          className
        )}
      >
        <div className="flex items-center gap-2.5 text-xs text-success-text">
          <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
          <span className="font-semibold">Build & Sandbox Validation Passed</span>
          <span className="opacity-85">
            No compile errors, missing imports, runtime errors, or broken images detected.
          </span>
        </div>
        {repairAttempts > 0 && (
          <span className="text-[11px] font-mono text-success-text tabular-nums">
            Auto-repaired in {repairAttempts} cycle{repairAttempts === 1 ? '' : 's'}
          </span>
        )}
      </Card>
    );
  }

  return (
    <Card
      padding="none"
      className={cn(
        'overflow-hidden',
        errors.length > 0 ? 'border-danger-soft-border bg-surface' : 'border-warning-soft-border bg-surface',
        className
      )}
    >
      <div
        className={cn(
          'px-4 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3',
          errors.length > 0
            ? 'border-danger-soft-border bg-danger-soft/50'
            : 'border-warning-soft-border bg-warning-soft/50'
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {errors.length > 0 ? (
            <AlertTriangle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
          ) : (
            <FileWarning className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
          )}
          <h3 className="text-sm font-semibold text-fg">
            Build & Sandbox Diagnostics
          </h3>
          {errors.length > 0 && (
            <Badge variant="danger">
              {errors.length} error{errors.length === 1 ? '' : 's'}
            </Badge>
          )}
          {warnings.length > 0 && (
            <Badge variant="warning">
              {warnings.length} warning{warnings.length === 1 ? '' : 's'}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[11px] font-mono text-fg-muted tabular-nums">
            Repair budget: {repairAttempts}/{maxRepairRetries}
          </span>
          <Button
            variant={errors.length > 0 ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onTriggerRepair(errors.length > 0 ? errors : combined)}
            isLoading={isRepairing}
            leftIcon={<Wrench className="w-3.5 h-3.5" />}
          >
            {isRepairing ? 'Repairing Affected Files...' : 'Auto-Repair with Gemini'}
          </Button>
        </div>
      </div>

      <div className="divide-y divide-border max-h-64 overflow-y-auto">
        {combined.map((diag) => {
          const isError = diag.severity === 'error';
          const location = diag.filePath
            ? `${diag.filePath}${diag.line ? `:${diag.line}` : ''}${
                diag.column ? `:${diag.column}` : ''
              }`
            : 'sandbox runtime';

          return (
            <div
              key={diag.id}
              className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      'font-mono text-[11px] font-medium px-1.5 py-0.5 rounded',
                      isError
                        ? 'bg-danger-soft text-danger-text'
                        : 'bg-warning-soft text-warning-text'
                    )}
                  >
                    {KIND_LABELS[diag.kind] ?? diag.kind}
                  </span>
                  <span className="font-mono text-[11px] text-fg-subtle truncate">
                    {location}
                  </span>
                </div>
                <p className="text-fg font-mono text-[12px] leading-relaxed break-words">
                  {diag.message}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
