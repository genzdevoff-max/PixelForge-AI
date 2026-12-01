import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Component,
  Copy,
  Download,
  Eye,
  Image as ImageIcon,
  Layers,
  LayoutList,
  Palette,
  Type as TypeIcon,
} from 'lucide-react';
import type { CroppedAssetResult, DesignSpec, GenerationJob } from '../../types';
import { useToast } from '../../hooks';
import { formatNumber } from '../../lib/format';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, Spinner } from '../ui';
import { cn } from '../../lib/cn';

type AnalysisTab = 'overview' | 'tokens' | 'typography' | 'sections' | 'components' | 'assets';

export interface DesignAnalysisPanelProps {
  spec: DesignSpec;
  job: GenerationJob | null;
  screenshotDataUrl: string | null;
  croppedAssets: CroppedAssetResult[];
  croppingAssets: boolean;
}

export function DesignAnalysisPanel({
  spec,
  job,
  screenshotDataUrl,
  croppedAssets,
  croppingAssets,
}: DesignAnalysisPanelProps) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<AnalysisTab>('overview');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    spec.sections.slice(0, 2).forEach((s) => {
      initial[s.id] = true;
    });
    return initial;
  });
  const [overlayMode, setOverlayMode] = useState<'none' | 'sections' | 'boundaries' | 'assets'>('sections');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const croppedMap = useMemo(() => {
    const map = new Map<string, CroppedAssetResult>();
    croppedAssets.forEach((item) => map.set(item.assetId, item));
    return map;
  }, [croppedAssets]);

  const copyText = async (value: string, label: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
      toast({ title: `Copied ${label}`, description: value.slice(0, 80), variant: 'success' });
    } catch {
      toast({
        title: 'Clipboard unavailable',
        description: 'Copy permission was blocked in this browser context.',
        variant: 'warning',
      });
    }
  };

  const downloadSpecJson = () => {
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${spec.id}-design-spec.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadCroppedPng = (name: string, dataUrl: string) => {
    const safeName = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'asset';
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${safeName}.png`;
    link.click();
  };

  const toggleSection = (sectionId: string) => {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const extractableCount = spec.assets.filter((a) => a.extractionStatus === 'extractable').length;
  const placeholderCount = spec.assets.length - extractableCount;

  const tabs: Array<{
    id: AnalysisTab;
    label: string;
    count?: number;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', Icon: Layers },
    { id: 'tokens', label: 'Colors & Tokens', count: spec.colorTokens.length, Icon: Palette },
    { id: 'typography', label: 'Typography', count: spec.typographyTokens.length, Icon: TypeIcon },
    { id: 'sections', label: 'Sections', count: spec.sections.length, Icon: LayoutList },
    { id: 'components', label: 'Components', count: spec.reusableComponents.length, Icon: Component },
    { id: 'assets', label: 'Assets', count: spec.assets.length, Icon: ImageIcon },
  ];

  return (
    <div className="space-y-6">
      {/* Panel Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-fg-subtle">
            Design Analysis · {spec.themeMode} theme ·{' '}
            <span className="font-mono tabular-nums">
              {spec.viewportWidthPx} × {spec.viewportHeightPx}px
            </span>
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-fg">
            {spec.pageTitle}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Copy className="w-3.5 h-3.5" />}
            onClick={() => copyText(JSON.stringify(spec, null, 2), 'DesignSpec JSON', 'spec-json')}
          >
            Copy JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={downloadSpecJson}
          >
            Download Spec
          </Button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Design analysis views"
        className="flex flex-wrap items-center gap-1 rounded-lg bg-bg-subtle border border-border p-1"
      >
        {tabs.map(({ id, label, count, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all',
                active
                  ? 'bg-surface text-fg border border-border shadow-xs'
                  : 'text-fg-muted hover:text-fg border border-transparent'
              )}
            >
              <Icon className={cn('w-3.5 h-3.5', active && 'text-primary')} aria-hidden="true" />
              <span>{label}</span>
              {typeof count === 'number' && (
                <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview & Screenshot Overlay */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Page Summary & Visual Hierarchy</CardTitle>
                <CardDescription>{spec.pageSummary}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-fg-subtle mb-2">
                    Detected Section Order ({spec.sections.length})
                  </p>
                  <ol className="space-y-1.5 text-sm text-fg">
                    {spec.sections.map((section, idx) => (
                      <li
                        key={section.id}
                        className="flex items-center justify-between gap-3 rounded-lg bg-bg-subtle border border-border px-3.5 py-2 text-xs"
                      >
                        <span className="font-medium text-fg">
                          {String(idx + 1).padStart(2, '0')}. {section.name}
                        </span>
                        <span className="text-fg-muted font-mono">
                          {section.role} · {section.layout.display} ({section.layout.columns} col)
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="pt-3 border-t border-border">
                  <p className="text-xs font-medium text-fg-subtle mb-2">Visual Hierarchy Notes</p>
                  <ul className="space-y-2 text-sm text-fg-secondary">
                    {spec.visualHierarchyNotes.map((note, idx) => (
                      <li key={idx} className="leading-relaxed text-xs text-fg-secondary">
                        {idx + 1}. {note}
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>

            {(spec.measuredMetrics || spec.ocrVerification) && (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>Ground-Truth Pixel & OCR Fidelity</CardTitle>
                    {spec.ocrVerification && (
                      <Badge variant={spec.ocrVerification.verified ? 'success' : 'warning'}>
                        {spec.ocrVerification.verified
                          ? `OCR Verified · ${spec.ocrVerification.totalTextNodesChecked} text nodes`
                          : 'OCR Check Partial'}
                      </Badge>
                    )}
                  </div>
                  <CardDescription>
                    Measured from raw image pixels before Gemini inference and cross-checked with a second-pass OCR audit.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  {spec.measuredMetrics && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-lg bg-bg-subtle border border-border px-3 py-2">
                          <p className="text-[11px] text-fg-subtle">Measured Canvas</p>
                          <p className="mt-0.5 font-mono font-semibold text-fg tabular-nums">
                            {spec.measuredMetrics.widthPx}×{spec.measuredMetrics.heightPx}px
                          </p>
                        </div>
                        <div className="rounded-lg bg-bg-subtle border border-border px-3 py-2">
                          <p className="text-[11px] text-fg-subtle">Section Slices</p>
                          <p className="mt-0.5 font-mono font-semibold text-fg tabular-nums">
                            {spec.measuredMetrics.detectedBoundaries.length} bands
                          </p>
                        </div>
                        <div className="rounded-lg bg-bg-subtle border border-border px-3 py-2">
                          <p className="text-[11px] text-fg-subtle">Coordinate Grid</p>
                          <p className="mt-0.5 font-mono font-semibold text-fg tabular-nums">
                            {spec.measuredMetrics.gridStepPx}px step
                          </p>
                        </div>
                        <div className="rounded-lg bg-bg-subtle border border-border px-3 py-2">
                          <p className="text-[11px] text-fg-subtle">K-Means Swatches</p>
                          <p className="mt-0.5 font-mono font-semibold text-fg tabular-nums">
                            {spec.measuredMetrics.dominantColors.length} sampled
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {spec.measuredMetrics.dominantColors.map((swatch, idx) => (
                          <button
                            key={`${swatch.hex}-${idx}`}
                            type="button"
                            onClick={() => copyText(swatch.hex, `measured ${swatch.role}`, `m-${idx}`)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg-subtle hover:bg-surface-hover px-2 py-1 font-mono text-[11px] text-fg-secondary cursor-pointer transition-colors"
                          >
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-sm border border-border"
                              style={{ backgroundColor: swatch.hex }}
                            />
                            <span>{swatch.hex}</span>
                            <span className="text-fg-subtle">
                              {swatch.role} · {swatch.percentage}%
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {spec.ocrVerification && (
                    <div className="pt-3 border-t border-border space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-fg-secondary">
                        <span>
                          OCR Second Pass: <strong className="text-fg">{spec.ocrVerification.totalTextNodesChecked}</strong> checked ·{' '}
                          <strong className="text-fg">{spec.ocrVerification.correctionsApplied}</strong> corrected ·{' '}
                          <strong className="text-fg">{spec.ocrVerification.missedTextFound}</strong> recovered
                        </span>
                      </div>
                      {spec.ocrVerification.correctedSamples.length > 0 && (
                        <div className="space-y-1.5">
                          {spec.ocrVerification.correctedSamples.slice(0, 4).map((sample, idx) => (
                            <div
                              key={`${sample.elementId}-${idx}`}
                              className="rounded-md bg-bg-subtle border border-border px-2.5 py-1.5 font-mono text-[11px]"
                            >
                              <span className="text-fg-subtle">{sample.sectionName}: </span>
                              <span className="line-through text-danger-text">{sample.before}</span>
                              <span className="mx-1.5 text-fg-subtle">→</span>
                              <span className="text-success-text">{sample.after}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {job?.tokenUsage && (
              <Card>
                <CardHeader>
                  <CardTitle>Gemini Token Usage & Cost Estimate</CardTitle>
                  <CardDescription>
                    Recorded directly from the server-side Gemini API response metadata.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <dt className="text-fg-subtle">Model</dt>
                      <dd className="mt-1 font-mono font-medium text-fg truncate">
                        {job.tokenUsage.model}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-fg-subtle">Prompt Tokens</dt>
                      <dd className="mt-1 font-mono font-medium text-fg tabular-nums">
                        {formatNumber(job.tokenUsage.promptTokens)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-fg-subtle">Output + Thinking</dt>
                      <dd className="mt-1 font-mono font-medium text-fg tabular-nums">
                        {formatNumber(
                          job.tokenUsage.outputTokens + job.tokenUsage.thoughtTokens
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-fg-subtle">Estimated Cost</dt>
                      <dd className="mt-1 font-mono font-semibold text-success-text tabular-nums">
                        ${job.tokenUsage.estimatedCostUsd.toFixed(5)}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Annotated Screenshot Overlay Inspector */}
          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-primary" aria-hidden="true" />
                    <span>Bounding Box Overlay</span>
                  </CardTitle>
                  <div className="inline-flex items-center gap-0.5 rounded-md bg-bg-subtle border border-border p-0.5 text-[11px]">
                    {(
                      spec.measuredMetrics
                        ? (['none', 'sections', 'boundaries', 'assets'] as const)
                        : (['none', 'sections', 'assets'] as const)
                    ).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setOverlayMode(mode)}
                        className={cn(
                          'px-2 py-1 rounded capitalize cursor-pointer transition-all font-medium',
                          overlayMode === mode
                            ? 'bg-surface text-fg shadow-xs border border-border'
                            : 'text-fg-muted hover:text-fg border border-transparent'
                        )}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
                <CardDescription>
                  Verify pixel-grid coordinates and detected horizontal section slices against the uploaded screenshot.
                </CardDescription>
              </CardHeader>

              <CardContent>
                {screenshotDataUrl ? (
                  <div className="relative rounded-lg overflow-hidden border border-border bg-bg-canvas">
                    <img
                      src={screenshotDataUrl}
                      alt={`Uploaded screenshot for ${spec.pageTitle}`}
                      referrerPolicy="no-referrer"
                      className="block w-full h-auto"
                    />
                    {overlayMode === 'sections' &&
                      spec.sections.map((section) => (
                        <div
                          key={section.id}
                          style={{
                            left: `${section.percentBox ? section.percentBox.x : section.boundingBox.x / 10}%`,
                            top: `${section.percentBox ? section.percentBox.y : section.boundingBox.y / 10}%`,
                            width: `${section.percentBox ? section.percentBox.width : section.boundingBox.width / 10}%`,
                            height: `${section.percentBox ? section.percentBox.height : section.boundingBox.height / 10}%`,
                          }}
                          className="pointer-events-none absolute border border-primary bg-primary/10"
                        >
                          <span className="inline-block bg-tooltip-bg px-1.5 py-0.5 text-[10px] font-mono text-tooltip-text">
                            {section.order}. {section.role}
                            {section.pixelBox
                              ? ` (${section.pixelBox.width}×${section.pixelBox.height}px)`
                              : ''}
                          </span>
                        </div>
                      ))}
                    {overlayMode === 'boundaries' &&
                      spec.measuredMetrics?.detectedBoundaries.map((band) => (
                        <div
                          key={band.index}
                          style={{
                            left: '0%',
                            top: `${band.yStartPct}%`,
                            width: '100%',
                            height: `${Math.max(1, band.yEndPct - band.yStartPct)}%`,
                          }}
                          className="pointer-events-none absolute border-b-2 border-dashed border-accent bg-accent/5"
                        >
                          <span className="inline-block bg-tooltip-bg px-1.5 py-0.5 text-[10px] font-mono text-tooltip-text">
                            Slice {band.index + 1} · y:{band.yStartPx}..{band.yEndPx}px
                          </span>
                        </div>
                      ))}
                    {overlayMode === 'assets' &&
                      spec.assets.map((asset) => {
                        const isExtractable = asset.extractionStatus === 'extractable';
                        return (
                          <div
                            key={asset.id}
                            style={{
                              left: `${asset.boundingBox.x / 10}%`,
                              top: `${asset.boundingBox.y / 10}%`,
                              width: `${asset.boundingBox.width / 10}%`,
                              height: `${asset.boundingBox.height / 10}%`,
                            }}
                            className={cn(
                              'pointer-events-none absolute border',
                              isExtractable
                                ? 'border-success bg-success/12'
                                : 'border-warning bg-warning/12'
                            )}
                          >
                            <span className="inline-block bg-tooltip-bg px-1.5 py-0.5 text-[10px] font-mono text-tooltip-text">
                              {asset.name}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <p className="text-xs text-fg-muted">
                    Original screenshot buffer is unavailable in this browser session.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: Colors & Design Tokens */}
      {activeTab === 'tokens' && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Color Palette ({spec.colorTokens.length})</CardTitle>
              <CardDescription>
                Exact colors extracted from the screenshot without redesign substitution.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {spec.colorTokens.map((token, idx) => {
                  const key = `color-${idx}`;
                  return (
                    <button
                      key={`${token.name}-${idx}`}
                      type="button"
                      onClick={() => copyText(token.hex, token.name, key)}
                      className="text-left rounded-xl border border-border bg-bg-subtle hover:border-border-strong hover:bg-surface-hover p-3 transition-colors cursor-pointer"
                    >
                      <div
                        className="h-12 w-full rounded-lg border border-border"
                        style={{ backgroundColor: token.hex }}
                      />
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-fg truncate">
                          {token.name}
                        </span>
                        {copiedKey === key ? (
                          <Check className="w-3.5 h-3.5 text-success-text shrink-0" />
                        ) : (
                          <Copy className="w-3 h-3 text-fg-subtle shrink-0" />
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-fg-muted tabular-nums">
                        {token.hex} · {token.usage}
                      </p>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Spacing & Border Radius Scales</CardTitle>
                <CardDescription>Observed pixel rhythm and corner geometry.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div>
                  <p className="text-xs text-fg-subtle mb-2">Spacing Scale (px)</p>
                  <div className="flex flex-wrap gap-2">
                    {spec.spacingScalePx.map((px, i) => (
                      <span
                        key={`${px}-${i}`}
                        className="font-mono text-xs text-fg tabular-nums rounded-md bg-bg-subtle border border-border px-2.5 py-1"
                      >
                        {px}px
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs text-fg-subtle mb-2">Border Radius Scale (px)</p>
                  <div className="flex flex-wrap gap-2">
                    {spec.borderRadiusScalePx.map((px, i) => (
                      <span
                        key={`${px}-${i}`}
                        className="font-mono text-xs text-fg tabular-nums rounded-md bg-bg-subtle border border-border px-2.5 py-1"
                      >
                        {px}px
                      </span>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Gradients, Borders & Shadows</CardTitle>
                <CardDescription>Surface depth and stroke styling captured verbatim.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {spec.gradients.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-medium text-fg-subtle">Gradients</p>
                    {spec.gradients.map((g, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-bg-subtle border border-border p-2.5 space-y-1"
                      >
                        <div className="flex justify-between gap-2">
                          <span className="font-medium text-fg">{g.name}</span>
                          <span className="text-fg-subtle">{g.usage}</span>
                        </div>
                        <p className="font-mono text-[11px] text-fg-muted break-all">
                          {g.cssValue}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {spec.borders.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-medium text-fg-subtle">Borders</p>
                    {spec.borders.map((b, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-bg-subtle border border-border p-2.5 flex flex-wrap justify-between gap-2"
                      >
                        <span className="font-medium text-fg">{b.name}</span>
                        <span className="font-mono text-[11px] text-fg-muted">{b.cssValue}</span>
                      </div>
                    ))}
                  </div>
                )}

                {spec.shadows.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-medium text-fg-subtle">Shadows</p>
                    {spec.shadows.map((s, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-bg-subtle border border-border p-2.5 space-y-1"
                      >
                        <div className="flex justify-between gap-2">
                          <span className="font-medium text-fg">{s.name}</span>
                          <span className="text-fg-subtle">{s.usage}</span>
                        </div>
                        <p className="font-mono text-[11px] text-fg-muted break-all">
                          {s.cssValue}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {spec.gradients.length === 0 &&
                  spec.borders.length === 0 &&
                  spec.shadows.length === 0 && (
                    <p className="text-fg-subtle">
                      No explicit gradients, borders, or drop shadows were detected.
                    </p>
                  )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 3: Typography */}
      {activeTab === 'typography' && (
        <div className="space-y-6">
          {spec.googleFonts && spec.googleFonts.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Matched Google Fonts & Fallback Stacks ({spec.googleFonts.length})</CardTitle>
                <CardDescription>
                  Automatically loaded in generated project files and inside the live sandboxed preview.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {spec.googleFonts.map((gf) => (
                  <div
                    key={gf.family}
                    className="rounded-lg bg-bg-subtle border border-border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-fg">{gf.family}</span>
                      <span className="ml-2 font-mono text-[11px] text-fg-subtle">
                        wght@{gf.weights.join(';')}
                      </span>
                      <p className="mt-0.5 font-mono text-[11px] text-fg-muted truncate">
                        font-family: {gf.fallbackStack};
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Copy className="w-3 h-3" />}
                      onClick={() => copyText(gf.cssImportUrl, `${gf.family} CSS URL`, `gf-${gf.family}`)}
                    >
                      Copy Font URL
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Typography Scale ({spec.typographyTokens.length})</CardTitle>
              <CardDescription>
                Detected font families paired with closest Google Font matches and fallback stacks.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead>
                    <tr className="border-b border-border text-xs text-fg-muted">
                      <th className="py-2.5 pr-4 font-semibold">Role</th>
                      <th className="py-2.5 px-3 font-semibold">Detected / Google Font & Fallback</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Size</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Weight</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Line Height</th>
                      <th className="py-2.5 px-3 font-semibold">Align</th>
                      <th className="py-2.5 pl-3 font-semibold">Tracking</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-xs">
                    {spec.typographyTokens.map((t, idx) => (
                      <tr key={`${t.role}-${idx}`} className="hover:bg-bg-subtle/70">
                        <td className="py-3 pr-4 font-semibold text-fg capitalize">{t.role}</td>
                        <td className="py-3 px-3">
                          <div className="text-fg font-medium">{t.fontFamily}</div>
                          <div className="text-[11px] text-fg-subtle mt-0.5">
                            Google Font: {t.googleFontMatch} ·{' '}
                            {t.isInferredFont ? 'Inferred closest match' : 'Exact match'}
                          </div>
                          {t.fallbackStack && (
                            <div className="font-mono text-[10px] text-fg-muted mt-0.5 truncate max-w-xs">
                              {t.fallbackStack}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-fg tabular-nums">
                          {t.fontSizePx}px
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-fg tabular-nums">
                          {t.fontWeight}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-fg tabular-nums">
                          {t.lineHeight}
                        </td>
                        <td className="py-3 px-3 text-fg-secondary capitalize">{t.textAlign}</td>
                        <td className="py-3 pl-3 font-mono text-fg-muted">
                          {t.letterSpacing || 'normal'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: Sections & Per-Element Breakdown */}
      {activeTab === 'sections' && (
        <div className="space-y-4">
          {spec.sections.map((section) => {
            const expanded = Boolean(expandedSections[section.id]);
            return (
              <Card key={section.id} padding="none" className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="w-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-bg-subtle transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {expanded ? (
                      <ChevronDown className="w-4 h-4 text-fg-subtle shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-fg-subtle shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-fg">
                          {String(section.order).padStart(2, '0')}. {section.name}
                        </span>
                        <span className="text-xs text-fg-muted">
                          · {section.role} · {section.elements.length} elements
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-fg-subtle truncate">
                        {section.layout.containerType} · {section.layout.display} (
                        {section.layout.columns} col, gap {section.layout.gapPx}px) ·{' '}
                        {section.layout.paddingDescription}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-fg-subtle tabular-nums shrink-0 text-right">
                    {section.pixelBox
                      ? `${section.pixelBox.x},${section.pixelBox.y} · ${section.pixelBox.width}×${section.pixelBox.height}px`
                      : `x:${Math.round(section.boundingBox.x)} y:${Math.round(section.boundingBox.y)} w:${Math.round(section.boundingBox.width)} h:${Math.round(section.boundingBox.height)}`}
                    {section.percentBox
                      ? ` (${section.percentBox.y.toFixed(1)}% · ${section.percentBox.height.toFixed(1)}%h)`
                      : ''}
                  </span>
                </button>

                {expanded && (
                  <div className="border-t border-border px-5 py-4 space-y-4 bg-bg-subtle/60">
                    {section.visualNotes && (
                      <p className="text-xs text-fg-secondary leading-relaxed">{section.visualNotes}</p>
                    )}

                    {section.elements.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[720px]">
                          <thead>
                            <tr className="border-b border-border text-[11px] text-fg-muted">
                              <th className="py-2 pr-3 font-semibold">Kind</th>
                              <th className="py-2 px-3 font-semibold">Exact Visible Text</th>
                              <th className="py-2 px-3 font-semibold">Position (px / %)</th>
                              <th className="py-2 pl-3 font-semibold">Key Styles & Notes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border text-xs">
                            {section.elements.map((el) => (
                              <tr key={el.id} className="hover:bg-surface/60">
                                <td className="py-2.5 pr-3 font-mono text-[11px] font-medium text-primary-text align-top">
                                  {el.kind}
                                </td>
                                <td className="py-2.5 px-3 text-fg align-top max-w-xs">
                                  {el.visibleText !== null && el.visibleText !== '' ? (
                                    <span className="break-words">&ldquo;{el.visibleText}&rdquo;</span>
                                  ) : (
                                    <span className="text-fg-subtle italic">No text</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-fg-muted tabular-nums align-top whitespace-nowrap">
                                  {el.pixelBox ? (
                                    <div>
                                      <div className="text-fg">
                                        {el.pixelBox.x},{el.pixelBox.y} · {el.pixelBox.width}×
                                        {el.pixelBox.height}px
                                      </div>
                                      {el.percentBox && (
                                        <div className="text-[10px] text-fg-subtle">
                                          {el.percentBox.x.toFixed(1)}%,{el.percentBox.y.toFixed(1)}% ·{' '}
                                          {el.percentBox.width.toFixed(1)}%×
                                          {el.percentBox.height.toFixed(1)}%
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <span>
                                      {Math.round(el.position.x)},{Math.round(el.position.y)} ·{' '}
                                      {Math.round(el.position.width)}×{Math.round(el.position.height)}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 pl-3 text-[11px] text-fg-muted align-top space-y-1">
                                  <div className="font-mono text-fg-secondary">
                                    {[
                                      el.styles.textColor && `text ${el.styles.textColor}`,
                                      el.styles.backgroundColor && `bg ${el.styles.backgroundColor}`,
                                      el.styles.fontSizePx && `${el.styles.fontSizePx}px`,
                                      el.styles.fontWeight && `w${el.styles.fontWeight}`,
                                      el.styles.lineHeight && `lh ${el.styles.lineHeight}`,
                                      el.styles.letterSpacing && `ls ${el.styles.letterSpacing}`,
                                      el.styles.textAlign && el.styles.textAlign,
                                      el.styles.borderRadiusPx !== null &&
                                        `r${el.styles.borderRadiusPx}px`,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ') || '—'}
                                  </div>
                                  {el.notes && <p className="text-fg-subtle">{el.notes}</p>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-fg-subtle">No child elements listed for this section.</p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* TAB 5: Reusable Components */}
      {activeTab === 'components' && (
        spec.reusableComponents.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {spec.reusableComponents.map((comp) => (
              <Card key={comp.id}>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{comp.name}</CardTitle>
                    <span className="font-mono text-xs text-fg-subtle tabular-nums">
                      {comp.category} · ×{comp.occurrences}
                    </span>
                  </div>
                  <CardDescription className="mt-1">{comp.description}</CardDescription>
                </CardHeader>
                {comp.variants.length > 0 && (
                  <CardContent className="pt-3 border-t border-border">
                    <p className="text-xs text-fg-muted">
                      Variants: <span className="font-medium text-fg">{comp.variants.join(', ')}</span>
                    </p>
                  </CardContent>
                )}
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Component className="w-5 h-5" />}
            title="No repeated component patterns recorded"
            description="The screenshot contained unique one-off layout blocks without recurring component variants."
          />
        )
      )}

      {/* TAB 6: Extracted & Placeholder Assets (Canvas Cropping) */}
      {activeTab === 'assets' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-fg-muted">
            <span>
              {spec.assets.length} total assets · {extractableCount} extractable ·{' '}
              {placeholderCount} marked as placeholder
            </span>
            {croppingAssets && (
              <span className="inline-flex items-center gap-2 text-primary-text font-medium">
                <Spinner size="sm" />
                Cropping extractable assets on canvas...
              </span>
            )}
          </div>

          {spec.assets.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {spec.assets.map((asset) => {
                const cropped = croppedMap.get(asset.id);
                const isExtractable = asset.extractionStatus === 'extractable';

                return (
                  <Card key={asset.id} className="flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="h-36 rounded-lg border border-border bg-bg-canvas flex items-center justify-center overflow-hidden p-2">
                        {cropped?.status === 'cropped' && cropped.dataUrl ? (
                          <img
                            src={cropped.dataUrl}
                            alt={asset.altText}
                            referrerPolicy="no-referrer"
                            className="max-h-full max-w-full object-contain rounded"
                          />
                        ) : (
                          <div className="text-center px-3 space-y-1">
                            <ImageIcon className="w-5 h-5 text-fg-subtle mx-auto" aria-hidden="true" />
                            <p className="text-[11px] text-fg-muted">
                              {isExtractable
                                ? cropped?.error || 'Awaiting screenshot crop'
                                : 'Marked as placeholder'}
                            </p>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-fg truncate">
                            {asset.name}
                          </h3>
                          <Badge variant={isExtractable ? 'success' : 'warning'}>
                            {isExtractable ? 'Extractable' : 'Needs Placeholder'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-fg-muted leading-relaxed">
                          {asset.reason}
                        </p>
                        <p className="mt-2 font-mono text-[11px] text-fg-subtle tabular-nums">
                          {asset.assetType} · box ({Math.round(asset.boundingBox.x)},{' '}
                          {Math.round(asset.boundingBox.y)}, {Math.round(asset.boundingBox.width)}×
                          {Math.round(asset.boundingBox.height)})
                          {cropped?.pixelBox
                            ? ` · ${cropped.pixelBox.width}×${cropped.pixelBox.height}px`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {cropped?.status === 'cropped' && cropped.dataUrl && (
                      <div className="pt-3 border-t border-border">
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          leftIcon={<Download className="w-3.5 h-3.5" />}
                          onClick={() => downloadCroppedPng(asset.name, cropped.dataUrl!)}
                        >
                          Download Cropped PNG
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={<ImageIcon className="w-5 h-5" />}
              title="No standalone visual assets detected"
              description="Gemini did not detect any separate logos, photos, avatars, or illustrations in this screenshot."
            />
          )}
        </div>
      )}
    </div>
  );
}
