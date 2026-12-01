import { auth } from '../lib/firebase';
import type {
  AccuracyBreakdown,
  AccuracyDiffRegion,
  AccuracyPixelMetrics,
  AccuracyWrittenDifference,
  AiEditChatMessage,
  BuildDiagnostic,
  DesignAsset,
  DesignSpec,
  FileDiffSummary,
  GenerationJob,
  GenerationOptions,
  Project,
  ProjectFile,
  ProjectPageItem,
  ProjectVersionMeta,
  ProjectVersionState,
  SandboxBuildResult,
  SelectedElementContext,
  TokenUsageMetrics,
} from '../types';

export interface GeminiModelOption {
  id: string;
  label: string;
  description: string;
}

export interface AnalysisServerCapabilities {
  configured: boolean;
  model: string;
  availableModels?: GeminiModelOption[];
  maxRetries: number;
  maxRepairRetries: number;
  maxAccuracyIterations: number;
  maxFileSizeMb: number;
  allowedMimeTypes: string[];
  creditCosts?: Record<string, number>;
  rateLimit: {
    maxRequests: number;
    windowMs: number;
  };
}

export type ServerPlanId = 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';

export interface ServerPlanConfig {
  id: ServerPlanId;
  name: string;
  tagline: string;
  monthlyPriceUsd: number;
  monthlyCredits: number;
  maxProjects: number | null;
  maxTeamSeats: number;
  allowedFrameworks: string[];
  allowMultiScreenshot: boolean;
  allowAiEditor: boolean;
  allowAccuracyAnalyzer: boolean;
  allowTeamWorkspace: boolean;
  updatedAt: string;
}

export interface ServerUserAccount {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  role: 'USER' | 'ADMIN';
  planId: ServerPlanId;
  creditsBalance: number;
  creditsUsedThisPeriod: number;
  suspended: boolean;
  createdAt: string;
  updatedAt: string;
  lastActiveAt: string;
}

export interface ServerSubscriptionRecord {
  id: string;
  userId: string;
  planId: ServerPlanId;
  status: 'ACTIVE' | 'PAST_DUE' | 'CANCELED';
  billingConfigured: boolean;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServerCreditTransaction {
  id: string;
  userId: string;
  projectId: string | null;
  jobId: string | null;
  idempotencyKey: string;
  eventType: string;
  model: string | null;
  promptTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  creditsConsumed: number;
  balanceAfter: number;
  frameworkId: string | null;
  note: string | null;
  createdAt: string;
}

export interface AccountMeResponse {
  account: ServerUserAccount;
  subscription: ServerSubscriptionRecord;
  plan: ServerPlanConfig;
  projectCount: number;
  creditCosts: Record<string, number>;
}

export interface AdminOverviewResponse {
  totalUsers: number;
  suspendedUsers: number;
  activeSubscriptions: number;
  subscriptionsByPlan: Record<ServerPlanId, number>;
  totalCreditsConsumed: number;
  totalApiCalls: number;
  totalTokens: number;
  totalEstimatedCostUsd: number;
  totalProjects: number;
  totalGeneratedWebsites: number;
  totalJobs: number;
  completedJobs: number;
  failedGenerations: number;
  byFramework: Record<string, number>;
  recentTransactions: ServerCreditTransaction[];
  plans: ServerPlanConfig[];
  capabilities: AnalysisServerCapabilities;
}

export interface AdminUserListItem extends ServerUserAccount {
  subscription: ServerSubscriptionRecord | null;
  projectCount: number;
}

export interface CroppedAssetPayload {
  id: string;
  name: string;
  altText: string;
  dataUrl: string;
  widthPx?: number;
  heightPx?: number;
}

export interface JobBundleResponse {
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
}

export interface ProjectBundleResponse {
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

export interface ProjectListItem {
  project: Project;
  latestJob: GenerationJob | null;
  sectionCount: number;
  assetCount: number;
  hasGeneratedCode?: boolean;
}

export interface UsageListResponse {
  records: ServerCreditTransaction[];
  totals: {
    totalJobs: number;
    totalCreditsConsumed: number;
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalThoughtTokens: number;
    totalTokens: number;
    totalEstimatedCostUsd: number;
  };
  account: ServerUserAccount;
  subscription: ServerSubscriptionRecord;
  plan: ServerPlanConfig;
  creditCosts: Record<string, number>;
}

export interface AiEditResponse {
  files: ProjectFile[];
  buildResult: SandboxBuildResult;
  diffSummary: FileDiffSummary[];
  assistantMessage: string;
  version: ProjectVersionMeta;
  versionState: ProjectVersionState;
  chatMessages: AiEditChatMessage[];
  tokenUsage: TokenUsageMetrics;
}

export interface VersionRestoreResponse {
  files: ProjectFile[];
  entryFile: string;
  dependencies: Record<string, string>;
  buildResult: SandboxBuildResult;
  versionState: ProjectVersionState;
  activeVersion: ProjectVersionMeta;
}

export interface AccuracyCritiqueResponse {
  summary: string;
  differences: AccuracyWrittenDifference[];
  tokenUsage: TokenUsageMetrics;
}

export interface AccuracyImproveResponse {
  files: ProjectFile[];
  buildResult: SandboxBuildResult;
  diffSummary: FileDiffSummary[];
  changedPaths: string[];
  summary: string;
  version: ProjectVersionMeta;
  versionState: ProjectVersionState;
  tokenUsage: TokenUsageMetrics;
}

export class AnalysisApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryAfterSeconds?: number;

