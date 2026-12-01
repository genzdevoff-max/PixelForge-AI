import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ImagePlus, Sparkles, Upload, X } from 'lucide-react';
import {
  buildProjectDetailPath,
  DEFAULT_FRAMEWORK_ID,
  FrameworkSupportStatus,
  getFrameworkById,
  ROUTES,
  SUPPORTED_FRAMEWORKS,
} from '../config';
import { useAuth, useToast, useViewport } from '../hooks';
import { readImageFileDimensions } from '../lib/cropAssets';
import { measureImageFileClient } from '../lib/imageMeasurement';
import {
  AnalysisApiError,
  type AnalysisServerCapabilities,
  analysisService,
  syncProjectToFirestore,
  uploadAssetToStorage,
} from '../services';
import { GenerationStatus, type GenerationJob, type MeasuredImageMetrics } from '../types';
import { ApiKeySetupNotice, JobProgressTracker } from '../components/analysis';
import { ViewportSwitcher } from '../components/shared';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Select,
  Spinner,
  Toggle,
} from '../components/ui';

const ALLOWED_EXTENSIONS_TEXT = 'PNG, JPG/JPEG, WebP';

export function NewProjectPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { firebaseUser, account, activePlan, refreshAccount } = useAuth();
  const { viewportId, setViewportId, activeViewport } = useViewport();

  const [capabilities, setCapabilities] = useState<AnalysisServerCapabilities | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);

  const [projectName, setProjectName] = useState('');
  const [frameworkId, setFrameworkId] = useState(DEFAULT_FRAMEWORK_ID);
  const [extractDesignTokens, setExtractDesignTokens] = useState(true);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageDims, setImageDims] = useState<{ width: number; height: number } | null>(null);
  const [clientMetrics, setClientMetrics] = useState<MeasuredImageMetrics | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<GenerationJob | null>(null);
  const [analysisError, setAnalysisError] = useState<{ code: string; message: string } | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const selectedFramework = getFrameworkById(frameworkId) ?? SUPPORTED_FRAMEWORKS[0];

  const loadCapabilities = useCallback(async () => {
    setLoadingConfig(true);
    setConfigError(null);
    try {
      const caps = await analysisService.getServerCapabilities();
      setCapabilities(caps);
    } catch (err) {
      setConfigError(
        err instanceof Error ? err.message : 'Unable to reach analysis server.'
      );
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    void loadCapabilities();
  }, [loadCapabilities]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, [previewUrl]);

  const validateAndSelectFile = async (candidate: File) => {
    setFileError(null);
    setAnalysisError(null);

    const allowedMimes = capabilities?.allowedMimeTypes ?? [
      'image/png',
      'image/jpeg',
      'image/webp',
    ];
    const maxMb = capabilities?.maxFileSizeMb ?? 10;

    if (!allowedMimes.includes(candidate.type)) {
      setFileError(
        `Unsupported file type (${candidate.type || 'unknown'}). Allowed formats: ${ALLOWED_EXTENSIONS_TEXT}.`
      );
      return;
    }

    if (candidate.size > maxMb * 1024 * 1024) {
      setFileError(`File exceeds the ${maxMb} MB server upload limit.`);
      return;
    }

    try {
      const dims = await readImageFileDimensions(candidate);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const nextPreview = URL.createObjectURL(candidate);
      setFile(candidate);
      setPreviewUrl(nextPreview);
      setImageDims(dims);
      setClientMetrics(null);

      void measureImageFileClient(candidate)
        .then((metrics) => setClientMetrics(metrics))
        .catch(() => {
          // Non-fatal: server sharp analyzer will measure exact pixels
        });

      if (!projectName.trim()) {
        const inferredName = candidate.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[-_]+/g, ' ')
          .trim();
        if (inferredName) setProjectName(inferredName);
      }
    } catch {
      setFileError('Could not read image dimensions. Ensure the file is a valid image.');
    }
  };

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (picked) void validateAndSelectFile(picked);
  };

  const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) void validateAndSelectFile(dropped);
  };

  const clearSelectedFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setImageDims(null);
    setClientMetrics(null);
    setFileError(null);
  };

  const pollJobStatus = useCallback(
    (jobId: string, projectId: string) => {
      const tick = async () => {
        try {
          const bundle = await analysisService.getJob(jobId);
          setActiveJob(bundle.job);

          if (bundle.job.status === GenerationStatus.COMPLETED) {
            setSubmitting(false);
            void refreshAccount();
            toast({
              title: 'Design analysis complete',
              description: `Extracted ${bundle.designSpec?.sections.length ?? 0} sections and ${
                bundle.designSpec?.colorTokens.length ?? 0
              } color tokens.`,
              variant: 'success',
            });
            navigate(buildProjectDetailPath(projectId));
            return;
          }

          if (bundle.job.status === GenerationStatus.FAILED) {
            setSubmitting(false);
            setAnalysisError({
              code: bundle.job.errorCode ?? 'ANALYSIS_FAILED',
              message: bundle.job.errorMessage ?? 'Gemini analysis failed.',
            });
            toast({
              title: 'Design analysis failed',
              description: bundle.job.errorMessage ?? 'See error details below.',
              variant: 'error',
            });
            return;
          }

          pollTimerRef.current = window.setTimeout(tick, 750);
        } catch (err) {
          setSubmitting(false);
          const msg = err instanceof Error ? err.message : 'Failed to poll analysis job status.';
          setAnalysisError({ code: 'POLL_ERROR', message: msg });
        }
      };

      pollTimerRef.current = window.setTimeout(tick, 500);
    },
    [navigate, refreshAccount, toast]
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAnalysisError(null);

    if (!file) {
      setFileError('Upload a UI design screenshot (PNG, JPG/JPEG, or WebP) to analyze.');
      return;
    }

    const effectiveName = projectName.trim() || file.name.replace(/\.[^/.]+$/, '');

    setSubmitting(true);
    setActiveJob(null);

    try {
      const started = await analysisService.startAnalysis({
        file,
        projectName: effectiveName,
        frameworkId,
        viewportId,
        imageWidth: imageDims?.width,
        imageHeight: imageDims?.height,
      });

      setActiveJob(started.job);

      if (firebaseUser) {
        void (async () => {
          await syncProjectToFirestore({
            uid: firebaseUser.uid,
            project: started.project,
            asset: null,
          });
          const uploaded = await uploadAssetToStorage({
            uid: firebaseUser.uid,
            projectId: started.project.id,
            assetId: started.sourceAsset.id,
            file,
            fileName: file.name,
            mimeType: file.type,
          });
          if (uploaded) {
            await syncProjectToFirestore({
              uid: firebaseUser.uid,
              project: started.project,
              asset: {
                id: started.sourceAsset.id,
                fileName: file.name,
                mimeType: file.type as 'image/png' | 'image/jpeg' | 'image/webp',
                sizeBytes: file.size,
                widthPx: imageDims?.width ?? 1440,
                heightPx: imageDims?.height ?? 900,
                storagePath: uploaded.storagePath,
                downloadUrl: uploaded.downloadUrl,
              },
            });
          }
        })();
      }

      pollJobStatus(started.job.id, started.project.id);
    } catch (err) {
      setSubmitting(false);
      if (err instanceof AnalysisApiError) {
        if (err.code === 'MISSING_API_KEY') {
          void loadCapabilities();
        }
        setAnalysisError({ code: err.code, message: err.message });
        toast({
          title: 'Analysis request rejected',
          description: err.message,
          variant: 'error',
        });
      } else {
        const message = err instanceof Error ? err.message : 'Unexpected upload error.';
        setAnalysisError({ code: 'REQUEST_FAILED', message });
      }
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={ROUTES.APP_PROJECTS}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg transition-colors mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Projects</span>
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-fg">
              Analyze UI Screenshot
            </h1>
            <p className="mt-1 text-sm text-fg-muted">
              Upload a UI design screenshot to extract a strict, Zod-validated DesignSpec via Gemini.
            </p>
          </div>
          {capabilities?.configured && (
            <p className="font-mono text-xs text-fg-subtle tabular-nums">
              Model: {capabilities.model} · Max {capabilities.maxFileSizeMb} MB
            </p>
          )}
        </div>
      </div>

      {loadingConfig ? (
        <Card className="flex items-center gap-3 py-8 justify-center">
          <Spinner size="sm" />
          <span className="text-sm text-fg-muted">Checking server analysis configuration...</span>
        </Card>
      ) : configError ? (
        <ErrorState
          code="SERVER_UNREACHABLE"
          title="Could not reach PixelForge analysis API"
          description={configError}
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadCapabilities()}>
              Retry Connection
            </Button>
          }
        />
      ) : capabilities && !capabilities.configured ? (
        <ApiKeySetupNotice
          model={capabilities.model}
          onRecheck={() => void loadCapabilities()}
          checking={loadingConfig}
        />
      ) : null}

      {activeJob && <JobProgressTracker job={activeJob} />}

      {analysisError && (
        <ErrorState
          code={analysisError.code}
          title="Gemini Design Analysis Failed"
          description={analysisError.message}
          action={
            <Button variant="secondary" size="sm" onClick={() => setAnalysisError(null)}>
              Dismiss Error
            </Button>
          }
        />
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Analysis Configuration</CardTitle>
              <CardDescription>
                Fidelity rules preserve exact colors, typography, spacing, section order, and visible text.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <Input
                label="Project name"
                placeholder="e.g., SaaS Analytics Dashboard"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                disabled={submitting}
              />

              <Select
                label="Target downstream framework"
                value={frameworkId}
                onChange={(e) => setFrameworkId(e.target.value)}
                disabled={submitting}
                options={SUPPORTED_FRAMEWORKS.map((fw) => {
                  const planLocked =
                    activePlan !== null &&
                    !activePlan.allowedFrameworks.includes(fw.id) &&
                    account?.role !== 'ADMIN';
                  return {
                    value: fw.id,
                    label: `${fw.name} — ${
                      fw.status === FrameworkSupportStatus.PLANNED
                        ? 'Planned'
                        : planLocked
                          ? `Upgrade required (${fw.language})`
                          : fw.language
                    }`,
                    disabled: fw.status === FrameworkSupportStatus.PLANNED || planLocked,
                  };
                })}
                helperText={`Default entry file: ${selectedFramework.defaultEntryFile}${
                  account
                    ? ` · ${account.creditsBalance} credits available (${
                        capabilities?.creditCosts?.DESIGN_ANALYSIS ?? 1
                      } credit per analysis)`
                    : ''
                }`}
              />

              <div className="space-y-2">
                <p className="text-sm font-medium text-fg">Reference viewport preset</p>
                <ViewportSwitcher value={viewportId} onChange={setViewportId} />
                <p className="text-xs text-fg-subtle font-mono tabular-nums">
                  Preset: {activeViewport.name} ({activeViewport.widthPx} × {activeViewport.heightPx}
                  px)
                </p>
              </div>

              <div className="pt-2 border-t border-border">
                <Toggle
                  checked={extractDesignTokens}
                  onChange={setExtractDesignTokens}
                  disabled={submitting}
                  label="Auto-crop extractable assets on canvas"
                  description="Extracts standalone logos and photos directly from the screenshot using Gemini bounding boxes."
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>UI Design Screenshot</CardTitle>
              <CardDescription>
                Accepted: {ALLOWED_EXTENSIONS_TEXT} up to {capabilities?.maxFileSizeMb ?? 10} MB.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {previewUrl && file ? (
                <div className="space-y-3">
                  <div className="relative rounded-xl overflow-hidden border border-border bg-bg-canvas">
                    <img
                      src={previewUrl}
                      alt={`Preview of ${file.name}`}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-72 object-contain mx-auto"
                    />
                    {!submitting && (
                      <button
                        type="button"
                        onClick={clearSelectedFile}
                        aria-label="Remove selected screenshot"
                        className="absolute top-2.5 right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-surface/90 border border-border text-fg-muted hover:text-fg shadow-xs cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
                    <span className="truncate font-medium text-fg">{file.name}</span>
                    <span className="font-mono tabular-nums shrink-0 text-fg-subtle">
                      {imageDims ? `${imageDims.width}×${imageDims.height}px · ` : ''}
                      {Math.max(1, Math.round(file.size / 1024))} KB
                    </span>
                  </div>
                  {clientMetrics && (
                    <div className="rounded-lg border border-border bg-bg-subtle p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-fg">Pre-Analysis Pixel Measurement</span>
                        <span className="font-mono text-fg-subtle tabular-nums">
                          {clientMetrics.detectedBoundaries.length} slice(s) · {clientMetrics.gridStepPx}px grid
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {clientMetrics.dominantColors.map((swatch, idx) => (
                          <span
                            key={`${swatch.hex}-${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-mono text-fg-secondary"
                          >
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-sm border border-border"
                              style={{ backgroundColor: swatch.hex }}
                            />
                            {swatch.hex}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-primary bg-primary-soft'
                      : 'border-border-strong bg-bg-subtle hover:border-primary hover:bg-primary-soft/40'
                  }`}
                >
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileInput}
                    disabled={submitting}
                    className="sr-only"
                  />
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface border border-border shadow-xs text-primary mb-3">
                    {isDragging ? (
                      <ImagePlus className="w-5 h-5" aria-hidden="true" />
                    ) : (
                      <Upload className="w-5 h-5" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-fg">
                    Drop a screenshot here or click to browse
                  </p>
                  <p className="mt-1 text-xs text-fg-muted">
                    PNG, JPG/JPEG, or WebP · Max {capabilities?.maxFileSizeMb ?? 10} MB
                  </p>
                </label>
              )}

              {fileError && (
                <p className="text-xs text-danger-text leading-relaxed">{fileError}</p>
              )}

              <Button
                type="submit"
                variant="accent"
                fullWidth
                isLoading={submitting}
                disabled={submitting || !file || capabilities?.configured === false}
                leftIcon={<Sparkles className="w-4 h-4" />}
              >
                {submitting ? 'Analyzing with Gemini...' : 'Run Design Analysis'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}
