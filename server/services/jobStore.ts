import crypto from 'node:crypto';
import path from 'node:path';
import { recordSuccessfulUsageAndDeductCredits } from './creditService.ts';
import type {
  AiEditChatMessage,
  DesignAsset,
  DesignSpec,
  GenerationJob,
  GenerationJobKind,
  GenerationOptions,
  GenerationStatus,
  JobStageEntry,
  Project,
  ProjectFile,
  ProjectFileKind,
  ProjectPageItem,
  ProjectVersionMeta,
  ProjectVersionState,
  SandboxBuildResult,
  TokenUsageMetrics,
  UsageRecord,
  VersionSource,
} from '../../src/types/index.ts';

export interface StoredProjectBundle {
  project: Project;
  sourceAsset: DesignAsset;
  screenshotDataUrl: string | null;
  latestJob: GenerationJob | null;
  designSpec: DesignSpec | null;
  files: ProjectFile[];
  dependencies: Record<string, string>;
  entryFile: string | null;
  generationNotes: string | null;
  generationOptions: GenerationOptions | null;
  buildResult: SandboxBuildResult | null;
  versionState: ProjectVersionState;
  pages: ProjectPageItem[];
  chatMessages: AiEditChatMessage[];
}

interface StoredScreenshotBinary {
  buffer: Buffer;
  mimeType: string;
}

interface StoredProjectVersion {
  meta: ProjectVersionMeta;
  files: Array<{ path: string; content: string }>;
  entryFile: string;
  dependencies: Record<string, string>;
}

interface StoredProjectVersionTimeline {
  versions: StoredProjectVersion[];
  currentIndex: number;
  nextNumber: number;
}

export interface StoredPageRecord {
  item: ProjectPageItem;
  buffer: Buffer;
  mimeType: string;
}

const projects = new Map<string, Project>();
const assets = new Map<string, DesignAsset>();
const screenshotDataUrls = new Map<string, string>();
const screenshotBinaries = new Map<string, StoredScreenshotBinary>();
const jobs = new Map<string, GenerationJob>();
const specs = new Map<string, DesignSpec>();
const projectSpecsByProject = new Map<string, string>();
const projectFilesMap = new Map<string, ProjectFile[]>();
const projectDependenciesMap = new Map<string, Record<string, string>>();
const projectEntryFileMap = new Map<string, string>();
const projectNotesMap = new Map<string, string>();
const projectOptionsMap = new Map<string, GenerationOptions>();
const projectBuildResultsMap = new Map<string, SandboxBuildResult>();
const projectVersionsMap = new Map<string, StoredProjectVersionTimeline>();
const projectPagesMap = new Map<string, StoredPageRecord[]>();
const projectChatMap = new Map<string, AiEditChatMessage[]>();
const usageRecords: UsageRecord[] = [];

const MAX_STORED_SCREENSHOTS = 12;
const MAX_VERSIONS_PER_PROJECT = 30;

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'untitled-project'
  );
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
}

function inferFileMeta(filePath: string): { language: string; kind: ProjectFileKind } {
  const ext = path.posix.extname(filePath).toLowerCase();
  switch (ext) {
    case '.tsx':
      return { language: 'tsx', kind: 'COMPONENT' as ProjectFileKind };
    case '.jsx':
      return { language: 'jsx', kind: 'COMPONENT' as ProjectFileKind };
    case '.vue':
      return { language: 'vue', kind: 'COMPONENT' as ProjectFileKind };
    case '.ts':
      return { language: 'typescript', kind: 'SCRIPT' as ProjectFileKind };
    case '.js':
      return { language: 'javascript', kind: 'SCRIPT' as ProjectFileKind };
    case '.css':
      return { language: 'css', kind: 'STYLE' as ProjectFileKind };
    case '.html':
      return { language: 'html', kind: 'MARKUP' as ProjectFileKind };
    case '.json':
      return { language: 'json', kind: 'CONFIG' as ProjectFileKind };
    case '.png':
    case '.jpg':
    case '.jpeg':
    case '.webp':
    case '.svg':
      return { language: 'image', kind: 'ASSET' as ProjectFileKind };
    default:
      return { language: 'text', kind: 'CONFIG' as ProjectFileKind };
  }
}

