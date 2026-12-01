import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Info,
  ScanSearch,
  Sparkles,
  Square,
  Wand2,
} from 'lucide-react';
import type {
  AccuracyBreakdown,
  AccuracyImprovementStep,
  AccuracyReport,
} from '../../types';
import {
  analyzeVisualAccuracy,
  captureSandboxPreviewScreenshot,
} from '../../lib/accuracyAnalyzer';
import {
  analysisService,
  type AccuracyImproveResponse,
} from '../../services';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Select, Spinner, Toggle } from '../ui';
import { cn } from '../../lib/cn';

export interface DesignAccuracyPanelProps {
  projectId: string;
  referenceDataUrl: string | null;
  referenceWidth: number;
  referenceHeight: number;
  previewHtml: string | null;
  maxAccuracyIterations: number;
  geminiConfigured: boolean;
  onFilesImproved: (res: AccuracyImproveResponse) => void;
  isBusy: boolean;
}

const BREAKDOWN_META: Array<{
  key: keyof AccuracyBreakdown;
  label: string;
  hint: string;
}> = [
  { key: 'layout', label: 'Layout Structure', hint: 'SSIM + edge geometry' },
  { key: 'color', label: 'Color Fidelity', hint: '512-bin RGB histogram' },
  { key: 'typography', label: 'Typography & Contrast', hint: 'High-freq text density' },
  { key: 'positioning', label: 'Element Positioning', hint: 'Spatial grid & edges' },
  { key: 'spacing', label: 'Spacing & Whitespace', hint: 'Negative space balance' },
  { key: 'imagePlacement', label: 'Image Placement', hint: 'Chromatic media regions' },
  { key: 'proportions', label: 'Section Proportions', hint: '10-band vertical density' },
];

function scoreColorClass(score: number): string {
  if (score >= 82) return 'text-success-text';
  if (score >= 65) return 'text-primary-text';
  if (score >= 48) return 'text-warning-text';
  return 'text-danger-text';
}

function scoreBarClass(score: number): string {
  if (score >= 82) return 'bg-success';
  if (score >= 65) return 'bg-primary';
  if (score >= 48) return 'bg-warning';
  return 'bg-danger';
}

function severityTextClass(severity: 'high' | 'medium' | 'low'): string {
  if (severity === 'high') return 'text-danger-text';
  if (severity === 'medium') return 'text-warning-text';
  return 'text-fg-muted';
}

