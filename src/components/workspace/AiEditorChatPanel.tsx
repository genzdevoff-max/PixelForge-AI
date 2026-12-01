import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  FileDiff,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { AiEditChatMessage, FileDiffSummary, SelectedElementContext } from '../../types';
import { formatNumber } from '../../lib/format';
import { Button, Card } from '../ui';
import { cn } from '../../lib/cn';

export interface AiEditorChatPanelProps {
  messages: AiEditChatMessage[];
  selectedElement: SelectedElementContext | null;
  onClearSelectedElement: () => void;
  inspectMode: boolean;
  onToggleInspectMode: () => void;
  onSubmitEdit: (instruction: string) => Promise<void>;
  isEditing: boolean;
  disabled?: boolean;
}

const SUGGESTION_PROMPTS = [
  'Change the header background to black',
  'Change the font to Poppins',
  'Increase primary CTA button contrast and padding',
  'Tighten vertical spacing between sections',
];

function DiffSummaryCard({ diffs }: { diffs: FileDiffSummary[] }) {
  const [expandedPath, setExpandedPath] = useState<string | null>(diffs[0]?.path ?? null);

  if (diffs.length === 0) return null;

  return (
    <div className="mt-2.5 rounded-lg border border-border bg-surface overflow-hidden">
      <div className="px-3 py-1.5 border-b border-border bg-bg-subtle flex items-center justify-between text-[11px] text-fg-muted">
        <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
          <FileDiff className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
          <span>
            Patched {diffs.length} file{diffs.length === 1 ? '' : 's'}
          </span>
        </span>
        <span className="font-mono tabular-nums">
          +{diffs.reduce((s, d) => s + d.addedLines, 0)} / -
          {diffs.reduce((s, d) => s + d.removedLines, 0)}
        </span>
      </div>

      <div className="divide-y divide-border">
        {diffs.map((diff) => {
          const isOpen = expandedPath === diff.path;
          return (
            <div key={diff.path}>
              <button
                type="button"
                onClick={() => setExpandedPath(isOpen ? null : diff.path)}
                className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] hover:bg-surface-hover transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-1.5 min-w-0 font-mono text-fg">
                  {isOpen ? (
                    <ChevronDown className="w-3 h-3 text-fg-subtle shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-fg-subtle shrink-0" />
                  )}
                  <span className="truncate">{diff.path}</span>
                </span>
                <span className="font-mono tabular-nums shrink-0 flex items-center gap-2 font-medium">
                  <span className="text-success-text">+{diff.addedLines}</span>
                  <span className="text-danger-text">-{diff.removedLines}</span>
                </span>
              </button>
              {isOpen && diff.previewHunk && (
                <pre className="px-3 py-2 bg-bg-subtle text-[11px] font-mono leading-relaxed overflow-x-auto text-fg-secondary border-t border-border">
                  {diff.previewHunk.split('\n').map((line, i) => (
                    <div
                      key={i}
                      className={cn(
                        line.startsWith('+') && 'text-success-text bg-success-soft/60 px-1 -mx-1 rounded-xs',
                        line.startsWith('-') && 'text-danger-text bg-danger-soft/60 px-1 -mx-1 rounded-xs'
                      )}
                    >
                      {line}
                    </div>
                  ))}
                </pre>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AiEditorChatPanel({
  messages,
  selectedElement,
  onClearSelectedElement,
  inspectMode,
  onToggleInspectMode,
  onSubmitEdit,
  isEditing,
  disabled = false,
}: AiEditorChatPanelProps) {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, isEditing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isEditing || disabled) return;
    setInput('');
    await onSubmitEdit(trimmed);
  };

  return (
    <Card padding="none" className="flex flex-col h-full min-h-[560px] max-h-[760px] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border bg-bg-subtle flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-fg truncate">AI Website Editor</h3>
            <p className="text-[11px] text-fg-subtle truncate">
              Surgical patches only — preserves unrelated components
            </p>
          </div>
        </div>

        <Button
          variant={inspectMode ? 'primary' : 'secondary'}
          size="sm"
          onClick={onToggleInspectMode}
          disabled={disabled || isEditing}
          leftIcon={<Crosshair className="w-3.5 h-3.5" />}
        >
          {inspectMode ? 'Inspecting' : 'Pick Element'}
        </Button>
      </div>

      {/* Chat Transcript */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 bg-surface">
        {messages.length === 0 ? (
          <div className="space-y-4 py-4">
            <p className="text-xs text-fg-muted leading-relaxed">
              Describe a targeted change or enable <span className="text-fg font-semibold">Pick Element</span> to click any element in the preview. Gemini patches only the relevant files and refreshes the sandbox.
            </p>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
                Quick edit examples
              </p>
              <div className="flex flex-col gap-1.5">
                {SUGGESTION_PROMPTS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={disabled || isEditing}
                    onClick={() => setInput(suggestion)}
                    className="text-left rounded-lg border border-border bg-bg-subtle hover:border-border-strong hover:bg-surface-hover px-3 py-2 text-xs text-fg-secondary hover:text-fg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                'rounded-lg p-3 text-xs leading-relaxed',
                msg.role === 'user'
                  ? 'bg-primary-soft border border-primary-soft-border text-fg ml-4'
                  : 'bg-bg-subtle border border-border text-fg-secondary mr-2'
              )}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-fg-subtle mb-1">
                <span className="font-semibold text-fg">
                  {msg.role === 'user' ? 'You' : 'PixelForge Editor'}
                </span>
                <span className="font-mono tabular-nums">
                  {new Date(msg.createdAt).toLocaleTimeString()}
                  {msg.tokenUsage ? ` · ${formatNumber(msg.tokenUsage.totalTokens)} tok` : ''}
                </span>
              </div>

              {msg.selectedElement && (
                <div className="mb-2 rounded border border-primary-soft-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-primary-text truncate">
                  Target: {msg.selectedElement.selector}
                  {msg.selectedElement.sourceFileHint
                    ? ` (${msg.selectedElement.sourceFileHint})`
                    : ''}
                </div>
              )}

              <p className="whitespace-pre-wrap break-words text-fg">{msg.content}</p>

              {msg.error && (
                <p className="mt-2 text-danger-text font-mono text-[11px]">{msg.error}</p>
              )}

              {msg.diffSummary && msg.diffSummary.length > 0 && (
                <DiffSummaryCard diffs={msg.diffSummary} />
              )}
            </div>
          ))
        )}

        {isEditing && (
          <div className="rounded-lg border border-primary-soft-border bg-primary-soft p-3 text-xs text-primary-text font-medium">
            Selecting relevant files, applying surgical Gemini patch, and rebuilding sandbox...
          </div>
        )}
      </div>

      {/* Selected Element Indicator + Prompt Composer */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-3 border-t border-border bg-bg-subtle space-y-2.5"
      >
        {selectedElement && (
          <div className="rounded-lg border border-primary-soft-border bg-primary-soft px-3 py-2 flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5 text-xs">
              <div className="flex items-center gap-1.5 text-primary-text font-mono font-medium text-[11px]">
                <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{selectedElement.selector}</span>
              </div>
              <p className="text-[11px] text-fg-secondary truncate">
                {selectedElement.sourceFileHint
                  ? `File: ${selectedElement.sourceFileHint}`
                  : `<${selectedElement.tagName}>`}
                {selectedElement.textPreview ? ` · "${selectedElement.textPreview}"` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClearSelectedElement}
              aria-label="Clear selected element"
              className="p-1 text-fg-muted hover:text-fg cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            disabled={disabled || isEditing}
            placeholder={
              selectedElement
                ? `Describe how to edit <${selectedElement.tagName}>...`
                : 'e.g. "Change the header background to black" or "Change the font to Poppins"'
            }
            aria-label="AI website edit instruction"
            className="flex-1 resize-none rounded-lg border border-border bg-surface px-3 py-2 text-xs text-fg placeholder:text-fg-placeholder focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={isEditing}
            disabled={disabled || !input.trim()}
            aria-label="Apply AI edit"
            leftIcon={<Send className="w-3.5 h-3.5" />}
          >
            Apply
          </Button>
        </div>
      </form>
    </Card>
  );
}
