import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Code2,
  Eye,
  FileCode2,
  Layers,
  MessageSquareCode,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  ScanSearch,
  Sliders,
} from 'lucide-react';
import { getFrameworkById, ROUTES } from '../config';
import { useAuth, useToast, useViewport } from '../hooks';
import { cropDesignAssetsFromScreenshot } from '../lib/cropAssets';
import {
  AnalysisApiError,
  analysisService,
  syncProjectFilesToFirestore,
  type AccuracyImproveResponse,
  type CroppedAssetPayload,
  type ProjectBundleResponse,
} from '../services';
import {
  DEFAULT_GENERATION_OPTIONS,
  GenerationStatus,
  type BuildDiagnostic,
  type CroppedAssetResult,
  type GenerationOptions,
  type SelectedElementContext,
} from '../types';
import { DesignAnalysisPanel, JobProgressTracker } from '../components/analysis';
import {
  AiEditorChatPanel,
  BuildErrorPanel,
  DesignAccuracyPanel,
  GenerationOptionsBar,
  MonacoCodeWorkspace,
  MultiPageManager,
  SandboxedPreview,
  VersionHistoryControls,
} from '../components/workspace';
import { ViewportSwitcher } from '../components/shared';
import { Badge, Button, EmptyState, ErrorState, Spinner } from '../components/ui';
import { cn } from '../lib/cn';