export function DesignAccuracyPanel({
  projectId,
  referenceDataUrl,
  referenceWidth,
  referenceHeight,
  previewHtml,
  maxAccuracyIterations,
  geminiConfigured,
  onFilesImproved,
  isBusy,
}: DesignAccuracyPanelProps) {
  const [report, setReport] = useState<AccuracyReport | null>(null);
  const [baselineScore, setBaselineScore] = useState<number | null>(null);
  const [steps, setSteps] = useState<AccuracyImprovementStep[]>([]);
  const [includeGeminiCritique, setIncludeGeminiCritique] = useState<boolean>(geminiConfigured);
  const [selectedIterations, setSelectedIterations] = useState<string>(
    String(Math.min(2, Math.max(1, maxAccuracyIterations)))
  );

  const [analyzing, setAnalyzing] = useState(false);
  const [improving, setImproving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const cancelImproveRef = useRef(false);

  const iterationOptions = useMemo(() => {
    const cap = Math.max(1, Math.min(5, maxAccuracyIterations || 2));
    return Array.from({ length: cap }, (_, i) => {
      const n = i + 1;
      return {
        value: String(n),
        label: n === 1 ? '1 iteration (max)' : `${n} iterations (max)`,
      };
    });
  }, [maxAccuracyIterations]);

  const runSingleEvaluation = async (
    targetPreviewHtml: string,
    withCritique: boolean
  ): Promise<AccuracyReport> => {
    if (!referenceDataUrl) {
      throw new Error('Original reference screenshot is unavailable for comparison.');
    }

    setStatusMessage(`Rendering isolated sandbox at ${referenceWidth}×${referenceHeight}px...`);
    const captured = await captureSandboxPreviewScreenshot({
      previewHtml: targetPreviewHtml,
      targetWidth: referenceWidth,
      targetHeight: referenceHeight,
    });

    setStatusMessage('Computing canvas pixel SSIM, Sobel edges, RGB histogram & diff heatmap...');
    const baseReport = await analyzeVisualAccuracy({
      referenceDataUrl,
      capturedPreviewDataUrl: captured.dataUrl,
    });

    if (withCritique && geminiConfigured) {
      try {
        setStatusMessage('Running optional Gemini multimodal visual critique...');
        const critique = await analysisService.requestAccuracyCritique(projectId, {
          capturedPreviewDataUrl: captured.dataUrl,
          overallScore: baseReport.overallScore,
          breakdown: baseReport.breakdown,
          pixelMetrics: baseReport.pixelMetrics,
          diffRegions: baseReport.diffRegions,
        });

        return {
          ...baseReport,
          geminiCritiqueSummary: critique.summary,
          usedGeminiCritique: true,
          writtenDifferences:
            critique.differences.length > 0
              ? critique.differences
              : baseReport.writtenDifferences,
        };
      } catch {
        return baseReport;
      }
    }

    return baseReport;
  };

  const handleRunAnalysis = async () => {
    if (!previewHtml || !referenceDataUrl || analyzing || improving) return;
    setAnalyzing(true);
    setErrorMessage(null);

    try {
      const nextReport = await runSingleEvaluation(previewHtml, includeGeminiCritique);
      setReport(nextReport);
      if (baselineScore === null) {
        setBaselineScore(nextReport.overallScore);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Accuracy analysis failed.');
    } finally {
      setAnalyzing(false);
      setStatusMessage(null);
    }
  };

  const handleImproveAccuracy = async () => {
    if (!previewHtml || !referenceDataUrl || analyzing || improving) return;
    cancelImproveRef.current = false;
    setImproving(true);
    setErrorMessage(null);

    const maxLoops = Math.max(
      1,
      Math.min(maxAccuracyIterations || 2, Number.parseInt(selectedIterations, 10) || 1)
    );

    try {
      let currentHtml = previewHtml;
      let currentReport = report;

      if (!currentReport) {
        currentReport = await runSingleEvaluation(currentHtml, includeGeminiCritique);
        setReport(currentReport);
        setBaselineScore((prev) => (prev === null ? currentReport!.overallScore : prev));
      }

      for (let iter = 1; iter <= maxLoops; iter++) {
        if (cancelImproveRef.current) break;

        const beforeScore = currentReport.overallScore;
        const beforeBreakdown = { ...currentReport.breakdown };

        setStatusMessage(
          `Iteration ${iter}/${maxLoops}: Sending visual diff metrics & screenshots to Gemini for surgical patches...`
        );

        const improveRes = await analysisService.runAccuracyImprovement(projectId, {
          iteration: iter,
          capturedPreviewDataUrl: currentReport.capturedPreviewDataUrl,
          overallScore: currentReport.overallScore,
          breakdown: currentReport.breakdown,
          diffRegions: currentReport.diffRegions,
          writtenDifferences: currentReport.writtenDifferences,
        });

        onFilesImproved(improveRes);

        if (!improveRes.buildResult.success || !improveRes.buildResult.previewHtml) {
          setErrorMessage(
            `Iteration ${iter} introduced a build diagnostic error (${improveRes.buildResult.diagnostics.length} issue(s)). Stopped refinement loop; inspect Build Diagnostics or Undo.`
          );
          break;
        }

        currentHtml = improveRes.buildResult.previewHtml;

        setStatusMessage(
          `Iteration ${iter}/${maxLoops}: Re-capturing updated preview and recomputing visual fidelity score...`
        );
        const updatedReport = await runSingleEvaluation(currentHtml, includeGeminiCritique);
        setReport(updatedReport);

        const stepRecord: AccuracyImprovementStep = {
          iteration: steps.length + iter,
          beforeScore,
          afterScore: updatedReport.overallScore,
          delta: updatedReport.overallScore - beforeScore,
          changedPaths: improveRes.changedPaths,
          summary: improveRes.summary,
          beforeBreakdown,
          afterBreakdown: updatedReport.breakdown,
          timestamp: new Date().toISOString(),
        };

        setSteps((prev) => [...prev, stepRecord]);
        currentReport = updatedReport;

        if (updatedReport.overallScore >= 95) {
          break;
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Automated design accuracy refinement failed.'
      );
    } finally {
      setImproving(false);
      setStatusMessage(null);
      cancelImproveRef.current = false;
    }
  };

  if (!previewHtml) {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-2">
          <ScanSearch className="w-6 h-6 text-fg-subtle mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-fg">
            Generate a valid live preview first
          </p>
          <p className="text-xs text-fg-muted max-w-md mx-auto">
            The Design Accuracy Analyzer captures the rendered isolated sandbox at the exact width of
            your reference screenshot to compute pixel-level visual fidelity metrics.
          </p>
        </CardContent>
      </Card>
    );
  }

  const latestStep = steps.length > 0 ? steps[steps.length - 1] : null;
  const totalDelta =
    baselineScore !== null && report ? report.overallScore - baselineScore : null;

  return (
    <div className="space-y-5">
      {/* Control Header */}
      <Card>
        <CardHeader>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ScanSearch className="w-4 h-4 text-primary" aria-hidden="true" />
                <CardTitle>Design Accuracy Analyzer</CardTitle>
              </div>
              <CardDescription>
                Captures the rendered sandbox at {referenceWidth}×{referenceHeight}px, computes
                canvas SSIM, edge gradients, RGB color histograms, and spatial diff heatmaps, and
                runs iterative Gemini refinement.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleRunAnalysis()}
                isLoading={analyzing}
                disabled={improving || isBusy || !referenceDataUrl}
                leftIcon={<Eye className="w-3.5 h-3.5" />}
              >
                {report ? 'Re-Run Analysis' : 'Run Accuracy Analysis'}
              </Button>

              {improving ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    cancelImproveRef.current = true;
                  }}
                  leftIcon={<Square className="w-3.5 h-3.5" />}
                >
                  Stop After Pass
                </Button>
              ) : (
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => void handleImproveAccuracy()}
                  disabled={analyzing || isBusy || !referenceDataUrl || !geminiConfigured}
                  leftIcon={<Wand2 className="w-3.5 h-3.5" />}
                >
                  Improve Design Accuracy
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-3 border-t border-border">
            <div className="flex flex-wrap items-center gap-6">
              <Toggle
                checked={includeGeminiCritique}
                onChange={setIncludeGeminiCritique}
                disabled={!geminiConfigured || analyzing || improving}
                label="Include Gemini multimodal critique"
                description="Sends both screenshots for written visual diagnostics"
              />
            </div>

            <div className="w-full md:w-52 shrink-0">
              <Select
                label="Max improvement passes"
                value={selectedIterations}
                onChange={(e) => setSelectedIterations(e.target.value)}
                options={iterationOptions}
                disabled={improving || analyzing}
              />
            </div>
          </div>

          {statusMessage && (
            <div className="mt-4 rounded-lg border border-primary-soft-border bg-primary-soft px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-primary-text font-medium">
              <Spinner size="sm" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="mt-4 rounded-lg border border-danger-soft-border bg-danger-soft px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-danger-text">
              <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Before -> After Progression Strip */}
      {steps.length > 0 && report && baselineScore !== null && (
        <Card className="border-primary-soft-border bg-primary-soft/40">
          <CardContent className="py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                <Sparkles className="w-4 h-4 text-accent" aria-hidden="true" />
                <span>Automated Design Accuracy Refinement History</span>
              </div>

              <div className="flex items-center gap-2 font-mono text-sm tabular-nums">
                <span className="text-fg-muted">Before: {baselineScore}</span>
                <ArrowRight className="w-3.5 h-3.5 text-fg-subtle" aria-hidden="true" />
                <span className={cn('font-semibold', scoreColorClass(report.overallScore))}>
                  After: {report.overallScore}
                </span>
                {totalDelta !== null && (
                  <span
                    className={cn(
                      'text-xs font-semibold px-1.5 py-0.5 rounded',
                      totalDelta > 0
                        ? 'bg-success-soft text-success-text'
                        : totalDelta < 0
                        ? 'bg-danger-soft text-danger-text'
                        : 'bg-bg-subtle text-fg-secondary'
                    )}
                  >
                    {totalDelta > 0 ? `+${totalDelta}` : String(totalDelta)} pts
                  </span>
                )}
              </div>
            </div>

            <div className="divide-y divide-border border-t border-border">
              {steps.map((step) => (
                <div
                  key={`${step.iteration}-${step.timestamp}`}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-fg font-semibold tabular-nums">
                        Pass #{step.iteration}
                      </span>
                      <span className="font-mono text-fg-muted tabular-nums">
                        {step.beforeScore} → {step.afterScore} (
                        {step.delta >= 0 ? `+${step.delta}` : step.delta})
                      </span>
                      <span className="text-border-strong">·</span>
                      <span className="font-mono text-[11px] text-fg-muted">
                        {step.changedPaths.length} file{step.changedPaths.length === 1 ? '' : 's'} patched
                      </span>
                    </div>
                    <p className="text-fg-muted">{step.summary}</p>
                  </div>
                  <span className="text-[11px] font-mono text-fg-subtle shrink-0 tabular-nums">
                    {new Date(step.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Report View */}
      {report && (
        <>
          {/* Honest Estimate Disclaimer (Mandatory) */}
          <div className="rounded-lg border border-warning-soft-border bg-warning-soft px-4 py-3 flex items-start gap-2.5 text-xs text-warning-text">
            <Info className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <span>{report.disclaimer}</span>
          </div>

          {/* Score + 7-Category Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-4 flex flex-col justify-between">
              <CardHeader>
                <CardTitle>Overall Estimated Score</CardTitle>
                <CardDescription>
                  Weighted composite across 7 visual fidelity dimensions ({report.widthPx}×
                  {report.heightPx}px)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      'text-5xl font-semibold tracking-tight font-mono tabular-nums',
                      scoreColorClass(report.overallScore)
                    )}
                  >
                    {report.overallScore}
                  </span>
                  <span className="text-lg text-fg-subtle font-mono">/ 100</span>
                  {latestStep && (
                    <span
                      className={cn(
                        'ml-2 text-xs font-mono font-medium tabular-nums',
                        latestStep.delta >= 0 ? 'text-success-text' : 'text-danger-text'
                      )}
                    >
                      ({latestStep.delta >= 0 ? `+${latestStep.delta}` : latestStep.delta} last pass)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-border text-xs">
                  <div>
                    <p className="text-fg-subtle">Block SSIM</p>
                    <p className="font-mono font-semibold text-fg tabular-nums mt-0.5">
                      {report.pixelMetrics.ssimScore}%
                    </p>
                  </div>
                  <div>
                    <p className="text-fg-subtle">Sobel Edge Match</p>
                    <p className="font-mono font-semibold text-fg tabular-nums mt-0.5">
                      {report.pixelMetrics.edgeCorrelation}%
                    </p>
                  </div>
                  <div>
                    <p className="text-fg-subtle">RGB Histogram</p>
                    <p className="font-mono font-semibold text-fg tabular-nums mt-0.5">
                      {report.pixelMetrics.colorHistogramSimilarity}%
                    </p>
                  </div>
                  <div>
                    <p className="text-fg-subtle">Band Proportions</p>
                    <p className="font-mono font-semibold text-fg tabular-nums mt-0.5">
                      {report.pixelMetrics.sectionProportionScore}%
                    </p>
                  </div>
                </div>

                {report.geminiCritiqueSummary && (
                  <div className="pt-3 border-t border-border space-y-1">
                    <p className="text-[11px] font-semibold text-accent-text flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Gemini Multimodal Critique</span>
                    </p>
                    <p className="text-xs text-fg-secondary leading-relaxed">
                      {report.geminiCritiqueSummary}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>7-Category Fidelity Breakdown</CardTitle>
                <CardDescription>
                  Derived from real canvas pixel measurements at matched viewport width
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                {BREAKDOWN_META.map(({ key, label, hint }) => {
                  const val = report.breakdown[key];
                  return (
                    <div key={key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-baseline gap-2">
                          <span className="font-medium text-fg">{label}</span>
                          <span className="text-[11px] text-fg-subtle">{hint}</span>
                        </div>
                        <span
                          className={cn(
                            'font-mono font-semibold tabular-nums',
                            scoreColorClass(val)
                          )}
                        >
                          {val} / 100
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-bg-canvas border border-border overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            scoreBarClass(val)
                          )}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          {/* 3-Way Visual Comparison: Reference vs Captured Preview vs Perceptual Diff Heatmap */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>Visual Comparison & Perceptual Diff Heatmap</CardTitle>
                  <CardDescription>
                    Side-by-side comparison of the original design, the captured sandbox render, and
                    pixel divergence intensity.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-fg-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-primary" />
                    Mild diff
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-warning" />
                    Medium diff
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-danger" />
                    High divergence
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="rounded-xl border border-border bg-surface overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2 border-b border-border bg-bg-subtle text-xs font-semibold text-fg">
                    1. Reference Screenshot
                  </div>
                  <div className="p-3 bg-bg-canvas flex-1 flex items-start justify-center max-h-[420px] overflow-auto">
                    <img
                      src={report.referenceDataUrl}
                      alt="Reference UI design"
                      referrerPolicy="no-referrer"
                      className="w-full h-auto rounded-md border border-border shadow-xs"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2 border-b border-border bg-bg-subtle text-xs font-semibold text-fg">
                    2. Captured Sandbox Preview
                  </div>
                  <div className="p-3 bg-bg-canvas flex-1 flex items-start justify-center max-h-[420px] overflow-auto">
                    <img
                      src={report.capturedPreviewDataUrl}
                      alt="Captured sandbox preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-auto rounded-md border border-border shadow-xs"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2 border-b border-border bg-bg-subtle text-xs font-semibold text-fg">
                    3. Perceptual Diff Heatmap
                  </div>
                  <div className="p-3 bg-bg-canvas flex-1 flex items-start justify-center max-h-[420px] overflow-auto">
                    <img
                      src={report.heatmapDataUrl}
                      alt="Pixel divergence heatmap"
                      referrerPolicy="no-referrer"
                      className="w-full h-auto rounded-md border border-border shadow-xs"
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Written Differences + Spatial Divergence Zones */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Written Diagnostic Explanations</CardTitle>
                <CardDescription>
                  Specific visual differences detected and actionable adjustments
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-border">
                  {report.writtenDifferences.map((diff, idx) => (
                    <div key={`${diff.category}-${idx}`} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={cn(
                            'font-mono uppercase text-[11px] font-semibold',
                            severityTextClass(diff.severity)
                          )}
                        >
                          {diff.severity}
                        </span>
                        <span className="text-border-strong">·</span>
                        <span className="font-semibold text-fg capitalize">
                          {diff.category}
                        </span>
                        <span className="text-border-strong">·</span>
                        <span className="text-fg-muted">{diff.region}</span>
                      </div>
                      <p className="text-xs text-fg-secondary leading-relaxed">{diff.observation}</p>
                      <p className="text-xs font-medium text-primary-text leading-relaxed">
                        Fix: {diff.suggestedFix}
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Top Divergence Regions</CardTitle>
                <CardDescription>4×5 spatial grid hotspots ranked by RGB delta</CardDescription>
              </CardHeader>
              <CardContent>
                {report.diffRegions.length === 0 ? (
                  <p className="text-xs text-fg-muted">
                    No grid regions exceeded the 14% mean RGB divergence threshold.
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {report.diffRegions.map((reg) => (
                      <div
                        key={reg.id}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-fg font-medium truncate">{reg.label}</p>
                          <p className="text-[11px] font-mono text-fg-subtle tabular-nums">
                            x:{reg.xPercent}% y:{reg.yPercent}% ({reg.widthPercent}×{reg.heightPercent}%)
                          </p>
                        </div>
                        <span
                          className={cn(
                            'font-mono font-semibold tabular-nums shrink-0',
                            severityTextClass(reg.severity)
                          )}
                        >
                          {reg.deltaScore}% Δ
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