  constructor(message: string, status: number, code: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'AnalysisApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function getAuthHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new AnalysisApiError(
        `Server returned HTTP ${response.status} without a JSON error payload.`,
        response.status,
        'HTTP_ERROR'
      );
    }
    throw new AnalysisApiError('Invalid JSON response from server.', response.status, 'INVALID_RESPONSE');
  }

  if (!response.ok) {
    const errObj = payload as { error?: string; code?: string; retryAfterSeconds?: number } | null;
    throw new AnalysisApiError(
      errObj?.error || `Request failed with HTTP ${response.status}.`,
      response.status,
      errObj?.code || 'API_ERROR',
      errObj?.retryAfterSeconds
    );
  }

  return payload as T;
}

export const analysisService = {
  async getServerCapabilities(): Promise<AnalysisServerCapabilities> {
    const res = await fetch('/api/config/analysis', { method: 'GET' });
    return parseJsonOrThrow<AnalysisServerCapabilities>(res);
  },

  async getPlans(): Promise<{ plans: ServerPlanConfig[]; creditCosts: Record<string, number> }> {
    const res = await fetch('/api/plans', { method: 'GET' });
    return parseJsonOrThrow<{ plans: ServerPlanConfig[]; creditCosts: Record<string, number> }>(res);
  },

  async getAccountMe(): Promise<AccountMeResponse> {
    const res = await fetch('/api/account/me', {
      method: 'GET',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<AccountMeResponse>(res);
  },

  async updateServerCapabilities(params: {
    model?: string;
    maxRetries?: number;
    maxRepairRetries?: number;
    maxAccuracyIterations?: number;
    maxFileSizeMb?: number;
    rateLimitMaxRequests?: number;
    rateLimitWindowSeconds?: number;
  }): Promise<AnalysisServerCapabilities> {
    const res = await fetch('/api/config/analysis', {
      method: 'PATCH',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow<AnalysisServerCapabilities>(res);
  },

  async getAdminOverview(): Promise<AdminOverviewResponse> {
    const res = await fetch('/api/admin/overview', {
      method: 'GET',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<AdminOverviewResponse>(res);
  },

  async getAdminUsers(): Promise<{ users: AdminUserListItem[] }> {
    const res = await fetch('/api/admin/users', {
      method: 'GET',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<{ users: AdminUserListItem[] }>(res);
  },

  async updateAdminUser(
    uid: string,
    params: {
      suspended?: boolean;
      planId?: ServerPlanId;
      creditDelta?: number;
      setCreditsBalance?: number;
      reason?: string;
    }
  ): Promise<{ account: ServerUserAccount; subscription: ServerSubscriptionRecord }> {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow<{ account: ServerUserAccount; subscription: ServerSubscriptionRecord }>(res);
  },

  async updateAdminPlan(
    planId: ServerPlanId,
    patch: Partial<Omit<ServerPlanConfig, 'id' | 'updatedAt'>>
  ): Promise<{ plan: ServerPlanConfig; plans: ServerPlanConfig[] }> {
    const res = await fetch(`/api/admin/plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(patch),
    });
    return parseJsonOrThrow<{ plan: ServerPlanConfig; plans: ServerPlanConfig[] }>(res);
  },

  async startAnalysis(params: {
    file: File;
    projectName: string;
    frameworkId: string;
    viewportId: string;
    imageWidth?: number;
    imageHeight?: number;
  }): Promise<{ job: GenerationJob; project: Project; sourceAsset: DesignAsset }> {
    const formData = new FormData();
    formData.append('image', params.file);
    formData.append('projectName', params.projectName);
    formData.append('frameworkId', params.frameworkId);
    formData.append('viewportId', params.viewportId);
    if (params.imageWidth) formData.append('imageWidth', String(params.imageWidth));
    if (params.imageHeight) formData.append('imageHeight', String(params.imageHeight));

    const res = await fetch('/api/analyze?async=true', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: formData,
    });
    return parseJsonOrThrow<{ job: GenerationJob; project: Project; sourceAsset: DesignAsset }>(res);
  },

  async startCodeGeneration(
    projectId: string,
    params: {
      frameworkId: string;
      options: GenerationOptions;
      croppedAssets: CroppedAssetPayload[];
    }
  ): Promise<{ job: GenerationJob }> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/generate?async=true`, {
      method: 'POST',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow<{ job: GenerationJob }>(res);
  },

  async triggerRepair(
    projectId: string,
    diagnostics: BuildDiagnostic[]
  ): Promise<{ job: GenerationJob }> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/repair?async=true`, {
      method: 'POST',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ diagnostics }),
    });
    return parseJsonOrThrow<{ job: GenerationJob }>(res);
  },

  async saveProjectFile(
    projectId: string,
    path: string,
    content: string
  ): Promise<{
    files: ProjectFile[];
    buildResult: SandboxBuildResult;
    versionState: ProjectVersionState;
  }> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/files`, {
      method: 'PUT',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ path, content }),
    });
    return parseJsonOrThrow<{
      files: ProjectFile[];
      buildResult: SandboxBuildResult;
      versionState: ProjectVersionState;
    }>(res);
  },

  async applyAiEdit(
    projectId: string,
    params: {
      instruction: string;
      selectedElement?: SelectedElementContext | null;
    }
  ): Promise<AiEditResponse> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/edit`, {
      method: 'POST',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow<AiEditResponse>(res);
  },

  async undoVersion(projectId: string): Promise<VersionRestoreResponse> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/versions/undo`, {
      method: 'POST',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<VersionRestoreResponse>(res);
  },

  async redoVersion(projectId: string): Promise<VersionRestoreResponse> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/versions/redo`, {
      method: 'POST',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<VersionRestoreResponse>(res);
  },

  async restoreVersion(projectId: string, versionId: string): Promise<VersionRestoreResponse> {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/versions/${encodeURIComponent(versionId)}/restore`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
      }
    );
    return parseJsonOrThrow<VersionRestoreResponse>(res);
  },

  async addProjectPage(
    projectId: string,
    params: { file: File; pageName: string; route: string }
  ): Promise<{ page: ProjectPageItem; pages: ProjectPageItem[] }> {
    const formData = new FormData();
    formData.append('image', params.file);
    formData.append('pageName', params.pageName);
    formData.append('route', params.route);
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/pages`, {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: formData,
    });
    return parseJsonOrThrow<{ page: ProjectPageItem; pages: ProjectPageItem[] }>(res);
  },

  async deleteProjectPage(
    projectId: string,
    pageId: string
  ): Promise<{ pages: ProjectPageItem[] }> {
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/pages/${encodeURIComponent(pageId)}`,
      {
        method: 'DELETE',
        headers: await getAuthHeaders(),
      }
    );
    return parseJsonOrThrow<{ pages: ProjectPageItem[] }>(res);
  },

  async requestAccuracyCritique(
    projectId: string,
    params: {
      capturedPreviewDataUrl: string;
      overallScore: number;
      breakdown: AccuracyBreakdown;
      pixelMetrics: AccuracyPixelMetrics;
      diffRegions: AccuracyDiffRegion[];
    }
  ): Promise<AccuracyCritiqueResponse> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/accuracy/critique`, {
      method: 'POST',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow<AccuracyCritiqueResponse>(res);
  },

  async runAccuracyImprovement(
    projectId: string,
    params: {
      iteration: number;
      capturedPreviewDataUrl: string;
      overallScore: number;
      breakdown: AccuracyBreakdown;
      diffRegions: AccuracyDiffRegion[];
      writtenDifferences: AccuracyWrittenDifference[];
    }
  ): Promise<AccuracyImproveResponse> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/accuracy/improve`, {
      method: 'POST',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(params),
    });
    return parseJsonOrThrow<AccuracyImproveResponse>(res);
  },

  async getJob(jobId: string): Promise<JobBundleResponse> {
    const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<JobBundleResponse>(res);
  },

  async listProjects(): Promise<ProjectListItem[]> {
    const res = await fetch('/api/projects', {
      method: 'GET',
      headers: await getAuthHeaders(),
    });
    const data = await parseJsonOrThrow<{ projects: ProjectListItem[] }>(res);
    return data.projects;
  },

  async getProject(projectId: string): Promise<ProjectBundleResponse> {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'GET',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<ProjectBundleResponse>(res);
  },

  async listUsage(): Promise<UsageListResponse> {
    const res = await fetch('/api/usage', {
      method: 'GET',
      headers: await getAuthHeaders(),
    });
    return parseJsonOrThrow<UsageListResponse>(res);
  },
};
