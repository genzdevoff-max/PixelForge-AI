import React, { useState } from 'react';
import { History, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import type { ProjectVersionState, VersionSource } from '../../types';
import { Button, Modal } from '../ui';
import { cn } from '../../lib/cn';

export interface VersionHistoryControlsProps {
  versionState: ProjectVersionState;
  onUndo: () => Promise<void>;
  onRedo: () => Promise<void>;
  onRestore: (versionId: string) => Promise<void>;
  isBusy: boolean;
}

const SOURCE_LABELS: Record<VersionSource, string> = {
  CODE_GENERATION: 'Generation',
  MULTI_PAGE_GENERATION: 'Multi-Page Build',
  MANUAL_EDIT: 'Manual Edit',
  AI_EDIT: 'AI Chat Edit',
  AUTO_REPAIR: 'Auto-Repair',
  ACCURACY_IMPROVEMENT: 'Accuracy Pass',
  RESTORE: 'Restored',
};

export function VersionHistoryControls({
  versionState,
  onUndo,
  onRedo,
  onRestore,
  isBusy,
}: VersionHistoryControlsProps) {
  const [modalOpen, setModalOpen] = useState(false);

  const total = versionState.versions.length;
  const activeVersion =
    versionState.currentIndex >= 0 ? versionState.versions[versionState.currentIndex] : null;

  return (
    <>
      <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg-subtle p-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void onUndo()}
          disabled={!versionState.canUndo || isBusy}
          leftIcon={<Undo2 className="w-3.5 h-3.5" />}
          title="Undo to previous version snapshot"
        >
          Undo
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => void onRedo()}
          disabled={!versionState.canRedo || isBusy}
          leftIcon={<Redo2 className="w-3.5 h-3.5" />}
          title="Redo to next version snapshot"
        >
          Redo
        </Button>

        <div className="h-4 w-px bg-border mx-0.5" aria-hidden="true" />

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setModalOpen(true)}
          disabled={total === 0}
          leftIcon={<History className="w-3.5 h-3.5" />}
        >
          <span className="font-mono tabular-nums">
            {activeVersion ? `v${activeVersion.versionNumber}/${total}` : 'History'}
          </span>
        </Button>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Version History"
        description="Every generation, manual code edit, AI edit, auto-repair, and accuracy refinement creates a restorable snapshot."
        size="lg"
      >
        {total === 0 ? (
          <p className="text-xs text-fg-muted py-6 text-center">
            No version snapshots recorded yet. Generate code to create Version 1.
          </p>
        ) : (
          <div className="divide-y divide-border max-h-[420px] overflow-y-auto -mx-2 px-2">
            {[...versionState.versions].reverse().map((ver) => {
              const isCurrent = ver.id === versionState.currentVersionId;
              return (
                <div
                  key={ver.id}
                  className={cn(
                    'py-3 px-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                    isCurrent && 'bg-primary-soft'
                  )}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-fg tabular-nums">
                        v{ver.versionNumber}
                      </span>
                      <span className="text-fg font-medium truncate">{ver.label}</span>
                      <span className="text-border-strong">·</span>
                      <span className="text-fg-muted">{SOURCE_LABELS[ver.source]}</span>
                      {isCurrent && (
                        <>
                          <span className="text-border-strong">·</span>
                          <span className="text-primary-text font-semibold">Current</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-fg-muted leading-relaxed">{ver.summary}</p>
                    <p className="text-[11px] font-mono text-fg-subtle tabular-nums">
                      {new Date(ver.createdAt).toLocaleTimeString()} · {ver.fileCount} files ·{' '}
                      {ver.changedPaths.length} changed
                    </p>
                  </div>

                  <Button
                    variant={isCurrent ? 'ghost' : 'secondary'}
                    size="sm"
                    disabled={isCurrent || isBusy}
                    onClick={async () => {
                      await onRestore(ver.id);
                      setModalOpen(false);
                    }}
                    leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                  >
                    {isCurrent ? 'Active' : 'Restore'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}
