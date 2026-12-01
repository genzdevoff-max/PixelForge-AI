import { ThinkingLevel, type GenerateContentResponse } from '@google/genai';
import type {
  BuildDiagnostic,
  GenerationOptions,
  GenerationStatus,
  ProjectFile,
  TokenUsageMetrics,
} from '../../src/types/index.ts';
import { estimateTokenCostUsd, getServerConfig } from '../config.ts';
import { getGeminiClient } from '../gemini/client.ts';
import {
  buildCodeGenerationPrompt,
  buildTargetedRepairPrompt,
  CODEGEN_SYSTEM_INSTRUCTION,
  getFrameworkLayoutSpec,
  type CroppedAssetReference,
} from '../gemini/codegenPrompt.ts';
import {
  buildCombinedGoogleFontsCssUrl,
  buildGoogleFontsLinkTag,
  buildGoogleFontSpecs,
} from '../gemini/fontHelpers.ts';
import {
  generateContentWithResilience,
} from '../gemini/retry.ts';
import {
  GENERATED_PROJECT_RESPONSE_SCHEMA,
  GeneratedProjectPayloadSchema,
  REPAIR_PATCH_RESPONSE_SCHEMA,
  RepairPatchPayloadSchema,
} from '../gemini/codegenSchema.ts';
import { buildAndValidateProject } from './bundler.ts';
import {
  appendJobStage,
  completeCodegenJob,
  failAnalysisJob,
  getProjectBundle,
  getProjectPagesWithBinaries,
  getStoredDesignSpecForProject,
  getStoredScreenshotBinary,
  patchProjectFiles,
  recordProjectVersion,
  saveProjectFiles,
  setProjectBuildResult,
} from './jobStore.ts';

export interface CroppedAssetInput {
  id: string;
  name: string;
  altText: string;
  dataUrl: string;
  widthPx?: number;
  heightPx?: number;
}

function supportsThinkingLevel(model: string): boolean {
  return model.startsWith('gemini-4-') || model.startsWith('gemini-3');
}

function extractReadableError(error: unknown, model: string): { code: string; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  let readable = raw;
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string };
      readable = parsed?.error?.message || parsed?.message || raw;
    } catch {
      // keep raw
    }
  }
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;

  if (status === 401 || raw.includes('API_KEY_INVALID') || raw.includes('GEMINI_API_KEY')) {
    return {
      code: 'API_KEY_INVALID',
      message: 'Gemini rejected the API key. Verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (status === 403 || raw.includes('PERMISSION_DENIED')) {
    return {
      code: 'PERMISSION_DENIED',
      message: `Permission denied for model "${model}". Check GEMINI_API_KEY permissions.`,
    };
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: 'Gemini API quota or rate limit exceeded (HTTP 429). Wait briefly or check billing.',
    };
  }
  if (status === 503 || raw.includes('UNAVAILABLE')) {
    return {
      code: 'SERVICE_UNAVAILABLE',
      message: `Gemini model "${model}" is temporarily experiencing high demand (HTTP 503): ${readable}`,
    };
  }
  return { code: 'CODEGEN_ERROR', message: readable || 'Gemini code generation failed.' };
}

function stripFences(raw: string): string {
  const t = raw.trim();
  if (t.startsWith('```')) {
    return t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return t;
}

function sanitizeFileSlug(name: string, index: number): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `${base || `asset-${index + 1}`}.png`;
}