export function createAnalysisEntities(params: {
  projectName: string;
  frameworkId: string;
  viewportId: string;
  model: string;
  maxRetries: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  widthPx: number;
  heightPx: number;
  buffer: Buffer;
  userId: string;
}): { project: Project; asset: DesignAsset; job: GenerationJob } {
  const now = new Date().toISOString();
  const projectId = `proj_${crypto.randomUUID().slice(0, 10)}`;
  const assetId = `asset_${crypto.randomUUID().slice(0, 10)}`;
  const jobId = `job_${crypto.randomUUID().slice(0, 10)}`;
  const checksumSha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');

  const asset: DesignAsset = {
    id: assetId,
    projectId,
    userId: params.userId,
    fileName: params.fileName,
    mimeType: params.mimeType as DesignAsset['mimeType'],
    sizeBytes: params.sizeBytes,
    widthPx: params.widthPx,
    heightPx: params.heightPx,
    storageKey: `session/${projectId}/${assetId}`,
    previewUrl: `/api/projects/${projectId}/screenshot`,
    checksumSha256,
    uploadedAt: now,
  };

  const project: Project = {
    id: projectId,
    ownerId: params.userId,
    name: params.projectName,
    slug: slugify(params.projectName),
    description: `Multimodal DesignSpec analysis for ${params.fileName}`,
    frameworkId: params.frameworkId,
    targetViewportId: params.viewportId,
    status: 'GENERATING' as Project['status'],
    sourceAssetId: assetId,
    latestJobId: jobId,
    fileCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const initialStage: JobStageEntry = {
    status: 'QUEUED' as GenerationStatus,
    timestamp: now,
    message: 'Screenshot validated and queued for Gemini multimodal analysis.',
  };

  const job: GenerationJob = {
    id: jobId,
    kind: 'DESIGN_ANALYSIS',
    projectId,
    userId: params.userId,
    sourceAssetId: assetId,
    designSpecId: null,
    frameworkId: params.frameworkId,
    model: params.model,
    status: 'QUEUED' as GenerationStatus,
    progressPercent: 10,
    attempts: 0,
    maxRetries: params.maxRetries,
    creditsCharged: 1,
    tokenUsage: null,
    stageHistory: [initialStage],
    errorCode: null,
    errorMessage: null,
    startedAt: null,
    completedAt: null,
    createdAt: now,
  };

  projects.set(projectId, project);
  assets.set(assetId, asset);
  jobs.set(jobId, job);

  if (screenshotDataUrls.size >= MAX_STORED_SCREENSHOTS) {
    const oldestKey = screenshotDataUrls.keys().next().value;
    if (oldestKey) {
      screenshotDataUrls.delete(oldestKey);
      screenshotBinaries.delete(oldestKey);
    }
  }
  const dataUrl = `data:${params.mimeType};base64,${params.buffer.toString('base64')}`;
  screenshotDataUrls.set(projectId, dataUrl);
  screenshotBinaries.set(projectId, {
    buffer: params.buffer,
    mimeType: params.mimeType,
  });

  // Seed primary screenshot as Home page (/) for Multi-Page support
  projectPagesMap.set(projectId, [
    {
      item: {
        id: `page_${crypto.randomUUID().slice(0, 8)}`,
        projectId,
        name: 'Home',
        route: '/',
        isPrimary: true,
        fileName: params.fileName,
        widthPx: params.widthPx,
        heightPx: params.heightPx,
        screenshotDataUrl: dataUrl,
        designSpec: null,
        status: 'ANALYZING',
        errorMessage: null,
        createdAt: now,
      },
      buffer: params.buffer,
      mimeType: params.mimeType,
    },
  ]);

  return { project, asset, job };
}

export function createCodegenOrRepairJob(params: {
  projectId: string;
  kind: Extract<GenerationJobKind, 'CODE_GENERATION' | 'CODE_REPAIR'>;
  frameworkId: string;
  model: string;
  maxRetries: number;
  maxRepairRetries: number;
  userId: string;
  options?: GenerationOptions;
}): GenerationJob | null {
  const project = projects.get(params.projectId);
  if (!project || !project.sourceAssetId) return null;

  const specId = projectSpecsByProject.get(params.projectId) ?? null;
  const now = new Date().toISOString();
  const jobId = `job_${crypto.randomUUID().slice(0, 10)}`;

  const initialMessage =
    params.kind === 'CODE_REPAIR'
      ? 'Queued targeted Gemini auto-repair for affected project files.'
      : `Queued multi-file code generation (${params.frameworkId}) from DesignSpec and screenshot.`;

  const job: GenerationJob = {
    id: jobId,
    kind: params.kind,
    projectId: params.projectId,
    userId: params.userId,
    sourceAssetId: project.sourceAssetId,
    designSpecId: specId,
    frameworkId: params.frameworkId,
    model: params.model,
    status: 'QUEUED' as GenerationStatus,
    progressPercent: 8,
    attempts: 0,
    maxRetries: params.maxRetries,
    repairAttempts: 0,
    maxRepairRetries: params.maxRepairRetries,
    creditsCharged: params.kind === 'CODE_REPAIR' ? 0 : 2,
    tokenUsage: null,
    stageHistory: [
      {
        status: 'QUEUED' as GenerationStatus,
        timestamp: now,
        message: initialMessage,
      },
    ],
    errorCode: null,
    errorMessage: null,
    startedAt: null,
    completedAt: null,
    createdAt: now,
  };

  jobs.set(jobId, job);
  projects.set(params.projectId, {
    ...project,
    frameworkId: params.frameworkId,
    status: 'GENERATING' as Project['status'],
    latestJobId: jobId,
    updatedAt: now,
  });

  if (params.options) {
    projectOptionsMap.set(params.projectId, params.options);
  }

  return job;
}

export function getStoredScreenshotBinary(projectId: string): StoredScreenshotBinary | null {
  return screenshotBinaries.get(projectId) ?? null;
}

export function getStoredDesignSpecForProject(projectId: string): DesignSpec | null {
  const specId = projectSpecsByProject.get(projectId);
  if (!specId) return null;
  return specs.get(specId) ?? null;
}

export function saveProjectFiles(params: {
  projectId: string;
  files: Array<{ path: string; content: string }>;
  entryFile: string;
  dependencies?: Record<string, string>;
  notes?: string;
}): ProjectFile[] {
  const now = new Date().toISOString();
  const normalizedEntry = normalizePath(params.entryFile);

  const records: ProjectFile[] = params.files.map((item) => {
    const cleanPath = normalizePath(item.path);
    const meta = inferFileMeta(cleanPath);
    return {
      id: `file_${crypto.createHash('sha1').update(`${params.projectId}:${cleanPath}`).digest('hex').slice(0, 12)}`,
      projectId: params.projectId,
      path: cleanPath,
      fileName: path.posix.basename(cleanPath),
      language: meta.language,
      kind: meta.kind,
      content: item.content,
      sizeBytes: Buffer.byteLength(item.content, 'utf8'),
      isEntryPoint: cleanPath === normalizedEntry,
      updatedAt: now,
    };
  });

  projectFilesMap.set(params.projectId, records);
  projectEntryFileMap.set(params.projectId, normalizedEntry);
  if (params.dependencies) {
    projectDependenciesMap.set(params.projectId, params.dependencies);
  }
  if (params.notes !== undefined) {
    projectNotesMap.set(params.projectId, params.notes);
  }

  const project = projects.get(params.projectId);
  if (project) {
    projects.set(params.projectId, {
      ...project,
      fileCount: records.length,
      updatedAt: now,
    });
  }

  return records;
}

export function patchProjectFiles(
  projectId: string,
  patchedFiles: Array<{ path: string; content: string }>
): ProjectFile[] {
  const existing = projectFilesMap.get(projectId) ?? [];
  const entryFile = projectEntryFileMap.get(projectId) ?? 'src/App.tsx';
  const map = new Map<string, { path: string; content: string }>();

  for (const file of existing) {
    map.set(normalizePath(file.path), { path: file.path, content: file.content });
  }
  for (const patch of patchedFiles) {
    const clean = normalizePath(patch.path);
    map.set(clean, { path: clean, content: patch.content });
  }

  return saveProjectFiles({
    projectId,
    files: Array.from(map.values()),
    entryFile,
  });
}

export function setProjectBuildResult(
  projectId: string,
  buildResult: SandboxBuildResult
): void {
  projectBuildResultsMap.set(projectId, buildResult);
}

export function appendJobStage(
  jobId: string,
  status: GenerationStatus,
  progressPercent: number,
  message: string,
  extra?: Partial<GenerationJob>
): GenerationJob | null {
  const existing = jobs.get(jobId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const updated: GenerationJob = {
    ...existing,
    ...extra,
    status,
    progressPercent,
    stageHistory: [
      ...existing.stageHistory,
      { status, timestamp: now, message },
    ],
  };

  jobs.set(jobId, updated);
  return updated;
}

export function completeAnalysisJob(params: {
  jobId: string;
  spec: DesignSpec;
  tokenUsage: TokenUsageMetrics;
}): { job: GenerationJob; project: Project; usageRecord: UsageRecord } | null {
  const job = jobs.get(params.jobId);
  if (!job) return null;

  const now = new Date().toISOString();
  specs.set(params.spec.id, params.spec);
  projectSpecsByProject.set(job.projectId, params.spec.id);

  // Sync primary Home page DesignSpec
  const existingPages = projectPagesMap.get(job.projectId);
  if (existingPages && existingPages.length > 0) {
    existingPages[0] = {
      ...existingPages[0],
      item: {
        ...existingPages[0].item,
        designSpec: params.spec,
        status: 'READY',
        errorMessage: null,
      },
    };
  }

  const completedJob = appendJobStage(
    params.jobId,
    'COMPLETED' as GenerationStatus,
    100,
    `DesignSpec validated (${params.spec.sections.length} sections, ${params.spec.colorTokens.length} colors, ${params.spec.assets.length} assets).`,
    {
      designSpecId: params.spec.id,
      tokenUsage: params.tokenUsage,
      completedAt: now,
      errorCode: null,
      errorMessage: null,
    }
  );

  const project = projects.get(job.projectId);
  if (!project || !completedJob) return null;

  const updatedProject: Project = {
    ...project,
    status: 'READY' as Project['status'],
    description: params.spec.pageSummary || project.description,
    updatedAt: now,
  };
  projects.set(project.id, updatedProject);

  const usageRecord: UsageRecord = {
    id: `usage_${crypto.randomUUID().slice(0, 10)}`,
    userId: job.userId,
    projectId: project.id,
    jobId: job.id,
    eventType: 'DESIGN_ANALYSIS' as UsageRecord['eventType'],
    model: params.tokenUsage.model,
    promptTokens: params.tokenUsage.promptTokens,
    outputTokens: params.tokenUsage.outputTokens,
    thoughtTokens: params.tokenUsage.thoughtTokens,
    totalTokens: params.tokenUsage.totalTokens,
    estimatedCostUsd: params.tokenUsage.estimatedCostUsd,
    creditsConsumed: job.creditsCharged,
    balanceAfter: null,
    frameworkId: job.frameworkId,
    metadata: {
      attempts: completedJob.attempts,
      sectionsDetected: params.spec.sections.length,
      assetsDetected: params.spec.assets.length,
    },
    createdAt: now,
  };

  usageRecords.unshift(usageRecord);
  void recordSuccessfulUsageAndDeductCredits({
    uid: job.userId,
    idempotencyKey: `job:${job.id}`,
    eventType: 'DESIGN_ANALYSIS',
    projectId: project.id,
    jobId: job.id,
    frameworkId: job.frameworkId,
    tokenUsage: params.tokenUsage,
    note: `Design analysis (${params.spec.sections.length} sections)`,
  });
  return { job: completedJob, project: updatedProject, usageRecord };
}

export function completeCodegenJob(params: {
  jobId: string;
  fileCount: number;
  repairAttempts: number;
  tokenUsage: TokenUsageMetrics;
  eventType: 'SCREENSHOT_TO_CODE' | 'ITERATION_REFINEMENT';
}): { job: GenerationJob; project: Project; usageRecord: UsageRecord } | null {
  const job = jobs.get(params.jobId);
  if (!job) return null;

  const now = new Date().toISOString();
  const completedJob = appendJobStage(
    params.jobId,
    'COMPLETED' as GenerationStatus,
    100,
    `Build validated cleanly (${params.fileCount} files${
      params.repairAttempts > 0 ? `, ${params.repairAttempts} auto-repair cycle(s)` : ''
    }). Live sandbox preview ready.`,
    {
      repairAttempts: params.repairAttempts,
      tokenUsage: params.tokenUsage,
      completedAt: now,
      errorCode: null,
      errorMessage: null,
    }
  );

  const project = projects.get(job.projectId);
  if (!project || !completedJob) return null;

  const updatedProject: Project = {
    ...project,
    status: 'READY' as Project['status'],
    fileCount: params.fileCount,
    updatedAt: now,
  };
  projects.set(project.id, updatedProject);

  const usageRecord: UsageRecord = {
    id: `usage_${crypto.randomUUID().slice(0, 10)}`,
    userId: job.userId,
    projectId: project.id,
    jobId: job.id,
    eventType: params.eventType as UsageRecord['eventType'],
    model: params.tokenUsage.model,
    promptTokens: params.tokenUsage.promptTokens,
    outputTokens: params.tokenUsage.outputTokens,
    thoughtTokens: params.tokenUsage.thoughtTokens,
    totalTokens: params.tokenUsage.totalTokens,
    estimatedCostUsd: params.tokenUsage.estimatedCostUsd,
    creditsConsumed: job.creditsCharged,
    balanceAfter: null,
    frameworkId: job.frameworkId,
    metadata: {
      fileCount: params.fileCount,
      repairAttempts: params.repairAttempts,
    },
    createdAt: now,
  };

  usageRecords.unshift(usageRecord);
  void recordSuccessfulUsageAndDeductCredits({
    uid: job.userId,
    idempotencyKey: `job:${job.id}`,
    eventType: job.kind === 'CODE_REPAIR' ? 'CODE_REPAIR' : 'CODE_GENERATION',
    projectId: project.id,
    jobId: job.id,
    frameworkId: job.frameworkId,
    tokenUsage: params.tokenUsage,
    note:
      job.kind === 'CODE_REPAIR'
        ? `Auto-repair (${params.fileCount} files)`
        : `Code generation (${params.fileCount} files, ${job.frameworkId})`,
  });
  return { job: completedJob, project: updatedProject, usageRecord };
}

export function failAnalysisJob(params: {
  jobId: string;
  errorCode: string;
  errorMessage: string;
  tokenUsage: TokenUsageMetrics | null;
  repairAttempts?: number;
}): GenerationJob | null {
  const job = jobs.get(params.jobId);
  if (!job) return null;

  const now = new Date().toISOString();
  const failedJob = appendJobStage(
    params.jobId,
    'FAILED' as GenerationStatus,
    100,
    params.errorMessage,
    {
      errorCode: params.errorCode,
      errorMessage: params.errorMessage,
      tokenUsage: params.tokenUsage,
      repairAttempts: params.repairAttempts ?? job.repairAttempts,
      completedAt: now,
    }
  );

  const project = projects.get(job.projectId);
  if (project) {
    projects.set(project.id, {
      ...project,
      status: 'FAILED' as Project['status'],
      updatedAt: now,
    });
  }

  if (params.tokenUsage && params.tokenUsage.totalTokens > 0) {
    const eventType =
      job.kind === 'CODE_GENERATION'
        ? 'SCREENSHOT_TO_CODE'
        : job.kind === 'CODE_REPAIR'
        ? 'ITERATION_REFINEMENT'
        : 'DESIGN_ANALYSIS';

    usageRecords.unshift({
      id: `usage_${crypto.randomUUID().slice(0, 10)}`,
      userId: job.userId,
      projectId: job.projectId,
      jobId: job.id,
      eventType: eventType as UsageRecord['eventType'],
      model: params.tokenUsage.model,
      promptTokens: params.tokenUsage.promptTokens,
      outputTokens: params.tokenUsage.outputTokens,
      thoughtTokens: params.tokenUsage.thoughtTokens,
      totalTokens: params.tokenUsage.totalTokens,
      estimatedCostUsd: params.tokenUsage.estimatedCostUsd,
      creditsConsumed: 0,
      balanceAfter: null,
      frameworkId: job.frameworkId,
      metadata: {
        failed: true,
        errorCode: params.errorCode,
      },
      createdAt: now,
    });
  }

  return failedJob;
}

export function getJobBundle(jobId: string): {
  job: GenerationJob;
  project: Project | null;
  designSpec: DesignSpec | null;
  sourceAsset: DesignAsset | null;
  screenshotDataUrl: string | null;
  files: ProjectFile[];
  dependencies: Record<string, string>;
  entryFile: string | null;
  generationNotes: string | null;
  buildResult: SandboxBuildResult | null;
} | null {
  const job = jobs.get(jobId);
  if (!job) return null;

  const project = projects.get(job.projectId) ?? null;
  const specId = job.designSpecId ?? projectSpecsByProject.get(job.projectId) ?? null;
  const designSpec = specId ? specs.get(specId) ?? null : null;
  const sourceAsset = assets.get(job.sourceAssetId) ?? null;
  const screenshotDataUrl = screenshotDataUrls.get(job.projectId) ?? null;

  return {
    job,
    project,
    designSpec,
    sourceAsset,
    screenshotDataUrl,
    files: projectFilesMap.get(job.projectId) ?? [],
    dependencies: projectDependenciesMap.get(job.projectId) ?? {},
    entryFile: projectEntryFileMap.get(job.projectId) ?? null,
    generationNotes: projectNotesMap.get(job.projectId) ?? null,
    buildResult: projectBuildResultsMap.get(job.projectId) ?? null,
  };
}

export function getProjectBundle(projectId: string): StoredProjectBundle | null {
  const project = projects.get(projectId);
  if (!project) return null;

  const sourceAsset = project.sourceAssetId ? assets.get(project.sourceAssetId) : null;
  if (!sourceAsset) return null;

  const latestJob = project.latestJobId ? jobs.get(project.latestJobId) ?? null : null;
  const specId = projectSpecsByProject.get(projectId) ?? latestJob?.designSpecId ?? null;
  const designSpec = specId ? specs.get(specId) ?? null : null;
  const screenshotDataUrl = screenshotDataUrls.get(projectId) ?? null;

  return {
    project,
    sourceAsset,
    screenshotDataUrl,
    latestJob,
    designSpec,
    files: projectFilesMap.get(projectId) ?? [],
    dependencies: projectDependenciesMap.get(projectId) ?? {},
    entryFile: projectEntryFileMap.get(projectId) ?? null,
    generationNotes: projectNotesMap.get(projectId) ?? null,
    generationOptions: projectOptionsMap.get(projectId) ?? null,
    buildResult: projectBuildResultsMap.get(projectId) ?? null,
    versionState: getProjectVersionState(projectId),
    pages: getProjectPages(projectId),
    chatMessages: getProjectChatMessages(projectId),
  };
}

// --- Phase 4: Version History (Snapshots, Undo, Redo, Restore) ---

export function getProjectVersionState(projectId: string): ProjectVersionState {
  const timeline = projectVersionsMap.get(projectId);
  if (!timeline || timeline.versions.length === 0) {
    return {
      versions: [],
      currentVersionId: null,
      currentIndex: -1,
      canUndo: false,
      canRedo: false,
    };
  }
  const current = timeline.versions[timeline.currentIndex];
  return {
    versions: timeline.versions.map((v) => v.meta),
    currentVersionId: current?.meta.id ?? null,
    currentIndex: timeline.currentIndex,
    canUndo: timeline.currentIndex > 0,
    canRedo: timeline.currentIndex < timeline.versions.length - 1,
  };
}

export function recordProjectVersion(params: {
  projectId: string;
  source: VersionSource;
  label: string;
  summary: string;
  changedPaths: string[];
  files?: ProjectFile[];
  entryFile?: string;
  dependencies?: Record<string, string>;
}): ProjectVersionMeta {
  const files = params.files ?? projectFilesMap.get(params.projectId) ?? [];
  const entryFile = params.entryFile ?? projectEntryFileMap.get(params.projectId) ?? 'src/App.tsx';
  const dependencies = params.dependencies ?? projectDependenciesMap.get(params.projectId) ?? {};

  let timeline = projectVersionsMap.get(params.projectId);
  if (!timeline) {
    timeline = { versions: [], currentIndex: -1, nextNumber: 1 };
    projectVersionsMap.set(params.projectId, timeline);
  }

  // If user performed Undo and then makes a new edit, drop the forward redo branch
  if (timeline.currentIndex < timeline.versions.length - 1) {
    timeline.versions = timeline.versions.slice(0, timeline.currentIndex + 1);
  }

  const versionNumber = timeline.nextNumber++;
  const meta: ProjectVersionMeta = {
    id: `ver_${crypto.randomUUID().slice(0, 8)}`,
    versionNumber,
    label: params.label,
    source: params.source,
    summary: params.summary,
    changedPaths: params.changedPaths,
    fileCount: files.length,
    createdAt: new Date().toISOString(),
  };

  timeline.versions.push({
    meta,
    files: files.map((f) => ({ path: f.path, content: f.content })),
    entryFile,
    dependencies: { ...dependencies },
  });

  if (timeline.versions.length > MAX_VERSIONS_PER_PROJECT) {
    timeline.versions.shift();
  }
  timeline.currentIndex = timeline.versions.length - 1;

  return meta;
}

function applyTimelineIndex(
  projectId: string,
  targetIndex: number
): {
  files: ProjectFile[];
  entryFile: string;
  dependencies: Record<string, string>;
  versionState: ProjectVersionState;
  activeVersion: ProjectVersionMeta;
} | null {
  const timeline = projectVersionsMap.get(projectId);
  if (!timeline || targetIndex < 0 || targetIndex >= timeline.versions.length) {
    return null;
  }

  timeline.currentIndex = targetIndex;
  const snap = timeline.versions[targetIndex];
  const savedFiles = saveProjectFiles({
    projectId,
    files: snap.files,
    entryFile: snap.entryFile,
    dependencies: snap.dependencies,
  });

  return {
    files: savedFiles,
    entryFile: snap.entryFile,
    dependencies: { ...snap.dependencies },
    versionState: getProjectVersionState(projectId),
    activeVersion: snap.meta,
  };
}

export function undoProjectVersion(projectId: string) {
  const timeline = projectVersionsMap.get(projectId);
  if (!timeline || timeline.currentIndex <= 0) return null;
  return applyTimelineIndex(projectId, timeline.currentIndex - 1);
}

export function redoProjectVersion(projectId: string) {
  const timeline = projectVersionsMap.get(projectId);
  if (!timeline || timeline.currentIndex >= timeline.versions.length - 1) return null;
  return applyTimelineIndex(projectId, timeline.currentIndex + 1);
}

export function restoreProjectVersion(projectId: string, versionId: string) {
  const timeline = projectVersionsMap.get(projectId);
  if (!timeline) return null;
  const idx = timeline.versions.findIndex((v) => v.meta.id === versionId);
  if (idx < 0) return null;
  return applyTimelineIndex(projectId, idx);
}

// --- Phase 4: Multi-Page Store ---

export function getProjectPages(projectId: string): ProjectPageItem[] {
  return (projectPagesMap.get(projectId) ?? []).map((r) => r.item);
}

export function getProjectPagesWithBinaries(projectId: string): StoredPageRecord[] {
  return [...(projectPagesMap.get(projectId) ?? [])];
}

export function addProjectPage(params: {
  projectId: string;
  name: string;
  route: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  widthPx: number;
  heightPx: number;
}): ProjectPageItem {
  const list = projectPagesMap.get(params.projectId) ?? [];
  const cleanRoute = params.route.startsWith('/') ? params.route : `/${params.route}`;
  const dataUrl = `data:${params.mimeType};base64,${params.buffer.toString('base64')}`;

  const item: ProjectPageItem = {
    id: `page_${crypto.randomUUID().slice(0, 8)}`,
    projectId: params.projectId,
    name: params.name.trim() || 'Page',
    route: cleanRoute,
    isPrimary: list.length === 0,
    fileName: params.fileName,
    widthPx: params.widthPx,
    heightPx: params.heightPx,
    screenshotDataUrl: dataUrl,
    designSpec: null,
    status: 'ANALYZING',
    errorMessage: null,
    createdAt: new Date().toISOString(),
  };

  list.push({ item, buffer: params.buffer, mimeType: params.mimeType });
  projectPagesMap.set(params.projectId, list);
  return item;
}

export function updateProjectPageSpec(
  projectId: string,
  pageId: string,
  updates: {
    status: ProjectPageItem['status'];
    designSpec?: DesignSpec | null;
    errorMessage?: string | null;
  }
): ProjectPageItem | null {
  const list = projectPagesMap.get(projectId);
  if (!list) return null;
  const idx = list.findIndex((r) => r.item.id === pageId);
  if (idx < 0) return null;

  list[idx] = {
    ...list[idx],
    item: {
      ...list[idx].item,
      status: updates.status,
      designSpec: updates.designSpec !== undefined ? updates.designSpec : list[idx].item.designSpec,
      errorMessage:
        updates.errorMessage !== undefined ? updates.errorMessage : list[idx].item.errorMessage,
    },
  };
  return list[idx].item;
}

export function deleteProjectPage(projectId: string, pageId: string): boolean {
  const list = projectPagesMap.get(projectId);
  if (!list) return false;
  const target = list.find((r) => r.item.id === pageId);
  if (!target || target.item.isPrimary) return false;
  projectPagesMap.set(
    projectId,
    list.filter((r) => r.item.id !== pageId)
  );
  return true;
}

// --- Phase 4: AI Chat Messages & Generic Usage Logging ---

export function getProjectChatMessages(projectId: string): AiEditChatMessage[] {
  return [...(projectChatMap.get(projectId) ?? [])];
}

export function appendProjectChatMessage(projectId: string, msg: AiEditChatMessage): void {
  const list = projectChatMap.get(projectId) ?? [];
  list.push(msg);
  if (list.length > 60) list.shift();
  projectChatMap.set(projectId, list);
}

export function recordDirectUsage(params: {
  userId: string;
  projectId: string;
  eventType: UsageRecord['eventType'];
  frameworkId: string;
  tokenUsage: TokenUsageMetrics;
  metadata?: Record<string, string | number | boolean | null>;
}): void {
  const cleanMetadata: Record<string, string | number | boolean> = {};
  if (params.metadata) {
    for (const [k, v] of Object.entries(params.metadata)) {
      if (v !== null && v !== undefined) {
        cleanMetadata[k] = v;
      }
    }
  }
  usageRecords.unshift({
    id: `usage_${crypto.randomUUID().slice(0, 10)}`,
    userId: params.userId,
    projectId: params.projectId,
    jobId: null,
    eventType: params.eventType,
    model: params.tokenUsage.model,
    promptTokens: params.tokenUsage.promptTokens,
    outputTokens: params.tokenUsage.outputTokens,
    thoughtTokens: params.tokenUsage.thoughtTokens,
    totalTokens: params.tokenUsage.totalTokens,
    estimatedCostUsd: params.tokenUsage.estimatedCostUsd,
    creditsConsumed: 1,
    balanceAfter: null,
    frameworkId: params.frameworkId,
    metadata: cleanMetadata,
    createdAt: new Date().toISOString(),
  });
}

export function countUserProjects(userId: string): number {
  let count = 0;
  for (const project of projects.values()) {
    if (project.ownerId === userId) count += 1;
  }
  return count;
}

export function getAdminProjectStats(): {
  totalProjects: number;
  totalGeneratedWebsites: number;
  totalJobs: number;
  completedJobs: number;
  failedGenerations: number;
  byFramework: Record<string, number>;
  projectsByUser: Record<string, number>;
} {
  let totalGeneratedWebsites = 0;
  const byFramework: Record<string, number> = {};
  const projectsByUser: Record<string, number> = {};

  for (const project of projects.values()) {
    byFramework[project.frameworkId] = (byFramework[project.frameworkId] ?? 0) + 1;
    projectsByUser[project.ownerId] = (projectsByUser[project.ownerId] ?? 0) + 1;
    const files = projectFilesMap.get(project.id) ?? [];
    if (files.length > 0) totalGeneratedWebsites += 1;
  }

  let completedJobs = 0;
  let failedGenerations = 0;
  for (const job of jobs.values()) {
    if (job.status === 'COMPLETED') completedJobs += 1;
    if (job.status === 'FAILED') failedGenerations += 1;
  }

  return {
    totalProjects: projects.size,
    totalGeneratedWebsites,
    totalJobs: jobs.size,
    completedJobs,
    failedGenerations,
    byFramework,
    projectsByUser,
  };
}

export function listProjectsWithMeta(userId?: string): Array<{
  project: Project;
  latestJob: GenerationJob | null;
  sectionCount: number;
  assetCount: number;
  hasGeneratedCode: boolean;
}> {
  return Array.from(projects.values())
    .filter((project) => (!userId ? true : project.ownerId === userId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((project) => {
      const latestJob = project.latestJobId ? jobs.get(project.latestJobId) ?? null : null;
      const specId = projectSpecsByProject.get(project.id) ?? latestJob?.designSpecId ?? null;
      const spec = specId ? specs.get(specId) ?? null : null;
      const files = projectFilesMap.get(project.id) ?? [];
      return {
        project,
        latestJob,
        sectionCount: spec?.sections.length ?? 0,
        assetCount: spec?.assets.length ?? 0,
        hasGeneratedCode: files.length > 0,
      };
    });
}

export function listUsageRecords(): {
  records: UsageRecord[];
  totals: {
    totalJobs: number;
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalThoughtTokens: number;
    totalTokens: number;
    totalEstimatedCostUsd: number;
  };
} {
  const totals = usageRecords.reduce(
    (acc, rec) => ({
      totalJobs: acc.totalJobs + 1,
      totalPromptTokens: acc.totalPromptTokens + rec.promptTokens,
      totalOutputTokens: acc.totalOutputTokens + rec.outputTokens,
      totalThoughtTokens: acc.totalThoughtTokens + rec.thoughtTokens,
      totalTokens: acc.totalTokens + rec.totalTokens,
      totalEstimatedCostUsd: Number(
        (acc.totalEstimatedCostUsd + rec.estimatedCostUsd).toFixed(6)
      ),
    }),
    {
      totalJobs: 0,
      totalPromptTokens: 0,
      totalOutputTokens: 0,
      totalThoughtTokens: 0,
      totalTokens: 0,
      totalEstimatedCostUsd: 0,
    }
  );

  return { records: [...usageRecords], totals };
}
