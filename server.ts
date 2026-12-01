import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  AVAILABLE_GEMINI_MODELS,
  getServerConfig,
  isGeminiConfigured,
  updateServerAnalysisSettings,
} from './server/config.ts';
import { requireAdmin, requireAuth } from './server/middleware/auth.ts';
import { corsAndSecurityHeaders, sanitizePlainText } from './server/middleware/security.ts';
import {
  adminUpdateUser,
  assertUserEntitlement,
  CREDIT_COST_BY_ACTION,
  ensureUserAccount,
  EntitlementError,
  getAdminGlobalStats,
  getAllPlans,
  getUserUsageSummary,
  listAllUsersForAdmin,
  updatePlanConfig,
  type ServerPlanId,
} from './server/services/creditService.ts';
import { validateUploadedImage } from './server/services/imageValidation.ts';
import { checkRateLimit } from './server/services/rateLimit.ts';
import {
  addProjectPage,
  countUserProjects,
  createAnalysisEntities,
  createCodegenOrRepairJob,
  deleteProjectPage,
  getAdminProjectStats,
  getJobBundle,
  getProjectBundle,
  getProjectPages,
  getProjectVersionState,
  listProjectsWithMeta,
  patchProjectFiles,
  recordProjectVersion,
  redoProjectVersion,
  restoreProjectVersion,
  setProjectBuildResult,
  undoProjectVersion,
} from './server/services/jobStore.ts';
import { runDesignAnalysisJob } from './server/services/analyzer.ts';
import {
  runCodeGenerationJob,
  runTargetedRepairJob,
  type CroppedAssetInput,
} from './server/services/codeGenerator.ts';
import {
  runAccuracyImprovementPass,
  runAiWebsiteEdit,
  runGeminiAccuracyCritique,
} from './server/services/aiEditor.ts';
import { analyzeAdditionalPageScreenshot } from './server/services/pageAnalyzer.ts';
import { buildAndValidateProject } from './server/services/bundler.ts';
import type {
  AccuracyBreakdown,
  AccuracyDiffRegion,
  AccuracyPixelMetrics,
  AccuracyWrittenDifference,
  BuildDiagnostic,
  GenerationOptions,
  SelectedElementContext,
} from './src/types/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = getServerConfig();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 1,
  },
});

const VALID_PLAN_IDS: ServerPlanId[] = ['FREE', 'STARTER', 'PRO', 'BUSINESS'];

function getRateLimitKey(req: Request): string {
  if (req.authUser?.uid) return `uid:${req.authUser.uid}`;
  const forwarded = req.header('x-forwarded-for')?.split(',')[0]?.trim();
  return `ip:${forwarded || req.ip || 'unknown'}`;
}

function enforceAiRateLimit(req: Request, res: Response): boolean {
  const currentConfig = getServerConfig();
  const rate = checkRateLimit(
    getRateLimitKey(req),
    currentConfig.rateLimitMaxRequests,
    currentConfig.rateLimitWindowMs
  );
  res.setHeader('X-RateLimit-Limit', String(rate.limit));
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(rate.resetAtMs / 1000)));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      code: 'RATE_LIMITED',
      error: `Rate limit exceeded (${rate.limit} requests per ${Math.round(
        currentConfig.rateLimitWindowMs / 1000
      )}s). Try again in ${rate.retryAfterSeconds}s.`,
      retryAfterSeconds: rate.retryAfterSeconds,
    });
    return false;
  }
  return true;
}

function isValidImageDataUrl(value: unknown, maxChars = 14 * 1024 * 1024): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > maxChars) return false;
  return /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(value);
}

function buildCapabilitiesPayload() {
  const currentConfig = getServerConfig();
  return {
    configured: isGeminiConfigured(),
    model: currentConfig.geminiModel,
    availableModels: AVAILABLE_GEMINI_MODELS,
    maxRetries: currentConfig.maxRetries,
    maxRepairRetries: currentConfig.maxRepairRetries,
    maxAccuracyIterations: currentConfig.maxAccuracyIterations,
    maxFileSizeMb: currentConfig.maxFileSizeMb,
    allowedMimeTypes: currentConfig.allowedMimeTypes,
    creditCosts: CREDIT_COST_BY_ACTION,
    rateLimit: {
      maxRequests: currentConfig.rateLimitMaxRequests,
      windowMs: currentConfig.rateLimitWindowMs,
    },
  };
}

function parseGenerationOptions(raw: unknown): GenerationOptions {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    responsive: typeof obj.responsive === 'boolean' ? obj.responsive : true,
    darkMode: typeof obj.darkMode === 'boolean' ? obj.darkMode : false,
    animations: typeof obj.animations === 'boolean' ? obj.animations : true,
    reusableComponents:
      typeof obj.reusableComponents === 'boolean' ? obj.reusableComponents : true,
    interactions: typeof obj.interactions === 'boolean' ? obj.interactions : true,
    seo: typeof obj.seo === 'boolean' ? obj.seo : true,
  };
}

