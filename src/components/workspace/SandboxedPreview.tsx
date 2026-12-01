import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  Crosshair,
  ExternalLink,
  Info,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { getViewportById, SUPPORTED_VIEWPORTS } from '../../config';
import type {
  BuildDiagnostic,
  SandboxBuildResult,
  SelectedElementContext,
} from '../../types';
import { ViewportSwitcher } from '../shared';
import { Button, Card } from '../ui';
import { cn } from '../../lib/cn';

export interface SandboxedPreviewProps {
  projectName: string;
  buildResult: SandboxBuildResult;
  screenshotDataUrl: string | null;
  viewportId: string;
  onViewportChange: (viewportId: string) => void;
  onRuntimeDiagnostic: (diag: BuildDiagnostic) => void;
  onClearRuntimeDiagnostics: () => void;
  inspectMode?: boolean;
  onToggleInspectMode?: () => void;
  onElementSelected?: (element: SelectedElementContext) => void;
}

type PreviewLayoutMode = 'preview' | 'side-by-side';

export function SandboxedPreview({
  projectName,
  buildResult,
  screenshotDataUrl,
  viewportId,
  onViewportChange,
  onRuntimeDiagnostic,
  onClearRuntimeDiagnostics,
  inspectMode = false,
  onToggleInspectMode,
  onElementSelected,
}: SandboxedPreviewProps) {
  const [layoutMode, setLayoutMode] = useState<PreviewLayoutMode>('preview');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [fitToWidth, setFitToWidth] = useState(true);
  const [containerWidth, setContainerWidth] = useState(1024);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const inspectModeRef = useRef(inspectMode);
  inspectModeRef.current = inspectMode;

  const activeViewport = getViewportById(viewportId) ?? SUPPORTED_VIEWPORTS[0];
  const previewHtml = buildResult.previewHtml;

  // Create a Blob URL for "Open in New Tab" that wraps previewHtml inside a strict sandboxed iframe
  // so untrusted AI-generated JS executes in an opaque null origin and cannot read host localStorage/IndexedDB.
  const blobUrl = useMemo(() => {
    if (!previewHtml) return null;
    const escapedSrcDoc = previewHtml
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const safeTitle = (projectName || 'PixelForge Preview')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const wrapperHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="referrer" content="no-referrer" />
  <title>${safeTitle} — Sandboxed Preview</title>
  <style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#F1F5F9;}iframe{position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;}</style>
</head>
<body>
  <iframe sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${escapedSrcDoc}"></iframe>
</body>
</html>`;
    const blob = new Blob([wrapperHtml], { type: 'text/html;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [previewHtml, projectName]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  // Escape exits fullscreen overlay or cancels inspect mode
  useEffect(() => {
    if (!isFullscreen && !inspectMode) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (inspectMode && onToggleInspectMode) {
          onToggleInspectMode();
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isFullscreen, inspectMode, onToggleInspectMode]);

  // Measure available preview stage width to compute crisp fit-to-width scaling for 1440/1280px viewports
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(entry.contentRect.width);
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [layoutMode, isFullscreen]);

  // Sync Select-Element-to-Edit mode into the isolated sandbox iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        source: 'pixelforge-host',
        type: 'set-inspect-mode',
        enabled: inspectMode,
      },
      '*'
    );
  }, [inspectMode, refreshKey, buildResult.builtAt]);

  // Capture runtime errors, ready events, and element selections emitted by the sandboxed iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data as {
        source?: string;
        type?: string;
        kind?: BuildDiagnostic['kind'];
        message?: string;
        filePath?: string | null;
        line?: number | null;
        column?: number | null;
        diagnostic?: {
          kind?: BuildDiagnostic['kind'];
          message?: string;
          filePath?: string | null;
          line?: number | null;
          column?: number | null;
        };
        element?: SelectedElementContext;
      } | null;

      if (!data || data.source !== 'pixelforge-sandbox') return;

      if (data.type === 'ready') {
        iframeRef.current?.contentWindow?.postMessage(
          {
            source: 'pixelforge-host',
            type: 'set-inspect-mode',
            enabled: inspectModeRef.current,
          },
          '*'
        );
        return;
      }

      if (data.type === 'element-selected' && data.element && onElementSelected) {
        onElementSelected(data.element);
        return;
      }

      if (data.type === 'diagnostic') {
        const msg = data.message ?? data.diagnostic?.message;
        if (typeof msg !== 'string') return;
        const kind: BuildDiagnostic['kind'] =
          data.kind ?? data.diagnostic?.kind ?? 'runtime-error';
        const line = data.line ?? data.diagnostic?.line;
        const col = data.column ?? data.diagnostic?.column;
        onRuntimeDiagnostic({
          id: `rt_${kind}_${msg.slice(0, 64)}`,
          kind,
          severity: 'error',
          filePath: data.filePath ?? data.diagnostic?.filePath ?? null,
          line: typeof line === 'number' ? line : null,
          column: typeof col === 'number' ? col : null,
          message: msg,
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onRuntimeDiagnostic, onElementSelected]);

  const handleRefresh = () => {
    onClearRuntimeDiagnostics();
    setRefreshKey((prev) => prev + 1);
  };

  const targetWidth = activeViewport.widthPx;
  const targetHeight = Math.max(activeViewport.heightPx, isFullscreen ? 820 : 680);
  const availableWidth = Math.max(300, containerWidth - 32);
  const scale =
    fitToWidth && targetWidth > availableWidth
      ? Math.max(0.25, availableWidth / targetWidth)
      : 1;
  const scaledWidth = Math.round(targetWidth * scale);
  const scaledHeight = Math.round(targetHeight * scale);

  const previewShell = (
    <div
      className={cn(
        'flex flex-col rounded-xl border border-border bg-surface shadow-card overflow-hidden',
        isFullscreen && 'fixed inset-3 z-50 shadow-elevated border-border-strong'
      )}
    >
      {/* Top Preview Toolbar */}
      <div className="px-4 py-3 border-b border-border bg-surface flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Preview vs Side-by-Side Switch */}
          <div
            role="group"
            aria-label="Comparison view mode"
            className="inline-flex items-center rounded-lg bg-bg-subtle border border-border p-0.5"
          >
            <button
              type="button"
              onClick={() => setLayoutMode('preview')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer whitespace-nowrap',
                layoutMode === 'preview'
                  ? 'bg-surface text-fg border border-border shadow-xs'
                  : 'text-fg-muted hover:text-fg border border-transparent'
              )}
            >
              <Monitor className={cn('w-3.5 h-3.5', layoutMode === 'preview' && 'text-primary')} aria-hidden="true" />
              <span>Generated</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('side-by-side')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer whitespace-nowrap',
                layoutMode === 'side-by-side'
                  ? 'bg-surface text-fg border border-border shadow-xs'
                  : 'text-fg-muted hover:text-fg border border-transparent'
              )}
            >
              <Columns2 className={cn('w-3.5 h-3.5', layoutMode === 'side-by-side' && 'text-primary')} aria-hidden="true" />
              <span>Side-by-Side</span>
            </button>
          </div>

          <ViewportSwitcher value={viewportId} onChange={onViewportChange} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onToggleInspectMode && (
            <Button
              variant={inspectMode ? 'primary' : 'secondary'}
              size="sm"
              onClick={onToggleInspectMode}
              disabled={!previewHtml}
              leftIcon={<Crosshair className="w-3.5 h-3.5" />}
            >
              {inspectMode ? 'Picking Element...' : 'Select Element'}
            </Button>
          )}

          <button
            type="button"
            onClick={() => setFitToWidth((prev) => !prev)}
            className="rounded-md border border-border bg-bg-subtle px-2.5 py-1.5 text-[11px] font-mono text-fg-secondary hover:text-fg hover:border-border-strong transition-colors cursor-pointer tabular-nums"
            title="Toggle between fit-to-frame scaling and 100% scrollable width"
          >
            {fitToWidth ? `${Math.round(scale * 100)}% fit` : '100% native'} · {targetWidth}px
          </button>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleRefresh}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            disabled={!previewHtml}
          >
            Refresh
          </Button>

          {blobUrl ? (
            <a
              href={blobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover hover:border-border-strong shadow-xs transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-fg-muted" aria-hidden="true" />
              <span>New Tab</span>
            </a>
          ) : null}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsFullscreen((prev) => !prev)}
            leftIcon={
              isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )
            }
          >
            {isFullscreen ? 'Exit' : 'Fullscreen'}
          </Button>
        </div>
      </div>

      {/* Active Select-Element-to-Edit Instruction Banner */}
      {inspectMode && (
        <div className="px-4 py-2.5 border-b border-primary-soft-border bg-primary-soft flex items-center justify-between gap-3 text-xs text-primary-text">
          <div className="flex items-center gap-2">
            <Crosshair className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>
              Select Element to Edit is active — hover and click any element inside the preview to
              attach its selector, HTML, and source file hint to the AI Editor.
            </span>
          </div>
          {onToggleInspectMode && (
            <button
              type="button"
              onClick={onToggleInspectMode}
              className="text-[11px] font-semibold text-primary-text hover:underline shrink-0 cursor-pointer"
            >
              Cancel (Esc)
            </button>
          )}
        </div>
      )}

      {/* Honest preview compatibility notice for Next.js / Vue / Bootstrap */}
      {buildResult.previewNotice && (
        <div className="px-4 py-2.5 border-b border-warning-soft-border bg-warning-soft flex items-start gap-2.5 text-xs text-warning-text">
          <Info className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <span>{buildResult.previewNotice}</span>
        </div>
      )}

      {/* Neutral Light Gray Preview Canvas Area */}
      <div
        className={cn(
          'flex-1 bg-bg-canvas p-4 overflow-auto',
          isFullscreen ? 'min-h-0' : 'min-h-[560px]'
        )}
      >
        <div
          className={cn(
            'grid gap-4 h-full',
            layoutMode === 'side-by-side' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
          )}
        >
          {/* Left Panel in Side-by-Side Mode: Original Screenshot */}
          {layoutMode === 'side-by-side' && (
            <div className="flex flex-col rounded-xl border border-border bg-surface overflow-hidden shadow-xs">
              <div className="px-3.5 py-2 border-b border-border bg-bg-subtle flex items-center justify-between text-xs text-fg-muted">
                <span className="font-semibold text-fg">Original Screenshot</span>
                <span className="font-mono text-[11px] text-fg-subtle">Reference design</span>
              </div>
              <div className="flex-1 p-4 overflow-auto flex items-start justify-center bg-bg-canvas">
                {screenshotDataUrl ? (
                  <img
                    src={screenshotDataUrl}
                    alt={`Original screenshot for ${projectName}`}
                    referrerPolicy="no-referrer"
                    className="max-w-full h-auto rounded-lg border border-border shadow-device"
                  />
                ) : (
                  <p className="text-xs text-fg-subtle py-12">
                    Original screenshot is not available in session memory.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Right / Main Panel: Sandboxed Generated Website */}
          <div className="flex flex-col rounded-xl border border-border bg-surface overflow-hidden shadow-xs min-w-0">
            <div className="px-3.5 py-2 border-b border-border bg-bg-subtle flex items-center justify-between gap-2 text-xs text-fg-muted">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" aria-hidden="true" />
                <span className="font-semibold text-fg truncate">
                  Generated Website (Isolated Sandbox)
                </span>
              </div>
              <span className="font-mono text-[11px] text-fg-subtle tabular-nums shrink-0">
                {activeViewport.name} · {targetWidth}px
              </span>
            </div>

            <div
              ref={stageContainerRef}
              className="flex-1 p-4 overflow-auto flex justify-center items-start bg-bg-canvas"
            >
              {previewHtml ? (
                <div
                  className="relative rounded-lg border border-border bg-white shadow-device overflow-hidden shrink-0"
                  style={{
                    width: `${scaledWidth}px`,
                    height: `${scaledHeight}px`,
                  }}
                >
                  <iframe
                    key={`${refreshKey}-${buildResult.builtAt}`}
                    ref={iframeRef}
                    title={`Sandboxed preview for ${projectName}`}
                    srcDoc={previewHtml}
                    sandbox="allow-scripts"
                    referrerPolicy="no-referrer"
                    className="border-0 bg-white block origin-top-left"
                    style={{
                      width: `${targetWidth}px`,
                      height: `${targetHeight}px`,
                      transform: scale < 1 ? `scale(${scale})` : undefined,
                    }}
                  />
                </div>
              ) : (
                <Card className="my-12 max-w-md text-center space-y-2">
                  <p className="text-sm font-semibold text-fg">
                    Preview unavailable due to build errors
                  </p>
                  <p className="text-xs text-fg-muted">
                    Inspect the diagnostics panel above and run Auto-Repair with Gemini or fix the
                    file directly in the Code Editor tab.
                  </p>
                </Card>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {isFullscreen && (
        <div
          className="fixed inset-0 z-40 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop)' }}
          onClick={() => setIsFullscreen(false)}
          aria-hidden="true"
        />
      )}
      {previewShell}
    </>
  );
}