type WorkspaceTab = 'preview' | 'code' | 'accuracy' | 'pages' | 'analysis' | 'job';

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const { firebaseUser, refreshAccount } = useAuth();
  const { viewportId, setViewportId } = useViewport();

  const [bundle, setBundle] = useState<ProjectBundleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('analysis');

  const [maxAccuracyIterations, setMaxAccuracyIterations] = useState<number>(2);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(true);

  const [croppedAssets, setCroppedAssets] = useState<CroppedAssetResult[]>([]);
  const [croppingAssets, setCroppingAssets] = useState(false);

  const [selectedFrameworkId, setSelectedFrameworkId] = useState<string>('react-tailwind-ts');
  const [generationOptions, setGenerationOptions] = useState<GenerationOptions>(
    DEFAULT_GENERATION_OPTIONS
  );
  const [startingCodegen, setStartingCodegen] = useState(false);
  const [startingRepair, setStartingRepair] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [runtimeDiagnostics, setRuntimeDiagnostics] = useState<BuildDiagnostic[]>([]);

  // Phase 4: AI Website Editor + Select Element to Edit + Version History + Multi-Page states
  const [chatPanelOpen, setChatPanelOpen] = useState(true);
  const [inspectMode, setInspectMode] = useState(false);
  const [selectedElement, setSelectedElement] = useState<SelectedElementContext | null>(null);
  const [applyingAiEdit, setApplyingAiEdit] = useState(false);
  const [versionBusy, setVersionBusy] = useState(false);
  const [uploadingPage, setUploadingPage] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const initializedOptionsRef = useRef<string | null>(null);
  const lastNotifiedJobRef = useRef<string | null>(null);
  const projectId = id ?? 'unknown';

  // Fetch server capabilities for maxAccuracyIterations & Gemini status
  useEffect(() => {
    let active = true;
    analysisService
      .getServerCapabilities()
      .then((caps) => {
        if (!active) return;
        setMaxAccuracyIterations(caps.maxAccuracyIterations ?? 2);
        setGeminiConfigured(caps.configured);
      })
      .catch(() => {
        // Keep safe defaults
      });
    return () => {
      active = false;
    };
  }, []);

  const loadProject = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    try {
      const data = await analysisService.getProject(projectId);
      setBundle(data);
      if (data.files.length > 0 && data.buildResult?.previewHtml) {
        setActiveTab('preview');
      }
    } catch (err) {
      if (err instanceof AnalysisApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setLoadError(err instanceof Error ? err.message : 'Failed to load project.');
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    initializedOptionsRef.current = null;
    lastNotifiedJobRef.current = null;
    setRuntimeDiagnostics([]);
    setSelectedElement(null);
    setInspectMode(false);
    void loadProject();
    return () => {
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, [loadProject]);

  // Initialize framework & generation options once per project load
  useEffect(() => {
    if (!bundle) return;
    if (initializedOptionsRef.current === bundle.project.id) return;
    initializedOptionsRef.current = bundle.project.id;

    setSelectedFrameworkId(bundle.project.frameworkId);
    if (bundle.generationOptions) {
      setGenerationOptions(bundle.generationOptions);
    } else if (bundle.designSpec) {
      setGenerationOptions({
        ...DEFAULT_GENERATION_OPTIONS,
        darkMode: bundle.designSpec.themeMode === 'dark',
      });
    }
  }, [bundle]);

  // Poll project while latestJob is active (analysis, codegen, or repair)
  useEffect(() => {
    const job = bundle?.latestJob;
    if (!job) return;
    const isTerminal =
      job.status === GenerationStatus.COMPLETED ||
      job.status === GenerationStatus.FAILED ||
      job.status === GenerationStatus.CANCELLED;

    if (isTerminal) return;

    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const refreshed = await analysisService.getProject(projectId);
        setBundle(refreshed);

        const nextJob = refreshed.latestJob;
        if (
          nextJob &&
          nextJob.id === job.id &&
          lastNotifiedJobRef.current !== nextJob.id &&
          (nextJob.status === GenerationStatus.COMPLETED ||
            nextJob.status === GenerationStatus.FAILED)
        ) {
          lastNotifiedJobRef.current = nextJob.id;
          if (nextJob.kind === 'CODE_GENERATION' || nextJob.kind === 'CODE_REPAIR') {
            if (nextJob.status === GenerationStatus.COMPLETED) {
              setRuntimeDiagnostics([]);
              setActiveTab('preview');
              void refreshAccount();
              if (firebaseUser) {
                void syncProjectFilesToFirestore({
                  uid: firebaseUser.uid,
                  projectId: refreshed.project.id,
                  project: refreshed.project,
                  files: refreshed.files,
                });
              }
              toast({
                title:
                  nextJob.kind === 'CODE_REPAIR'
                    ? 'Auto-repair succeeded'
                    : 'Website code generated & validated',
                description: `${refreshed.files.length} files saved to project filesystem and live preview built.`,
                variant: 'success',
              });
            } else {
              setActiveTab('preview');
              toast({
                title:
                  nextJob.kind === 'CODE_REPAIR'
                    ? 'Auto-repair failed'
                    : 'Code generation failed',
                description:
                  nextJob.errorMessage ?? 'Check the build diagnostics panel for details.',
                variant: 'error',
              });
            }
          }
        }
      } catch {
        // Ignore transient poll error; next user interaction or refresh will recover
      }
    }, 900);

    return () => {
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, [bundle?.latestJob, projectId, toast]);

  // Run client-side canvas asset cropping whenever DesignSpec + screenshot are available
  useEffect(() => {
    const spec = bundle?.designSpec;
    const screenshot = bundle?.screenshotDataUrl;
    if (!spec || !screenshot || spec.assets.length === 0) {
      setCroppedAssets([]);
      return;
    }

    let cancelled = false;
    setCroppingAssets(true);
    cropDesignAssetsFromScreenshot(screenshot, spec.assets)
      .then((results) => {
        if (!cancelled) setCroppedAssets(results);
      })
      .catch(() => {
        if (!cancelled) setCroppedAssets([]);
      })
      .finally(() => {
        if (!cancelled) setCroppingAssets(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bundle?.designSpec, bundle?.screenshotDataUrl]);

  const handleRuntimeDiagnostic = useCallback((diag: BuildDiagnostic) => {
    setRuntimeDiagnostics((prev) => {
      if (prev.some((existing) => existing.id === diag.id)) return prev;
      return [...prev, diag];
    });
  }, []);

  const handleClearRuntimeDiagnostics = useCallback(() => {
    setRuntimeDiagnostics([]);
  }, []);

  const handleElementSelected = useCallback(
    (element: SelectedElementContext) => {
      setSelectedElement(element);
      setInspectMode(false);
      setChatPanelOpen(true);
      toast({
        title: `Selected <${element.tagName}>`,
        description: element.sourceFileHint
          ? `Attached element context (${element.sourceFileHint}) to AI Editor.`
          : 'Attached element selector and styles to AI Editor.',
        variant: 'info',
      });
    },
    [toast]
  );

  const handleGenerateWebsite = async () => {
    if (!bundle?.designSpec) return;
    setStartingCodegen(true);
    setRuntimeDiagnostics([]);
    setInspectMode(false);

    try {
      const specAssetMap = new Map(bundle.designSpec.assets.map((a) => [a.id, a]));
      const croppedPayloads: CroppedAssetPayload[] = croppedAssets
        .filter((item) => item.status === 'cropped' && Boolean(item.dataUrl))
        .map((item) => {
          const specAsset = specAssetMap.get(item.assetId);
          return {
            id: item.assetId,
            name: specAsset?.name ?? item.assetId,
            altText: specAsset?.altText ?? specAsset?.name ?? 'Extracted design asset',
            dataUrl: item.dataUrl as string,
            widthPx: item.pixelBox?.width,
            heightPx: item.pixelBox?.height,
          };
        });

      const { job } = await analysisService.startCodeGeneration(bundle.project.id, {
        frameworkId: selectedFrameworkId,
        options: generationOptions,
        croppedAssets: croppedPayloads,
      });

      setBundle((prev) =>
        prev
          ? {
              ...prev,
              project: {
                ...prev.project,
                frameworkId: selectedFrameworkId,
                latestJobId: job.id,
              },
              latestJob: job,
              generationOptions,
            }
          : prev
      );
      setActiveTab('job');
    } catch (err) {
      toast({
        title: 'Could not start code generation',
        description: err instanceof Error ? err.message : 'Server rejected generation request.',
        variant: 'error',
      });
    } finally {
      setStartingCodegen(false);
    }
  };

  const handleTriggerRepair = async (diagnostics: BuildDiagnostic[]) => {
    if (!bundle) return;
    setStartingRepair(true);
    try {
      const { job } = await analysisService.triggerRepair(bundle.project.id, diagnostics);
      setRuntimeDiagnostics([]);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              project: {
                ...prev.project,
                latestJobId: job.id,
              },
              latestJob: job,
            }
          : prev
      );
      toast({
        title: 'Auto-repair started',
        description: `Sending ${diagnostics.length} diagnostic(s) and affected files to Gemini.`,
        variant: 'info',
      });
    } catch (err) {
      toast({
        title: 'Could not start auto-repair',
        description: err instanceof Error ? err.message : 'Repair request failed.',
        variant: 'error',
      });
    } finally {
      setStartingRepair(false);
    }
  };

  const handleSaveFile = async (filePath: string, content: string) => {
    if (!bundle) return;
    setSavingFile(true);
    try {
      const result = await analysisService.saveProjectFile(bundle.project.id, filePath, content);
      setRuntimeDiagnostics([]);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              files: result.files,
              buildResult: result.buildResult,
              versionState: result.versionState,
              project: {
                ...prev.project,
                fileCount: result.files.length,
              },
            }
          : prev
      );
      toast({
        title: result.buildResult.success
          ? 'File saved & preview rebuilt'
          : 'File saved with build errors',
        description: result.buildResult.success
          ? `${filePath} compiled cleanly into the isolated sandbox.`
          : `${result.buildResult.diagnostics.length} diagnostic(s) detected in build.`,
        variant: result.buildResult.success ? 'success' : 'warning',
      });
    } catch (err) {
      toast({
        title: 'Failed to save file',
        description: err instanceof Error ? err.message : 'Could not update project file.',
        variant: 'error',
      });
    } finally {
      setSavingFile(false);
    }
  };

  const handleSubmitAiEdit = async (instruction: string) => {
    if (!bundle) return;
    setApplyingAiEdit(true);
    try {
      const result = await analysisService.applyAiEdit(bundle.project.id, {
        instruction,
        selectedElement,
      });
      setRuntimeDiagnostics([]);
      setSelectedElement(null);
      setInspectMode(false);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              files: result.files,
              buildResult: result.buildResult,
              versionState: result.versionState,
              chatMessages: result.chatMessages,
              project: {
                ...prev.project,
                fileCount: result.files.length,
              },
            }
          : prev
      );
      void refreshAccount();
      if (firebaseUser) {
        void syncProjectFilesToFirestore({
          uid: firebaseUser.uid,
          projectId: bundle.project.id,
          project: {
            ...bundle.project,
            fileCount: result.files.length,
          },
          files: result.files,
        });
      }
      toast({
        title: result.buildResult.success
          ? `Applied AI edit (v${result.version.versionNumber})`
          : 'AI edit applied with build warnings',
        description: `${result.diffSummary.length} file(s) patched and live preview refreshed.`,
        variant: result.buildResult.success ? 'success' : 'warning',
      });
    } catch (err) {
      toast({
        title: 'AI edit failed',
        description: err instanceof Error ? err.message : 'Could not apply AI edit.',
        variant: 'error',
      });
    } finally {
      setApplyingAiEdit(false);
    }
  };

  const handleUndo = async () => {
    if (!bundle) return;
    setVersionBusy(true);
    try {
      const res = await analysisService.undoVersion(bundle.project.id);
      setRuntimeDiagnostics([]);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              files: res.files,
              entryFile: res.entryFile,
              dependencies: res.dependencies,
              buildResult: res.buildResult,
              versionState: res.versionState,
              project: { ...prev.project, fileCount: res.files.length },
            }
          : prev
      );
      toast({
        title: `Reverted to v${res.activeVersion.versionNumber}`,
        description: res.activeVersion.label,
        variant: 'info',
      });
    } catch (err) {
      toast({
        title: 'Undo failed',
        description: err instanceof Error ? err.message : 'Cannot undo further.',
        variant: 'error',
      });
    } finally {
      setVersionBusy(false);
    }
  };

  const handleRedo = async () => {
    if (!bundle) return;
    setVersionBusy(true);
    try {
      const res = await analysisService.redoVersion(bundle.project.id);
      setRuntimeDiagnostics([]);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              files: res.files,
              entryFile: res.entryFile,
              dependencies: res.dependencies,
              buildResult: res.buildResult,
              versionState: res.versionState,
              project: { ...prev.project, fileCount: res.files.length },
            }
          : prev
      );
      toast({
        title: `Moved forward to v${res.activeVersion.versionNumber}`,
        description: res.activeVersion.label,
        variant: 'info',
      });
    } catch (err) {
      toast({
        title: 'Redo failed',
        description: err instanceof Error ? err.message : 'Cannot redo further.',
        variant: 'error',
      });
    } finally {
      setVersionBusy(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!bundle) return;
    setVersionBusy(true);
    try {
      const res = await analysisService.restoreVersion(bundle.project.id, versionId);
      setRuntimeDiagnostics([]);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              files: res.files,
              entryFile: res.entryFile,
              dependencies: res.dependencies,
              buildResult: res.buildResult,
              versionState: res.versionState,
              project: { ...prev.project, fileCount: res.files.length },
            }
          : prev
      );
      toast({
        title: `Restored snapshot as v${res.activeVersion.versionNumber}`,
        description: res.activeVersion.summary,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Restore failed',
        description: err instanceof Error ? err.message : 'Could not restore version.',
        variant: 'error',
      });
    } finally {
      setVersionBusy(false);
    }
  };

  const handleAddPage = async (params: { file: File; pageName: string; route: string }) => {
    if (!bundle) return;
    setUploadingPage(true);
    try {
      const res = await analysisService.addProjectPage(bundle.project.id, params);
      setBundle((prev) => (prev ? { ...prev, pages: res.pages } : prev));
      toast({
        title: `Analyzed "${res.page.name}" page`,
        description: `Route ${res.page.route} added with DesignSpec ready for multi-page code generation.`,
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: 'Could not add page screenshot',
        description: err instanceof Error ? err.message : 'Page analysis failed.',
        variant: 'error',
      });
    } finally {
      setUploadingPage(false);
    }
  };

  const handleDeletePage = async (pageId: string) => {
    if (!bundle) return;
    try {
      const res = await analysisService.deleteProjectPage(bundle.project.id, pageId);
      setBundle((prev) => (prev ? { ...prev, pages: res.pages } : prev));
      toast({
        title: 'Page removed',
        description: 'Multi-page list updated.',
        variant: 'info',
      });
    } catch (err) {
      toast({
        title: 'Failed to remove page',
        description: err instanceof Error ? err.message : 'Server rejected deletion.',
        variant: 'error',
      });
    }
  };

  const handleAccuracyFilesImproved = useCallback(
    (res: AccuracyImproveResponse) => {
      setRuntimeDiagnostics([]);
      void refreshAccount();
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              files: res.files,
              buildResult: res.buildResult,
              versionState: res.versionState,
              project: { ...prev.project, fileCount: res.files.length },
            }
          : prev
      );
    },
    [refreshAccount]
  );

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-fg-muted">
        <Spinner size="md" />
        <p className="text-sm">Loading project workspace...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        code="PROJECT_LOAD_ERROR"
        title="Could not load project"
        description={loadError}
        action={
          <Button variant="secondary" size="sm" onClick={() => void loadProject()}>
            Retry
          </Button>
        }
      />
    );
  }

  if (notFound || !bundle) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <Link
              to={ROUTES.APP_PROJECTS}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg transition-colors mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Projects</span>
            </Link>
            <h1 className="text-2xl font-semibold tracking-tight text-fg">
              Project Workspace Shell
            </h1>
            <p className="mt-1 text-xs text-fg-muted font-mono">
              Route parameter :id = {projectId}
            </p>
          </div>

          <ViewportSwitcher value={viewportId} onChange={setViewportId} />
        </div>

        <EmptyState
          icon={<Sliders className="w-5 h-5" />}
          title="No DesignSpec stored for this project ID"
          description="Upload a UI screenshot in New Project to run real Gemini multimodal analysis, extract cropped assets, and generate multi-file website code."
          action={
            <Link to={ROUTES.APP_PROJECTS_NEW}>
              <Button variant="accent" leftIcon={<Plus className="w-4 h-4" />}>
                Analyze a Screenshot
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const {
    project,
    sourceAsset,
    latestJob,
    designSpec,
    screenshotDataUrl,
    files,
    dependencies,
    entryFile,
    generationNotes,
    buildResult,
    versionState,
    pages,
    chatMessages,
  } = bundle;

  const framework = getFrameworkById(selectedFrameworkId) ?? getFrameworkById(project.frameworkId);
  const isJobRunning =
    Boolean(latestJob) &&
    latestJob?.status !== GenerationStatus.COMPLETED &&
    latestJob?.status !== GenerationStatus.FAILED &&
    latestJob?.status !== GenerationStatus.CANCELLED;

  const isCodegenRunning =
    startingCodegen || (isJobRunning && latestJob?.kind === 'CODE_GENERATION');
  const isRepairRunning =
    startingRepair ||
    (isJobRunning &&
      (latestJob?.kind === 'CODE_REPAIR' ||
        latestJob?.status === GenerationStatus.REPAIRING_CODE));

  const isAnyMutationBusy =
    isCodegenRunning || isRepairRunning || savingFile || applyingAiEdit || versionBusy;

  const croppedCount = croppedAssets.filter((a) => a.status === 'cropped' && a.dataUrl).length;
  const serverDiagnostics = buildResult?.diagnostics ?? [];
  const totalErrorCount =
    serverDiagnostics.filter((d) => d.severity === 'error').length +
    runtimeDiagnostics.filter((d) => d.severity === 'error').length;

  const referenceWidth = sourceAsset?.widthPx || designSpec?.viewportWidthPx || 1440;
  const referenceHeight = sourceAsset?.heightPx || designSpec?.viewportHeightPx || 900;

  return (
    <div className="space-y-6">
      {/* Workspace Header + Version History Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <Link
            to={ROUTES.APP_PROJECTS}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg transition-colors mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Projects</span>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-fg">{project.name}</h1>
            <Badge
              variant={
                project.status === 'READY'
                  ? 'success'
                  : project.status === 'FAILED'
                  ? 'danger'
                  : 'blue'
              }
            >
              {project.status}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-fg-muted">
            <span className="font-mono">{project.id}</span> ·{' '}
            <span>{framework?.name ?? project.frameworkId}</span>
            {files.length > 0 ? ` · ${files.length} files` : ''}
            {pages.length > 1 ? ` · ${pages.length} pages` : ''}
          </p>
        </div>

        {files.length > 0 && versionState && (
          <div className="flex flex-wrap items-center gap-2.5">
            <VersionHistoryControls
              versionState={versionState}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onRestore={handleRestoreVersion}
              isBusy={isAnyMutationBusy}
            />
          </div>
        )}
      </div>

      {/* Code Generation Configuration Bar (available once DesignSpec is ready) */}
      {designSpec && (
        <GenerationOptionsBar
          frameworkId={selectedFrameworkId}
          onFrameworkChange={setSelectedFrameworkId}
          options={generationOptions}
          onOptionsChange={setGenerationOptions}
          onGenerate={() => void handleGenerateWebsite()}
          isGenerating={isCodegenRunning || isRepairRunning}
          hasGeneratedCode={files.length > 0}
          croppedAssetCount={croppedCount}
          disabled={croppingAssets}
        />
      )}

      {/* Live Pipeline Stepper whenever a job is actively running */}
      {isJobRunning && latestJob && <JobProgressTracker job={latestJob} />}

      {/* Workspace Tabs + AI Chat Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Project workspace panels"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-bg-subtle border border-border p-1"
        >
          {(
            [
              {
                id: 'preview',
                label: 'Preview & AI Editor',
                Icon: Eye,
                badge: totalErrorCount > 0 ? `${totalErrorCount} err` : undefined,
                badgeDanger: totalErrorCount > 0,
              },
              {
                id: 'code',
                label: 'Code Editor',
                Icon: Code2,
                badge: files.length > 0 ? String(files.length) : undefined,
                badgeDanger: false,
              },
              {
                id: 'accuracy',
                label: 'Design Accuracy',
                Icon: ScanSearch,
                badge: undefined,
                badgeDanger: false,
              },
              {
                id: 'pages',
                label: 'Pages',
                Icon: Layers,
                badge: pages.length > 0 ? String(pages.length) : undefined,
                badgeDanger: false,
              },
              {
                id: 'analysis',
                label: 'Design Analysis',
                Icon: Sliders,
                badge: undefined,
                badgeDanger: false,
              },
              {
                id: 'job',
                label: 'Pipeline Job',
                Icon: Activity,
                badge: undefined,
                badgeDanger: false,
              },
            ] as const
          ).map(({ id: tabId, label, Icon, badge, badgeDanger }) => {
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tabId)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all',
                  active
                    ? 'bg-surface text-fg border border-border shadow-xs'
                    : 'text-fg-muted hover:text-fg border border-transparent'
                )}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
                {badge && (
                  <span
                    className={cn(
                      'font-mono text-[10px] px-1.5 py-0.2 rounded tabular-nums',
                      badgeDanger
                        ? 'bg-danger-soft text-danger-text'
                        : 'bg-surface-muted text-fg-secondary'
                    )}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'preview' && buildResult && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setChatPanelOpen((prev) => !prev)}
            leftIcon={
              chatPanelOpen ? (
                <PanelRightClose className="w-3.5 h-3.5" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5" />
              )
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <MessageSquareCode className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>{chatPanelOpen ? 'Hide AI Editor' : 'Open AI Editor'}</span>
            </span>
          </Button>
        )}
      </div>

      {/* Live Sandboxed Preview + AI Website Editor Tab */}
      {activeTab === 'preview' && (
        <div className="space-y-4">
          {latestJob &&
            (latestJob.kind === 'CODE_GENERATION' || latestJob.kind === 'CODE_REPAIR') &&
            latestJob.status === GenerationStatus.FAILED && (
              <ErrorState
                code={latestJob.errorCode ?? 'CODEGEN_FAILED'}
                title={
                  latestJob.kind === 'CODE_REPAIR'
                    ? 'Auto-Repair Failed'
                    : 'Code Generation Failed'
                }
                description={
                  latestJob.errorMessage ??
                  'The generated project failed validation after exhausting auto-repair attempts.'
                }
              />
            )}

          {buildResult ? (
            <>
              <BuildErrorPanel
                buildDiagnostics={serverDiagnostics}
                runtimeDiagnostics={runtimeDiagnostics}
                onTriggerRepair={(diags) => void handleTriggerRepair(diags)}
                isRepairing={isRepairRunning}
                repairAttempts={latestJob?.repairAttempts ?? 0}
                maxRepairRetries={latestJob?.maxRepairRetries ?? 2}
              />

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div className={cn(chatPanelOpen ? 'xl:col-span-8' : 'xl:col-span-12', 'min-w-0')}>
                  <SandboxedPreview
                    projectName={project.name}
                    buildResult={buildResult}
                    screenshotDataUrl={screenshotDataUrl}
                    viewportId={viewportId}
                    onViewportChange={setViewportId}
                    onRuntimeDiagnostic={handleRuntimeDiagnostic}
                    onClearRuntimeDiagnostics={handleClearRuntimeDiagnostics}
                    inspectMode={inspectMode}
                    onToggleInspectMode={() => setInspectMode((prev) => !prev)}
                    onElementSelected={handleElementSelected}
                  />
                </div>

                {chatPanelOpen && (
                  <div className="xl:col-span-4 min-w-0">
                    <AiEditorChatPanel
                      messages={chatMessages}
                      selectedElement={selectedElement}
                      onClearSelectedElement={() => setSelectedElement(null)}
                      inspectMode={inspectMode}
                      onToggleInspectMode={() => setInspectMode((prev) => !prev)}
                      onSubmitEdit={handleSubmitAiEdit}
                      isEditing={applyingAiEdit}
                      disabled={isAnyMutationBusy || !geminiConfigured}
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Eye className="w-5 h-5" />}
              title="No live preview generated yet"
              description="Configure your target framework and toggles above, then click Generate Website to synthesize multi-file code and run it in an isolated sandbox."
              action={
                designSpec ? (
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => void handleGenerateWebsite()}
                    isLoading={isCodegenRunning}
                  >
                    Generate Website Now
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      )}

      {/* Monaco Code Editor Tab */}
      {activeTab === 'code' &&
        (files.length > 0 ? (
          <MonacoCodeWorkspace
            projectName={project.name}
            projectSlug={project.slug}
            frameworkId={selectedFrameworkId}
            files={files}
            dependencies={dependencies}
            entryFile={entryFile}
            generationNotes={generationNotes}
            onSaveFile={handleSaveFile}
            isSaving={savingFile}
          />
        ) : (
          <EmptyState
            icon={<FileCode2 className="w-5 h-5" />}
            title="No project files generated yet"
            description="Generate website code from your DesignSpec to open it in the Monaco Code Editor with file search, syntax highlighting, live save, and ZIP export."
            action={
              designSpec ? (
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => void handleGenerateWebsite()}
                  isLoading={isCodegenRunning}
                >
                  Generate Website Now
                </Button>
              ) : undefined
            }
          />
        ))}

      {/* Design Accuracy Analyzer + Automated Refinement Loop Tab */}
      {activeTab === 'accuracy' && (
        <DesignAccuracyPanel
          projectId={project.id}
          referenceDataUrl={screenshotDataUrl}
          referenceWidth={referenceWidth}
          referenceHeight={referenceHeight}
          previewHtml={buildResult?.previewHtml ?? null}
          maxAccuracyIterations={maxAccuracyIterations}
          geminiConfigured={geminiConfigured}
          onFilesImproved={handleAccuracyFilesImproved}
          isBusy={isAnyMutationBusy}
        />
      )}

      {/* Multi-Page Support Tab */}
      {activeTab === 'pages' && (
        <MultiPageManager
          pages={pages}
          onAddPage={handleAddPage}
          onDeletePage={handleDeletePage}
          onGenerateMultiPage={() => void handleGenerateWebsite()}
          isUploading={uploadingPage}
          isGenerating={isCodegenRunning || isRepairRunning}
        />
      )}

      {/* Design Analysis Tab (Phase 2 preserved) */}
      {activeTab === 'analysis' &&
        (designSpec ? (
          <DesignAnalysisPanel
            spec={designSpec}
            job={latestJob}
            screenshotDataUrl={screenshotDataUrl}
            croppedAssets={croppedAssets}
            croppingAssets={croppingAssets}
          />
        ) : latestJob?.status === GenerationStatus.FAILED ? (
          <div className="space-y-5">
            <ErrorState
              code={latestJob.errorCode ?? 'ANALYSIS_FAILED'}
              title="Design Analysis Failed"
              description={latestJob.errorMessage ?? 'Gemini returned an error during analysis.'}
              action={
                <Link to={ROUTES.APP_PROJECTS_NEW}>
                  <Button variant="primary" size="sm">
                    Try Another Screenshot
                  </Button>
                </Link>
              }
            />
            <JobProgressTracker job={latestJob} />
          </div>
        ) : latestJob ? (
          <JobProgressTracker job={latestJob} />
        ) : (
          <EmptyState
            icon={<Sliders className="w-5 h-5" />}
            title="No DesignSpec available"
            description="Run screenshot analysis to populate colors, typography, sections, components, and assets."
          />
        ))}

      {/* Pipeline Job Tab */}
      {activeTab === 'job' &&
        (latestJob ? (
          <JobProgressTracker job={latestJob} />
        ) : (
          <EmptyState
            icon={<Activity className="w-5 h-5" />}
            title="No generation job recorded"
            description="Start an analysis or code generation run to inspect stage telemetry and token usage."
          />
        ))}
    </div>
  );
}