function isSafeRelativeFilePath(filePath: string): boolean {
  const trimmed = filePath.trim();
  if (!trimmed || trimmed.length > 260) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) return false;
  if (trimmed.includes('..') || trimmed.includes('\0')) return false;
  return true;
}

function assertProjectOwnership(
  req: Request,
  res: Response,
  projectId: string
): ReturnType<typeof getProjectBundle> | null {
  const bundle = getProjectBundle(projectId);
  if (!bundle) {
    res.status(404).json({ code: 'PROJECT_NOT_FOUND', error: 'Project not found in session.' });
    return null;
  }
  const authUser = req.authUser;
  if (!authUser) {
    res.status(401).json({ code: 'UNAUTHENTICATED', error: 'Authentication required.' });
    return null;
  }
  if (bundle.project.ownerId !== authUser.uid && !authUser.isAdmin) {
    res.status(403).json({
      code: 'FORBIDDEN_PROJECT_ACCESS',
      error: 'You do not have permission to access or modify this project.',
    });
    return null;
  }
  return bundle;
}

function handleEntitlementError(res: Response, err: unknown): boolean {
  if (err instanceof EntitlementError) {
    res.status(err.status).json({
      code: err.code,
      error: err.message,
    });
    return true;
  }
  return false;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(corsAndSecurityHeaders);
  app.use(express.json({ limit: '20mb' }));

  // Public non-secret server capabilities for the frontend
  app.get('/api/config/analysis', (_req: Request, res: Response) => {
    res.json(buildCapabilitiesPayload());
  });

  // Public read of configurable plan tiers so pricing/signup/subscription screens stay in sync
  app.get('/api/plans', (_req: Request, res: Response) => {
    res.json({ plans: getAllPlans(), creditCosts: CREDIT_COST_BY_ACTION });
  });

  // Authenticated current user profile, authoritative credits, active subscription, and plan
  app.get('/api/account/me', requireAuth, (req: Request, res: Response) => {
    const authUser = req.authUser!;
    const { account, subscription, plan } = ensureUserAccount({
      uid: authUser.uid,
      email: authUser.email,
      displayName: authUser.displayName,
      photoUrl: authUser.photoUrl,
      isAdmin: authUser.isAdmin,
    });
    const projectCount = countUserProjects(authUser.uid);
    res.json({
      account,
      subscription,
      plan,
      projectCount,
      creditCosts: CREDIT_COST_BY_ACTION,
    });
  });

  // =========================================================================
  // Admin-Only Routes (Server-Side ID Token + Verified Allowlist / Claims)
  // =========================================================================

  app.patch('/api/config/analysis', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        model?: string;
        maxRetries?: number;
        maxRepairRetries?: number;
        maxAccuracyIterations?: number;
        maxFileSizeMb?: number;
        rateLimitMaxRequests?: number;
        rateLimitWindowSeconds?: number;
      };
      updateServerAnalysisSettings({
        geminiModel: typeof body.model === 'string' ? body.model : undefined,
        maxRetries: typeof body.maxRetries === 'number' ? body.maxRetries : undefined,
        maxRepairRetries:
          typeof body.maxRepairRetries === 'number' ? body.maxRepairRetries : undefined,
        maxAccuracyIterations:
          typeof body.maxAccuracyIterations === 'number' ? body.maxAccuracyIterations : undefined,
        maxFileSizeMb: typeof body.maxFileSizeMb === 'number' ? body.maxFileSizeMb : undefined,
        rateLimitMaxRequests:
          typeof body.rateLimitMaxRequests === 'number' ? body.rateLimitMaxRequests : undefined,
        rateLimitWindowSeconds:
          typeof body.rateLimitWindowSeconds === 'number' ? body.rateLimitWindowSeconds : undefined,
      });
      res.json(buildCapabilitiesPayload());
    } catch (err) {
      res.status(400).json({
        code: 'INVALID_SERVER_CONFIG',
        error: err instanceof Error ? err.message : 'Invalid analysis settings.',
      });
    }
  });

  app.get('/api/admin/overview', requireAdmin, (_req: Request, res: Response) => {
    const globalStats = getAdminGlobalStats();
    const projectStats = getAdminProjectStats();
    res.json({
      ...globalStats,
      ...projectStats,
      plans: getAllPlans(),
      capabilities: buildCapabilitiesPayload(),
    });
  });

  app.get('/api/admin/users', requireAdmin, (_req: Request, res: Response) => {
    const projectStats = getAdminProjectStats();
    const users = listAllUsersForAdmin().map((u) => ({
      ...u,
      projectCount: projectStats.projectsByUser[u.uid] ?? 0,
    }));
    res.json({ users });
  });

  app.patch('/api/admin/users/:uid', requireAdmin, (req: Request, res: Response) => {
    try {
      const targetUid = sanitizePlainText(req.params.uid, 128);
      const body = (req.body ?? {}) as {
        suspended?: boolean;
        planId?: ServerPlanId;
        creditDelta?: number;
        setCreditsBalance?: number;
        reason?: string;
      };

      if (body.planId && !VALID_PLAN_IDS.includes(body.planId)) {
        res.status(400).json({ code: 'INVALID_PLAN', error: 'Invalid planId.' });
        return;
      }

      const result = adminUpdateUser({
        uid: targetUid,
        adminUid: req.authUser!.uid,
        suspended: typeof body.suspended === 'boolean' ? body.suspended : undefined,
        planId: body.planId,
        creditDelta: typeof body.creditDelta === 'number' ? body.creditDelta : undefined,
        setCreditsBalance:
          typeof body.setCreditsBalance === 'number' ? body.setCreditsBalance : undefined,
        reason: body.reason ? sanitizePlainText(body.reason, 200) : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        code: 'ADMIN_USER_UPDATE_FAILED',
        error: err instanceof Error ? err.message : 'Failed to update user.',
      });
    }
  });

  app.patch('/api/admin/plans/:planId', requireAdmin, (req: Request, res: Response) => {
    try {
      const planId = req.params.planId.toUpperCase() as ServerPlanId;
      if (!VALID_PLAN_IDS.includes(planId)) {
        res.status(400).json({ code: 'INVALID_PLAN_ID', error: 'Unknown plan ID.' });
        return;
      }
      const updated = updatePlanConfig(planId, req.body ?? {});
      res.json({ plan: updated, plans: getAllPlans() });
    } catch (err) {
      res.status(400).json({
        code: 'ADMIN_PLAN_UPDATE_FAILED',
        error: err instanceof Error ? err.message : 'Failed to update plan configuration.',
      });
    }
  });

  // =========================================================================
  // Authenticated User Project & Gemini Pipeline Routes
  // =========================================================================

  // POST /api/analyze — Phase 2: multimodal screenshot analysis -> DesignSpec
  app.post('/api/analyze', requireAuth, (req: Request, res: Response, next: NextFunction) => {
    const currentConfig = getServerConfig();
    const authUser = req.authUser!;

    if (!isGeminiConfigured()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets (or your local .env) and restart.',
      });
      return;
    }

    if (!enforceAiRateLimit(req, res)) return;

    upload.single('image')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            code: 'FILE_TOO_LARGE',
            error: `Screenshot exceeds the ${currentConfig.maxFileSizeMb} MB upload limit.`,
          });
          return;
        }
        res.status(400).json({
          code: 'UPLOAD_ERROR',
          error: uploadErr instanceof Error ? uploadErr.message : 'Failed to parse image upload.',
        });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({
          code: 'MISSING_IMAGE',
          error:
            'No image file provided. Send a PNG, JPG/JPEG, or WebP screenshot in the "image" field.',
        });
        return;
      }

      const validation = validateUploadedImage(
        file.buffer,
        file.mimetype,
        currentConfig.maxFileSizeBytes
      );

      if (!validation.ok) {
        res.status(400).json({
          code: validation.code,
          error: validation.message,
        });
        return;
      }

      const rawName = sanitizePlainText(req.body?.projectName, 140);
      const projectName =
        rawName ||
        sanitizePlainText(
          file.originalname.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' '),
          140
        ) ||
        'Untitled Analysis';

      const frameworkId =
        sanitizePlainText(req.body?.frameworkId, 64) || 'react-tailwind-ts';
      const viewportId =
        sanitizePlainText(req.body?.viewportId, 64) || 'desktop-1440';

      // Server-side entitlement check: project limit, framework gate, credits balance
      try {
        assertUserEntitlement({
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
          photoUrl: authUser.photoUrl,
          isAdmin: authUser.isAdmin,
          action: 'DESIGN_ANALYSIS',
          frameworkId,
          existingProjectCount: countUserProjects(authUser.uid),
        });
      } catch (err) {
        if (handleEntitlementError(res, err)) return;
        throw err;
      }

      const clientWidth = Number.parseInt(String(req.body?.imageWidth ?? ''), 10);
      const clientHeight = Number.parseInt(String(req.body?.imageHeight ?? ''), 10);
      const widthPx =
        validation.info.widthPx ??
        (Number.isFinite(clientWidth) && clientWidth > 0 ? clientWidth : 1440);
      const heightPx =
        validation.info.heightPx ??
        (Number.isFinite(clientHeight) && clientHeight > 0 ? clientHeight : 900);

      const { project, asset, job } = createAnalysisEntities({
        projectName,
        frameworkId,
        viewportId,
        model: currentConfig.geminiModel,
        maxRetries: currentConfig.maxRetries,
        fileName: sanitizePlainText(file.originalname, 200) || 'screenshot.png',
        mimeType: validation.info.mimeType,
        sizeBytes: validation.info.sizeBytes,
        widthPx,
        heightPx,
        buffer: file.buffer,
        userId: authUser.uid,
      });

      const isAsync = req.query.async === 'true' || req.header('x-async-job') === 'true';

      const jobPromise = runDesignAnalysisJob({
        jobId: job.id,
        projectId: project.id,
        sourceAssetId: asset.id,
        imageBuffer: file.buffer,
        mimeType: validation.info.mimeType,
        imageWidthPx: widthPx,
        imageHeightPx: heightPx,
        frameworkId,
      });

      if (isAsync) {
        jobPromise.catch((err) => {
          console.error('[PixelForge Analysis] Unhandled background job failure:', err);
        });
        res.status(202).json({ job, project, sourceAsset: asset });
        return;
      }

      try {
        await jobPromise;
        const bundle = getJobBundle(job.id);
        if (!bundle) {
          res.status(500).json({ code: 'JOB_LOST', error: 'Analysis job state lost.' });
          return;
        }
        if (bundle.job.status === 'FAILED') {
          res.status(502).json({
            code: bundle.job.errorCode ?? 'ANALYSIS_FAILED',
            error: bundle.job.errorMessage ?? 'Gemini analysis failed.',
            job: bundle.job,
            project: bundle.project,
          });
          return;
        }
        res.status(200).json(bundle);
      } catch (err) {
        next(err);
      }
    });
  });

  // POST /api/projects/:id/generate — Phase 3: multi-file code generation + build validation + auto-repair
  app.post(
    '/api/projects/:id/generate',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      const currentConfig = getServerConfig();
      const authUser = req.authUser!;

      if (!isGeminiConfigured()) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error:
            'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      if (!enforceAiRateLimit(req, res)) return;

      const projectId = req.params.id;
      const bundle = assertProjectOwnership(req, res, projectId);
      if (!bundle) return;

      if (!bundle.designSpec) {
        res.status(400).json({
          code: 'MISSING_DESIGN_SPEC',
          error: 'Run Design Analysis before generating website code.',
        });
        return;
      }

      const body = (req.body ?? {}) as {
        frameworkId?: string;
        options?: unknown;
        croppedAssets?: CroppedAssetInput[];
      };

      const frameworkId =
        sanitizePlainText(body.frameworkId, 64) || bundle.project.frameworkId;

      try {
        assertUserEntitlement({
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
          photoUrl: authUser.photoUrl,
          isAdmin: authUser.isAdmin,
          action: 'CODE_GENERATION',
          frameworkId,
        });
      } catch (err) {
        if (handleEntitlementError(res, err)) return;
        throw err;
      }

      const options = parseGenerationOptions(body.options);
      const croppedAssets = Array.isArray(body.croppedAssets)
        ? body.croppedAssets
            .slice(0, 30)
            .filter(
              (a): a is CroppedAssetInput =>
                typeof a === 'object' &&
                a !== null &&
                typeof a.id === 'string' &&
                typeof a.name === 'string' &&
                isValidImageDataUrl(a.dataUrl, 4 * 1024 * 1024)
            )
            .map((a) => ({
              ...a,
              id: sanitizePlainText(a.id, 80),
              name: sanitizePlainText(a.name, 120),
              altText: sanitizePlainText(a.altText, 200),
            }))
        : [];

      const job = createCodegenOrRepairJob({
        projectId,
        kind: 'CODE_GENERATION',
        frameworkId,
        model: currentConfig.geminiModel,
        maxRetries: currentConfig.maxRetries,
        maxRepairRetries: currentConfig.maxRepairRetries,
        userId: authUser.uid,
        options,
      });

      if (!job) {
        res.status(500).json({ code: 'JOB_CREATE_FAILED', error: 'Could not initialize codegen job.' });
        return;
      }

      const isAsync = req.query.async === 'true' || req.header('x-async-job') === 'true';
      const promise = runCodeGenerationJob({
        jobId: job.id,
        projectId,
        frameworkId,
        options,
        croppedAssets,
      });

      if (isAsync) {
        promise.catch((err) => {
          console.error('[PixelForge Codegen] Unhandled background job failure:', err);
        });
        res.status(202).json({ job });
        return;
      }

      try {
        await promise;
        const resultBundle = getJobBundle(job.id);
        res.status(resultBundle?.job.status === 'FAILED' ? 502 : 200).json(resultBundle);
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/projects/:id/repair — Phase 3: targeted Gemini auto-repair on affected files only
  app.post(
    '/api/projects/:id/repair',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      const currentConfig = getServerConfig();
      const authUser = req.authUser!;

      if (!isGeminiConfigured()) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      if (!enforceAiRateLimit(req, res)) return;

      const projectId = req.params.id;
      const bundle = assertProjectOwnership(req, res, projectId);
      if (!bundle) return;

      try {
        assertUserEntitlement({
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
          photoUrl: authUser.photoUrl,
          isAdmin: authUser.isAdmin,
          action: 'CODE_REPAIR',
        });
      } catch (err) {
        if (handleEntitlementError(res, err)) return;
        throw err;
      }

      const body = (req.body ?? {}) as { diagnostics?: BuildDiagnostic[] };
      const rawDiagnostics =
        Array.isArray(body.diagnostics) && body.diagnostics.length > 0
          ? body.diagnostics
          : bundle.buildResult?.diagnostics ?? [];
      const diagnostics = rawDiagnostics.slice(0, 50);

      if (diagnostics.length === 0) {
        res.status(400).json({
          code: 'NO_DIAGNOSTICS',
          error: 'No build or runtime errors were provided to repair.',
        });
        return;
      }

      const job = createCodegenOrRepairJob({
        projectId,
        kind: 'CODE_REPAIR',
        frameworkId: bundle.project.frameworkId,
        model: currentConfig.geminiModel,
        maxRetries: currentConfig.maxRetries,
        maxRepairRetries: currentConfig.maxRepairRetries,
        userId: authUser.uid,
      });

      if (!job) {
        res.status(500).json({ code: 'JOB_CREATE_FAILED', error: 'Could not initialize repair job.' });
        return;
      }

      const isAsync = req.query.async === 'true' || req.header('x-async-job') === 'true';
      const promise = runTargetedRepairJob({
        jobId: job.id,
        projectId,
        diagnostics,
      });

      if (isAsync) {
        promise.catch((err) => {
          console.error('[PixelForge Repair] Unhandled background job failure:', err);
        });
        res.status(202).json({ job });
        return;
      }

      try {
        await promise;
        const resultBundle = getJobBundle(job.id);
        res.status(resultBundle?.job.status === 'FAILED' ? 502 : 200).json(resultBundle);
      } catch (err) {
        next(err);
      }
    }
  );

  // PUT /api/projects/:id/files — Save edited file in VFS, record Version Snapshot, and rebuild sandbox preview
  app.put(
    '/api/projects/:id/files',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const projectId = req.params.id;
        const bundle = assertProjectOwnership(req, res, projectId);
        if (!bundle) return;

        if (!bundle.entryFile) {
          res.status(404).json({ code: 'PROJECT_FILES_NOT_FOUND', error: 'Project files not found.' });
          return;
        }

        const body = (req.body ?? {}) as { path?: string; content?: string };
        if (typeof body.path !== 'string' || typeof body.content !== 'string') {
          res.status(400).json({
            code: 'INVALID_FILE_UPDATE',
            error: 'Both "path" and "content" strings are required.',
          });
          return;
        }

        if (!isSafeRelativeFilePath(body.path)) {
          res.status(400).json({
            code: 'INVALID_FILE_PATH',
            error: 'File path must be a relative path without directory traversal.',
          });
          return;
        }

        if (body.content.length > 512 * 1024) {
          res.status(413).json({
            code: 'FILE_CONTENT_TOO_LARGE',
            error: 'Single source file cannot exceed 512 KB.',
          });
          return;
        }

        const updatedFiles = patchProjectFiles(projectId, [
          { path: body.path.trim(), content: body.content },
        ]);
        const googleFonts = bundle.designSpec
          ? Array.from(
              new Set(bundle.designSpec.typographyTokens.map((t) => t.googleFontMatch).filter(Boolean))
            )
          : [];

        const buildResult = await buildAndValidateProject({
          files: updatedFiles,
          frameworkId: bundle.project.frameworkId,
          entryFile: bundle.entryFile,
          googleFonts,
        });
        setProjectBuildResult(projectId, buildResult);

        recordProjectVersion({
          projectId,
          source: 'MANUAL_EDIT',
          label: `Edited ${body.path.trim()}`,
          summary: `Manual edit saved to ${body.path.trim()}.`,
          changedPaths: [body.path.trim()],
          files: updatedFiles,
          entryFile: bundle.entryFile,
          dependencies: bundle.dependencies,
        });

        res.json({
          files: updatedFiles,
          buildResult,
          versionState: getProjectVersionState(projectId),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/projects/:id/edit — Phase 4: AI Website Editor (chat + optional Select Element to Edit)
  app.post('/api/projects/:id/edit', requireAuth, async (req: Request, res: Response) => {
    const authUser = req.authUser!;
    const currentConfig = getServerConfig();

    if (!isGeminiConfigured()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    if (!enforceAiRateLimit(req, res)) return;

    const bundle = assertProjectOwnership(req, res, req.params.id);
    if (!bundle) return;

    try {
      assertUserEntitlement({
        uid: authUser.uid,
        email: authUser.email,
        displayName: authUser.displayName,
        photoUrl: authUser.photoUrl,
        isAdmin: authUser.isAdmin,
        action: 'AI_EDIT',
      });
    } catch (err) {
      if (handleEntitlementError(res, err)) return;
      throw err;
    }

    const body = (req.body ?? {}) as {
      instruction?: string;
      selectedElement?: SelectedElementContext | null;
    };
    const instruction = sanitizePlainText(body.instruction, 1500);
    if (!instruction) {
      res.status(400).json({
        code: 'EMPTY_INSTRUCTION',
        error: 'Please enter an edit instruction.',
      });
      return;
    }

    try {
      const result = await runAiWebsiteEdit({
        projectId: req.params.id,
        instruction,
        selectedElement: body.selectedElement ?? null,
        userId: authUser.uid,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        code: 'AI_EDIT_FAILED',
        error: err instanceof Error ? err.message : 'AI edit failed.',
      });
    }
  });

  // Helper to rebuild sandbox after Undo / Redo / Restore
  async function rebuildForVersionRestore(
    projectId: string,
    restored: NonNullable<ReturnType<typeof undoProjectVersion>>
  ) {
    const bundle = getProjectBundle(projectId);
    const googleFonts = bundle?.designSpec
      ? Array.from(
          new Set(bundle.designSpec.typographyTokens.map((t) => t.googleFontMatch).filter(Boolean))
        )
      : [];
    const buildResult = await buildAndValidateProject({
      files: restored.files,
      frameworkId: bundle?.project.frameworkId ?? 'react-tailwind-ts',
      entryFile: restored.entryFile,
      googleFonts,
    });
    setProjectBuildResult(projectId, buildResult);
    return {
      files: restored.files,
      entryFile: restored.entryFile,
      dependencies: restored.dependencies,
      buildResult,
      versionState: restored.versionState,
      activeVersion: restored.activeVersion,
    };
  }

  // POST /api/projects/:id/versions/undo — Phase 4: Undo to previous version snapshot
  app.post(
    '/api/projects/:id/versions/undo',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!assertProjectOwnership(req, res, req.params.id)) return;
        const restored = undoProjectVersion(req.params.id);
        if (!restored) {
          res.status(400).json({ code: 'CANNOT_UNDO', error: 'Nothing to undo.' });
          return;
        }
        res.json(await rebuildForVersionRestore(req.params.id, restored));
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/projects/:id/versions/redo — Phase 4: Redo to next version snapshot
  app.post(
    '/api/projects/:id/versions/redo',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!assertProjectOwnership(req, res, req.params.id)) return;
        const restored = redoProjectVersion(req.params.id);
        if (!restored) {
          res.status(400).json({ code: 'CANNOT_REDO', error: 'Nothing to redo.' });
          return;
        }
        res.json(await rebuildForVersionRestore(req.params.id, restored));
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/projects/:id/versions/:versionId/restore — Phase 4: Restore specific snapshot
  app.post(
    '/api/projects/:id/versions/:versionId/restore',
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!assertProjectOwnership(req, res, req.params.id)) return;
        const restored = restoreProjectVersion(req.params.id, req.params.versionId);
        if (!restored) {
          res.status(404).json({ code: 'VERSION_NOT_FOUND', error: 'Version snapshot not found.' });
          return;
        }
        res.json(await rebuildForVersionRestore(req.params.id, restored));
      } catch (err) {
        next(err);
      }
    }
  );

  // POST /api/projects/:id/pages — Phase 4: Add & analyze an additional page screenshot
  app.post('/api/projects/:id/pages', requireAuth, (req: Request, res: Response) => {
    const currentConfig = getServerConfig();
    const authUser = req.authUser!;

    if (!isGeminiConfigured()) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    if (!enforceAiRateLimit(req, res)) return;

    const projectId = req.params.id;
    const bundle = assertProjectOwnership(req, res, projectId);
    if (!bundle) return;

    try {
      assertUserEntitlement({
        uid: authUser.uid,
        email: authUser.email,
        displayName: authUser.displayName,
        photoUrl: authUser.photoUrl,
        isAdmin: authUser.isAdmin,
        action: 'MULTI_PAGE_ADD',
      });
    } catch (err) {
      if (handleEntitlementError(res, err)) return;
      throw err;
    }

    upload.single('image')(req, res, async (uploadErr: unknown) => {
      if (uploadErr || !req.file) {
        res.status(400).json({
          code: 'UPLOAD_ERROR',
          error:
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Please upload a PNG, JPG/JPEG, or WebP screenshot for this page.',
        });
        return;
      }

      const validation = validateUploadedImage(
        req.file.buffer,
        req.file.mimetype,
        currentConfig.maxFileSizeBytes
      );
      if (!validation.ok) {
        res.status(400).json({ code: validation.code, error: validation.message });
        return;
      }

      const rawPageName = sanitizePlainText(req.body?.pageName, 64);
      const pageName = rawPageName || 'Page';
      const rawRoute = sanitizePlainText(req.body?.route, 120);
      const slug =
        pageName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'page';
      const route = rawRoute || (slug === 'home' ? '/' : `/${slug}`);

      const widthPx = validation.info.widthPx ?? 1440;
      const heightPx = validation.info.heightPx ?? 900;

      const pageItem = addProjectPage({
        projectId,
        name: pageName,
        route,
        fileName: sanitizePlainText(req.file.originalname, 200) || 'page.png',
        mimeType: validation.info.mimeType,
        buffer: req.file.buffer,
        widthPx,
        heightPx,
      });

      try {
        await analyzeAdditionalPageScreenshot({
          projectId,
          pageId: pageItem.id,
          pageName,
          frameworkId: bundle.project.frameworkId,
          buffer: req.file.buffer,
          mimeType: validation.info.mimeType,
          widthPx,
          heightPx,
          userId: authUser.uid,
        });
        res.status(201).json({
          page: getProjectPages(projectId).find((p) => p.id === pageItem.id) ?? pageItem,
          pages: getProjectPages(projectId),
        });
      } catch (err) {
        res.status(502).json({
          code: 'PAGE_ANALYSIS_FAILED',
          error: err instanceof Error ? err.message : 'Failed to analyze page screenshot.',
          pages: getProjectPages(projectId),
        });
      }
    });
  });

  // DELETE /api/projects/:id/pages/:pageId — Remove a secondary page from the project
  app.delete('/api/projects/:id/pages/:pageId', requireAuth, (req: Request, res: Response) => {
    if (!assertProjectOwnership(req, res, req.params.id)) return;
    const ok = deleteProjectPage(req.params.id, req.params.pageId);
    if (!ok) {
      res.status(400).json({
        code: 'CANNOT_DELETE_PAGE',
        error: 'Page not found or cannot delete the primary Home page.',
      });
      return;
    }
    res.json({ pages: getProjectPages(req.params.id) });
  });

  // POST /api/projects/:id/accuracy/critique — Phase 4: Optional Gemini multimodal visual diff critique
  app.post(
    '/api/projects/:id/accuracy/critique',
    requireAuth,
    async (req: Request, res: Response) => {
      const authUser = req.authUser!;
      if (!isGeminiConfigured()) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      if (!enforceAiRateLimit(req, res)) return;

      if (!assertProjectOwnership(req, res, req.params.id)) return;

      try {
        assertUserEntitlement({
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
          photoUrl: authUser.photoUrl,
          isAdmin: authUser.isAdmin,
          action: 'ACCURACY_CRITIQUE',
        });
      } catch (err) {
        if (handleEntitlementError(res, err)) return;
        throw err;
      }

      const body = (req.body ?? {}) as {
        capturedPreviewDataUrl?: string;
        overallScore?: number;
        breakdown?: AccuracyBreakdown;
        pixelMetrics?: AccuracyPixelMetrics;
        diffRegions?: AccuracyDiffRegion[];
      };

      if (
        !isValidImageDataUrl(body.capturedPreviewDataUrl) ||
        !body.breakdown ||
        !body.pixelMetrics
      ) {
        res.status(400).json({
          code: 'INVALID_ACCURACY_PAYLOAD',
          error: 'A valid base64 image data URL and computed pixel metrics are required.',
        });
        return;
      }

      try {
        const critique = await runGeminiAccuracyCritique({
          projectId: req.params.id,
          capturedPreviewDataUrl: body.capturedPreviewDataUrl,
          overallScore: Number(body.overallScore ?? 0),
          breakdown: body.breakdown,
          pixelMetrics: body.pixelMetrics,
          diffRegions: Array.isArray(body.diffRegions) ? body.diffRegions : [],
          userId: authUser.uid,
        });
        res.json(critique);
      } catch (err) {
        res.status(502).json({
          code: 'CRITIQUE_FAILED',
          error: err instanceof Error ? err.message : 'Gemini visual critique failed.',
        });
      }
    }
  );

  // POST /api/projects/:id/accuracy/improve — Phase 4: Apply targeted visual accuracy refinement patch
  app.post(
    '/api/projects/:id/accuracy/improve',
    requireAuth,
    async (req: Request, res: Response) => {
      const authUser = req.authUser!;
      if (!isGeminiConfigured()) {
        res.status(503).json({
          code: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      if (!enforceAiRateLimit(req, res)) return;

      if (!assertProjectOwnership(req, res, req.params.id)) return;

      try {
        assertUserEntitlement({
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
          photoUrl: authUser.photoUrl,
          isAdmin: authUser.isAdmin,
          action: 'ACCURACY_IMPROVEMENT',
        });
      } catch (err) {
        if (handleEntitlementError(res, err)) return;
        throw err;
      }

      const body = (req.body ?? {}) as {
        iteration?: number;
        capturedPreviewDataUrl?: string;
        overallScore?: number;
        breakdown?: AccuracyBreakdown;
        diffRegions?: AccuracyDiffRegion[];
        writtenDifferences?: AccuracyWrittenDifference[];
      };

      if (!isValidImageDataUrl(body.capturedPreviewDataUrl) || !body.breakdown) {
        res.status(400).json({
          code: 'INVALID_IMPROVE_PAYLOAD',
          error: 'A valid base64 image data URL and accuracy breakdown are required.',
        });
        return;
      }

      try {
        const result = await runAccuracyImprovementPass({
          projectId: req.params.id,
          iteration: Math.max(1, Number(body.iteration ?? 1)),
          capturedPreviewDataUrl: body.capturedPreviewDataUrl,
          overallScore: Number(body.overallScore ?? 0),
          breakdown: body.breakdown,
          diffRegions: Array.isArray(body.diffRegions) ? body.diffRegions : [],
          writtenDifferences: Array.isArray(body.writtenDifferences) ? body.writtenDifferences : [],
          userId: authUser.uid,
        });
        res.json(result);
      } catch (err) {
        res.status(502).json({
          code: 'ACCURACY_IMPROVE_FAILED',
          error: err instanceof Error ? err.message : 'Design accuracy improvement pass failed.',
        });
      }
    }
  );

  // Poll job status & results (ownership checked)
  app.get('/api/jobs/:id', requireAuth, (req: Request, res: Response) => {
    const bundle = getJobBundle(req.params.id);
    if (!bundle) {
      res.status(404).json({ code: 'JOB_NOT_FOUND', error: 'Generation job not found.' });
      return;
    }
    const authUser = req.authUser!;
    if (bundle.job.userId !== authUser.uid && !authUser.isAdmin) {
      res.status(403).json({
        code: 'FORBIDDEN_JOB_ACCESS',
        error: 'You do not have permission to view this job.',
      });
      return;
    }
    res.json(bundle);
  });

  // List projects strictly owned by the authenticated user
  app.get('/api/projects', requireAuth, (req: Request, res: Response) => {
    const authUser = req.authUser!;
    res.json({ projects: listProjectsWithMeta(authUser.uid) });
  });

  // Get single project with ownership verification
  app.get('/api/projects/:id', requireAuth, (req: Request, res: Response) => {
    const bundle = assertProjectOwnership(req, res, req.params.id);
    if (!bundle) return;
    res.json(bundle);
  });

  // Authenticated user's real token usage, credits consumed, and estimated AI cost ledger
  app.get('/api/usage', requireAuth, (req: Request, res: Response) => {
    const authUser = req.authUser!;
    const { account, subscription, plan } = ensureUserAccount({
      uid: authUser.uid,
      email: authUser.email,
      displayName: authUser.displayName,
      photoUrl: authUser.photoUrl,
      isAdmin: authUser.isAdmin,
    });
    const usage = getUserUsageSummary(authUser.uid);
    res.json({
      ...usage,
      account,
      subscription,
      plan,
      creditCosts: CREDIT_COST_BY_ACTION,
    });
  });

  // Error fallback for /api routes
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[PixelForge API Error]', err);
    res.status(500).json({
      code: 'INTERNAL_SERVER_ERROR',
      error: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  });

  // Frontend serving: Vite dev middleware in development, static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.info(
      `[PixelForge Server] Listening on http://0.0.0.0:${config.port} (model=${config.geminiModel}, geminiKeyConfigured=${isGeminiConfigured()})`
    );
  });
}

createServer().catch((err) => {
  console.error('[PixelForge Server] Failed to start:', err);
  process.exit(1);
});