function selectAffectedFiles(
  allFiles: ProjectFile[],
  diagnostics: BuildDiagnostic[],
  entryFile: string
): Array<{ path: string; content: string }> {
  const nonAssetFiles = allFiles.filter((f) => f.kind !== 'ASSET');
  const affectedPaths = new Set<string>();

  for (const diag of diagnostics) {
    if (diag.filePath) {
      const clean = diag.filePath.replace(/^\/+/, '').replace(/^\.\//, '');
      const exact = nonAssetFiles.find(
        (f) => f.path === clean || f.path.endsWith(`/${clean}`) || f.fileName === clean
      );
      if (exact) affectedPaths.add(exact.path);
    }

    // Also inspect error message for any referenced project file paths
    for (const f of nonAssetFiles) {
      if (diag.message.includes(f.path) || diag.message.includes(f.fileName)) {
        affectedPaths.add(f.path);
      }
    }
  }

  // If errors had no explicit file attribution (e.g. generic runtime console error), include entryFile
  if (affectedPaths.size === 0) {
    const entry = nonAssetFiles.find((f) => f.path === entryFile) ?? nonAssetFiles[0];
    if (entry) affectedPaths.add(entry.path);
  }

  return nonAssetFiles
    .filter((f) => affectedPaths.has(f.path))
    .map((f) => ({ path: f.path, content: f.content }));
}

async function callGeminiWithRetry(
  jobId: string,
  model: string,
  params: Parameters<ReturnType<typeof getGeminiClient>['models']['generateContent']>[0]
): Promise<GenerateContentResponse> {
  const ai = getGeminiClient();
  const { response } = await generateContentWithResilience({
    ai,
    primaryModel: model,
    contents: params.contents,
    config: params.config,
    useLowThinking: true,
    label: 'codegen',
    onStatus: (message) => {
      appendJobStage(jobId, 'SYNTHESIZING_CODE' as GenerationStatus, 35, message);
    },
  });
  return response;
}

export async function runCodeGenerationJob(params: {
  jobId: string;
  projectId: string;
  frameworkId: string;
  options: GenerationOptions;
  croppedAssets: CroppedAssetInput[];
}): Promise<void> {
  const config = getServerConfig();
  const model = config.geminiModel;
  const spec = getStoredDesignSpecForProject(params.projectId);
  const screenshot = getStoredScreenshotBinary(params.projectId);

  if (!spec || !screenshot) {
    failAnalysisJob({
      jobId: params.jobId,
      errorCode: 'MISSING_DESIGN_SPEC',
      errorMessage: 'Project is missing its DesignSpec or source screenshot. Run Design Analysis first.',
      tokenUsage: null,
    });
    return;
  }

  let totalPrompt = 0;
  let totalOutput = 0;
  let totalThought = 0;
  let totalTokens = 0;

  const trackUsage = (resp: GenerateContentResponse): TokenUsageMetrics => {
    const u = resp.usageMetadata;
    const p = u?.promptTokenCount ?? 0;
    const o = u?.candidatesTokenCount ?? 0;
    const th = u?.thoughtsTokenCount ?? 0;
    const tot = u?.totalTokenCount ?? p + o + th;
    totalPrompt += p;
    totalOutput += o;
    totalThought += th;
    totalTokens += tot;

    const metrics: TokenUsageMetrics = {
      model,
      promptTokens: totalPrompt,
      outputTokens: totalOutput,
      thoughtTokens: totalThought,
      totalTokens,
      estimatedCostUsd: estimateTokenCostUsd(model, totalPrompt, totalOutput, totalThought),
    };
    console.info(
      `[PixelForge Codegen Tokens] job=${params.jobId} model=${model} +${tot} total=${totalTokens} estCostUsd=$${metrics.estimatedCostUsd.toFixed(6)}`
    );
    return metrics;
  };

  const layout = getFrameworkLayoutSpec(params.frameworkId);
  const usedNames = new Set<string>();
  const assetRefs: CroppedAssetReference[] = [];
  const assetVfsFiles: Array<{ path: string; content: string }> = [];

  params.croppedAssets.forEach((asset, idx) => {
    if (!asset.dataUrl || !asset.dataUrl.startsWith('data:image/')) return;
    let fileName = sanitizeFileSlug(asset.name, idx);
    while (usedNames.has(fileName)) {
      fileName = `${idx + 1}-${fileName}`;
    }
    usedNames.add(fileName);
    const vfsPath = `${layout.assetDir}/${fileName}`;
    const publicRefPath =
      params.frameworkId === 'nextjs-app-router' ? `/assets/${fileName}` : vfsPath;
    assetRefs.push({
      id: asset.id,
      name: asset.name,
      path: publicRefPath,
      altText: asset.altText,
      widthPx: asset.widthPx,
      heightPx: asset.heightPx,
    });
    assetVfsFiles.push({ path: vfsPath, content: asset.dataUrl });
  });

  const allPageRecords = getProjectPagesWithBinaries(params.projectId);
  const additionalReadyPages = allPageRecords.filter(
    (p) => !p.item.isPrimary && p.item.status === 'READY' && p.item.designSpec !== null
  );
  const isMultiPage = additionalReadyPages.length > 0;

  const allTypographyTokens = [
    ...spec.typographyTokens,
    ...additionalReadyPages.flatMap((p) => p.item.designSpec?.typographyTokens ?? []),
  ];
  const googleFontSpecs =
    spec.googleFonts && spec.googleFonts.length > 0 && additionalReadyPages.length === 0
      ? spec.googleFonts
      : buildGoogleFontSpecs(allTypographyTokens);
  const combinedFontsCssUrl = buildCombinedGoogleFontsCssUrl(googleFontSpecs);
  const googleFontsLinkTag = buildGoogleFontsLinkTag(googleFontSpecs);

  appendJobStage(
    params.jobId,
    'SYNTHESIZING_CODE' as GenerationStatus,
    25,
    isMultiPage
      ? `Generating multi-page ${layout.label} website (${1 + additionalReadyPages.length} pages) with Gemini (${model}).`
      : `Generating multi-file ${layout.label} codebase with Gemini (${model}) from DesignSpec and screenshot.`,
    { startedAt: new Date().toISOString(), attempts: 1 }
  );

  const imageParts = [
    {
      inlineData: {
        mimeType: screenshot.mimeType,
        data: screenshot.buffer.toString('base64'),
      },
    },
    ...additionalReadyPages.map((p) => ({
      inlineData: {
        mimeType: p.mimeType,
        data: p.buffer.toString('base64'),
      },
    })),
  ];

  let promptText = buildCodeGenerationPrompt({
    designSpec: spec,
    frameworkId: params.frameworkId,
    options: params.options,
    croppedAssets: assetRefs,
    additionalPages: additionalReadyPages.map((p) => ({
      name: p.item.name,
      route: p.item.route,
      designSpec: p.item.designSpec!,
    })),
  });

  const maxSchemaAttempts = 1 + config.maxRetries;
  let generatedPayload: {
    files: Array<{ path: string; content: string }>;
    dependencies: Record<string, string>;
    entryFile: string;
    notes: string;
  } | null = null;
  let latestMetrics: TokenUsageMetrics | null = null;

  for (let attempt = 1; attempt <= maxSchemaAttempts; attempt += 1) {
    if (attempt > 1) {
      appendJobStage(
        params.jobId,
        'SYNTHESIZING_CODE' as GenerationStatus,
        35,
        `Schema retry ${attempt - 1}/${config.maxRetries} for structured code output.`,
        { attempts: attempt }
      );
    }

    let response: GenerateContentResponse;
    try {
      response = await callGeminiWithRetry(params.jobId, model, {
        model,
        contents: { parts: [...imageParts, { text: promptText }] },
        config: {
          systemInstruction: CODEGEN_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: GENERATED_PROJECT_RESPONSE_SCHEMA,
          ...(supportsThinkingLevel(model)
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
    } catch (err) {
      const classified = extractReadableError(err, model);
      failAnalysisJob({
        jobId: params.jobId,
        errorCode: classified.code,
        errorMessage: classified.message,
        tokenUsage: latestMetrics,
      });
      return;
    }

    latestMetrics = trackUsage(response);
    const raw = stripFences(response.text ?? '');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (parseErr) {
      const msg = parseErr instanceof Error ? parseErr.message : 'Invalid JSON';
      if (attempt < maxSchemaAttempts) {
        promptText = `Previous output was invalid JSON (${msg}). Return strictly valid JSON conforming to the responseSchema.\n\n${promptText}`;
        continue;
      }
      failAnalysisJob({
        jobId: params.jobId,
        errorCode: 'INVALID_CODEGEN_JSON',
        errorMessage: `Generated code response could not be parsed as JSON: ${msg}`,
        tokenUsage: latestMetrics,
      });
      return;
    }

    const validated = GeneratedProjectPayloadSchema.safeParse(parsed);
    if (!validated.success) {
      const issues = validated.error.issues
        .slice(0, 8)
        .map((i) => `- ${i.path.join('.') || 'root'}: ${i.message}`)
        .join('\n');
      if (attempt < maxSchemaAttempts) {
        promptText = `Previous output failed schema validation:\n${issues}\n\nFix these fields and return valid JSON.\n\n${promptText}`;
        continue;
      }
      failAnalysisJob({
        jobId: params.jobId,
        errorCode: 'CODEGEN_SCHEMA_FAILED',
        errorMessage: `Generated project JSON failed validation:\n${issues}`,
        tokenUsage: latestMetrics,
      });
      return;
    }

    const depsRecord: Record<string, string> = {};
    for (const dep of validated.data.dependencies) {
      depsRecord[dep.name] = dep.version;
    }

    generatedPayload = {
      files: validated.data.files,
      dependencies: depsRecord,
      entryFile: validated.data.entryFile,
      notes: validated.data.notes,
    };
    break;
  }

  if (!generatedPayload || !latestMetrics) {
    failAnalysisJob({
      jobId: params.jobId,
      errorCode: 'CODEGEN_EMPTY',
      errorMessage: 'Code generation did not produce a valid file set.',
      tokenUsage: latestMetrics,
    });
    return;
  }

  // Merge generated source files + saved cropped binary assets (assets never overwritten by text stubs)
  const mergedFilesMap = new Map<string, { path: string; content: string }>();
  for (const f of generatedPayload.files) {
    const cleanPath = f.path.replace(/^\/+/, '').replace(/^\.\//, '');
    let content = f.content;

    // Guarantee matched Google Fonts are actually loaded in exported project HTML/CSS files too
    if (combinedFontsCssUrl && googleFontsLinkTag) {
      if (cleanPath.endsWith('.html') && !content.includes('fonts.googleapis.com')) {
        if (/<head[^>]*>/i.test(content)) {
          content = content.replace(/<head[^>]*>/i, (m) => `${m}\n  ${googleFontsLinkTag}`);
        }
      } else if (
        (cleanPath === 'src/styles/tokens.css' ||
          cleanPath === 'styles/main.css' ||
          cleanPath === 'styles/custom.css' ||
          cleanPath === 'app/globals.css') &&
        !content.includes('fonts.googleapis.com')
      ) {
        const importRule = `@import url("${combinedFontsCssUrl}");`;
        content = content.startsWith('@import')
          ? content.replace(/^(@import[^\n]*;\s*)/, `$1${importRule}\n`)
          : `${importRule}\n\n${content}`;
      }
    }

    mergedFilesMap.set(cleanPath, { path: cleanPath, content });
  }
  for (const assetFile of assetVfsFiles) {
    mergedFilesMap.set(assetFile.path, assetFile);
  }

  let savedFiles = saveProjectFiles({
    projectId: params.projectId,
    files: Array.from(mergedFilesMap.values()),
    entryFile: generatedPayload.entryFile,
    dependencies: generatedPayload.dependencies,
    notes: generatedPayload.notes,
  });

  appendJobStage(
    params.jobId,
    'BUILDING_PREVIEW' as GenerationStatus,
    65,
    `Saved ${savedFiles.length} ProjectFile records. Running sandbox build and import validation.`,
    { tokenUsage: latestMetrics }
  );

  // Build validation + targeted Auto-Repair Loop
  let buildResult = await buildAndValidateProject({
    files: savedFiles,
    frameworkId: params.frameworkId,
    entryFile: generatedPayload.entryFile,
    googleFonts: googleFontSpecs,
  });
  setProjectBuildResult(params.projectId, buildResult);

  let repairAttempts = 0;
  const maxRepairRetries = config.maxRepairRetries;

  while (!buildResult.success && repairAttempts < maxRepairRetries) {
    repairAttempts += 1;
    const affectedFiles = selectAffectedFiles(
      savedFiles,
      buildResult.diagnostics,
      generatedPayload.entryFile
    );

    appendJobStage(
      params.jobId,
      'REPAIRING_CODE' as GenerationStatus,
      72 + Math.min(20, repairAttempts * 8),
      `Detected ${buildResult.diagnostics.length} build error(s). Running auto-repair ${repairAttempts}/${maxRepairRetries} on ${affectedFiles.length} affected file(s).`,
      { repairAttempts, tokenUsage: latestMetrics }
    );

    const repairPrompt = buildTargetedRepairPrompt({
      frameworkId: params.frameworkId,
      diagnostics: buildResult.diagnostics,
      allFilePaths: savedFiles.map((f) => f.path),
      affectedFiles,
      availableAssetPaths: assetRefs.map((a) => a.path),
    });

    let repairResp: GenerateContentResponse;
    try {
      repairResp = await callGeminiWithRetry(params.jobId, model, {
        model,
        contents: { parts: [{ text: repairPrompt }] },
        config: {
          systemInstruction: CODEGEN_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: REPAIR_PATCH_RESPONSE_SCHEMA,
          ...(supportsThinkingLevel(model)
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
    } catch (err) {
      const classified = extractReadableError(err, model);
      failAnalysisJob({
        jobId: params.jobId,
        errorCode: classified.code,
        errorMessage: `Auto-repair ${repairAttempts}/${maxRepairRetries} failed: ${classified.message}`,
        tokenUsage: latestMetrics,
        repairAttempts,
      });
      return;
    }

    latestMetrics = trackUsage(repairResp);
    const rawPatch = stripFences(repairResp.text ?? '');
    let parsedPatch: unknown;
    try {
      parsedPatch = JSON.parse(rawPatch);
    } catch {
      continue;
    }

    const validatedPatch = RepairPatchPayloadSchema.safeParse(parsedPatch);
    if (!validatedPatch.success) {
      continue;
    }

    savedFiles = patchProjectFiles(params.projectId, validatedPatch.data.patchedFiles);

    appendJobStage(
      params.jobId,
      'BUILDING_PREVIEW' as GenerationStatus,
      82 + Math.min(12, repairAttempts * 4),
      `Patched ${validatedPatch.data.patchedFiles.length} file(s): ${validatedPatch.data.notes}. Re-validating build.`,
      { repairAttempts, tokenUsage: latestMetrics }
    );

    buildResult = await buildAndValidateProject({
      files: savedFiles,
      frameworkId: params.frameworkId,
      entryFile: generatedPayload.entryFile,
      googleFonts: googleFontSpecs,
    });
    setProjectBuildResult(params.projectId, buildResult);
  }

  // Never mark an unsuccessful build as COMPLETED!
  if (!buildResult.success) {
    const summary = buildResult.diagnostics
      .slice(0, 4)
      .map((d) => `${d.filePath ? `${d.filePath}: ` : ''}${d.message}`)
      .join(' | ');

    failAnalysisJob({
      jobId: params.jobId,
      errorCode: 'BUILD_VALIDATION_FAILED',
      errorMessage: `Build validation still has ${buildResult.diagnostics.length} error(s) after ${repairAttempts}/${maxRepairRetries} auto-repair attempt(s): ${summary}`,
      tokenUsage: latestMetrics,
      repairAttempts,
    });
    return;
  }

  recordProjectVersion({
    projectId: params.projectId,
    source: isMultiPage ? 'MULTI_PAGE_GENERATION' : 'CODE_GENERATION',
    label: isMultiPage
      ? `Generated ${1 + additionalReadyPages.length}-page ${layout.label}`
      : `Generated ${layout.label}`,
    summary: generatedPayload.notes || `Generated ${savedFiles.length} files (${layout.label}).`,
    changedPaths: savedFiles.map((f) => f.path),
    files: savedFiles,
    entryFile: generatedPayload.entryFile,
    dependencies: generatedPayload.dependencies,
  });

  completeCodegenJob({
    jobId: params.jobId,
    fileCount: savedFiles.length,
    repairAttempts,
    tokenUsage: latestMetrics,
    eventType: 'SCREENSHOT_TO_CODE',
  });
}

/**
 * Targeted auto-repair triggered for runtime sandbox errors (console errors,
 * uncaught exceptions, broken image paths) or manual retry on build errors.
 */
export async function runTargetedRepairJob(params: {
  jobId: string;
  projectId: string;
  diagnostics: BuildDiagnostic[];
}): Promise<void> {
  const config = getServerConfig();
  const model = config.geminiModel;
  const bundle = getProjectBundle(params.projectId);

  if (!bundle || bundle.files.length === 0 || !bundle.entryFile) {
    failAnalysisJob({
      jobId: params.jobId,
      errorCode: 'NO_GENERATED_FILES',
      errorMessage: 'No generated project files exist yet to repair.',
      tokenUsage: null,
    });
    return;
  }

  const googleFonts = bundle.designSpec
    ? bundle.designSpec.googleFonts && bundle.designSpec.googleFonts.length > 0
      ? bundle.designSpec.googleFonts
      : buildGoogleFontSpecs(bundle.designSpec.typographyTokens)
    : [];

  let totalPrompt = 0;
  let totalOutput = 0;
  let totalThought = 0;
  let totalTokens = 0;

  const trackUsage = (resp: GenerateContentResponse): TokenUsageMetrics => {
    const u = resp.usageMetadata;
    const p = u?.promptTokenCount ?? 0;
    const o = u?.candidatesTokenCount ?? 0;
    const th = u?.thoughtsTokenCount ?? 0;
    const tot = u?.totalTokenCount ?? p + o + th;
    totalPrompt += p;
    totalOutput += o;
    totalThought += th;
    totalTokens += tot;
    return {
      model,
      promptTokens: totalPrompt,
      outputTokens: totalOutput,
      thoughtTokens: totalThought,
      totalTokens,
      estimatedCostUsd: estimateTokenCostUsd(model, totalPrompt, totalOutput, totalThought),
    };
  };

  let savedFiles = bundle.files;
  let activeDiagnostics = params.diagnostics;
  let latestMetrics: TokenUsageMetrics | null = null;
  const maxAttempts = Math.max(1, config.maxRepairRetries);
  const availableAssetPaths = savedFiles
    .filter((f) => f.kind === 'ASSET')
    .map((f) =>
      bundle.project.frameworkId === 'nextjs-app-router'
        ? f.path.replace(/^public\//, '/')
        : f.path
    );

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const affectedFiles = selectAffectedFiles(savedFiles, activeDiagnostics, bundle.entryFile);

    appendJobStage(
      params.jobId,
      'REPAIRING_CODE' as GenerationStatus,
      30 + Math.min(40, attempt * 20),
      `Sending ${activeDiagnostics.length} error(s) and ${affectedFiles.length} affected file(s) to Gemini (${model}) — repair ${attempt}/${maxAttempts}.`,
      { startedAt: attempt === 1 ? new Date().toISOString() : undefined, repairAttempts: attempt }
    );

    const repairPrompt = buildTargetedRepairPrompt({
      frameworkId: bundle.project.frameworkId,
      diagnostics: activeDiagnostics,
      allFilePaths: savedFiles.map((f) => f.path),
      affectedFiles,
      availableAssetPaths,
    });

    let response: GenerateContentResponse;
    try {
      response = await callGeminiWithRetry(params.jobId, model, {
        model,
        contents: { parts: [{ text: repairPrompt }] },
        config: {
          systemInstruction: CODEGEN_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: REPAIR_PATCH_RESPONSE_SCHEMA,
          ...(supportsThinkingLevel(model)
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
    } catch (err) {
      const classified = extractReadableError(err, model);
      failAnalysisJob({
        jobId: params.jobId,
        errorCode: classified.code,
        errorMessage: classified.message,
        tokenUsage: latestMetrics,
        repairAttempts: attempt,
      });
      return;
    }

    latestMetrics = trackUsage(response);
    const raw = stripFences(response.text ?? '');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      if (attempt === maxAttempts) {
        failAnalysisJob({
          jobId: params.jobId,
          errorCode: 'REPAIR_INVALID_JSON',
          errorMessage: 'Gemini repair response was not valid JSON.',
          tokenUsage: latestMetrics,
          repairAttempts: attempt,
        });
        return;
      }
      continue;
    }

    const validated = RepairPatchPayloadSchema.safeParse(parsed);
    if (!validated.success) {
      if (attempt === maxAttempts) {
        failAnalysisJob({
          jobId: params.jobId,
          errorCode: 'REPAIR_SCHEMA_FAILED',
          errorMessage: 'Gemini repair patch failed schema validation.',
          tokenUsage: latestMetrics,
          repairAttempts: attempt,
        });
        return;
      }
      continue;
    }

    savedFiles = patchProjectFiles(params.projectId, validated.data.patchedFiles);

    appendJobStage(
      params.jobId,
      'BUILDING_PREVIEW' as GenerationStatus,
      80,
      `Applied patch to ${validated.data.patchedFiles.length} file(s): ${validated.data.notes}. Rebuilding sandbox preview.`,
      { repairAttempts: attempt, tokenUsage: latestMetrics }
    );

    const buildResult = await buildAndValidateProject({
      files: savedFiles,
      frameworkId: bundle.project.frameworkId,
      entryFile: bundle.entryFile,
      googleFonts,
    });
    setProjectBuildResult(params.projectId, buildResult);

    if (buildResult.success) {
      recordProjectVersion({
        projectId: params.projectId,
        source: 'AUTO_REPAIR',
        label: `Auto-repaired ${validated.data.patchedFiles.length} file(s)`,
        summary: validated.data.notes,
        changedPaths: validated.data.patchedFiles.map((f) => f.path),
        files: savedFiles,
        entryFile: bundle.entryFile,
        dependencies: bundle.dependencies,
      });

      completeCodegenJob({
        jobId: params.jobId,
        fileCount: savedFiles.length,
        repairAttempts: attempt,
        tokenUsage: latestMetrics,
        eventType: 'ITERATION_REFINEMENT',
      });
      return;
    }

    activeDiagnostics = buildResult.diagnostics;
  }

  const remainingSummary = activeDiagnostics
    .slice(0, 4)
    .map((d) => `${d.filePath ? `${d.filePath}: ` : ''}${d.message}`)
    .join(' | ');

  failAnalysisJob({
    jobId: params.jobId,
    errorCode: 'REPAIR_FAILED',
    errorMessage: `Auto-repair could not resolve remaining errors after ${maxAttempts} attempt(s): ${remainingSummary}`,
    tokenUsage: latestMetrics,
    repairAttempts: maxAttempts,
  });
}
