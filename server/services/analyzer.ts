import crypto from 'node:crypto';
import type { GenerateContentResponse, Schema } from '@google/genai';
import type { z } from 'zod';
import type {
  DesignAssetSpec,
  DesignElementSpec,
  DesignSectionSpec,
  DesignSpec,
  DesignTypographyToken,
  GenerationStatus,
  MeasuredImageMetrics,
  NormalizedBoundingBox,
  OcrVerificationCorrection,
  OcrVerificationSummary,
  PercentBoundingBox,
  PixelBoundingBox,
  TokenUsageMetrics,
} from '../../src/types/index.ts';
import { estimateTokenCostUsd, getServerConfig } from '../config.ts';
import { getGeminiClient } from '../gemini/client.ts';
import { buildGoogleFontSpecs, deriveFallbackStack } from '../gemini/fontHelpers.ts';
import {
  buildGlobalAnalysisPrompt,
  buildOcrCrossCheckPrompt,
  buildSectionSliceBatchPrompt,
  buildValidationRetryPrompt,
  DESIGN_ANALYSIS_SYSTEM_INSTRUCTION,
  OCR_CROSS_CHECK_SYSTEM_INSTRUCTION,
  SECTION_SLICE_SYSTEM_INSTRUCTION,
} from '../gemini/prompt.ts';
import {
  delayMs,
  generateContentWithResilience,
} from '../gemini/retry.ts';
import {
  DesignSpecPayloadSchema,
  GLOBAL_DESIGN_SPEC_RESPONSE_SCHEMA,
  GlobalDesignSpecZod,
  OCR_CROSS_CHECK_RESPONSE_SCHEMA,
  OcrCrossCheckZod,
  SECTION_SLICE_RESPONSE_SCHEMA,
  SectionSliceZod,
  type GlobalDesignSpecPayload,
  type SectionSlicePayload,
} from '../gemini/schema.ts';
import {
  appendJobStage,
  completeAnalysisJob,
  failAnalysisJob,
} from './jobStore.ts';
import {
  analyzeImagePixels,
  generateGriddedSectionCrops,
  type GriddedSectionCrop,
} from './pixelAnalyzer.ts';

export interface RunAnalysisParams {
  jobId: string;
  projectId: string;
  sourceAssetId: string;
  imageBuffer: Buffer;
  mimeType: string;
  imageWidthPx?: number;
  imageHeightPx?: number;
  frameworkId: string;
}

function extractReadableErrorMessage(rawMessage: string): string {
  const trimmed = rawMessage.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string }; message?: string };
      if (parsed?.error?.message) return parsed.error.message;
      if (parsed?.message) return parsed.message;
    } catch {
      // Keep original string if not JSON
    }
  }
  return rawMessage;
}

function classifyGeminiError(error: unknown, model: string): { code: string; message: string } {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const readable = extractReadableErrorMessage(rawMessage);
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;

  if (
    rawMessage.includes('GEMINI_API_KEY') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid') ||
    status === 401
  ) {
    return {
      code: 'API_KEY_INVALID',
      message:
        'Gemini rejected the API key. Verify GEMINI_API_KEY in Settings > Secrets and try again.',
    };
  }

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      code: 'PERMISSION_DENIED',
      message: `Permission denied for model "${model}". Verify your GEMINI_API_KEY permissions in Settings > Secrets.`,
    };
  }

  if (status === 404 || rawMessage.includes('NOT_FOUND') || rawMessage.includes('not found')) {
    return {
      code: 'MODEL_NOT_FOUND',
      message: `Model "${model}" was not found or is unsupported. Update GEMINI_MODEL to an active @google/genai model (e.g., gemini-4-hydrogen).`,
    };
  }

  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('quota')) {
    return {
      code: 'QUOTA_EXCEEDED',
      message:
        'Gemini API quota or rate limit was exceeded (HTTP 429). Wait a moment or check your billing/quota settings in Settings > Secrets.',
    };
  }

  if (status === 503 || rawMessage.includes('UNAVAILABLE') || rawMessage.includes('503')) {
    return {
      code: 'SERVICE_UNAVAILABLE',
      message: `Gemini model "${model}" is temporarily experiencing high demand (HTTP 503): ${readable}`,
    };
  }

  return {
    code: 'GEMINI_API_ERROR',
    message: readable || 'Unexpected error calling the Gemini API.',
  };
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function clampPixelBox(
  box: PixelBoundingBox,
  pageWidth: number,
  pageHeight: number
): PixelBoundingBox {
  const x = Math.max(0, Math.min(pageWidth - 1, Math.round(box.x)));
  const y = Math.max(0, Math.min(pageHeight - 1, Math.round(box.y)));
  const width = Math.max(1, Math.min(pageWidth - x, Math.round(box.width || 1)));
  const height = Math.max(1, Math.min(pageHeight - y, Math.round(box.height || 1)));
  return { x, y, width, height };
}

export function pixelBoxToPercentBox(
  box: PixelBoundingBox,
  pageWidth: number,
  pageHeight: number
): PercentBoundingBox {
  const safeW = Math.max(1, pageWidth);
  const safeH = Math.max(1, pageHeight);
  return {
    x: Math.min(100, Math.max(0, round2((box.x / safeW) * 100))),
    y: Math.min(100, Math.max(0, round2((box.y / safeH) * 100))),
    width: Math.min(100, Math.max(0, round2((box.width / safeW) * 100))),
    height: Math.min(100, Math.max(0, round2((box.height / safeH) * 100))),
  };
}

export function pixelBoxToNormalizedBox(
  box: PixelBoundingBox,
  pageWidth: number,
  pageHeight: number
): NormalizedBoundingBox {
  const safeW = Math.max(1, pageWidth);
  const safeH = Math.max(1, pageHeight);
  return {
    x: Math.min(1000, Math.max(0, round1((box.x / safeW) * 1000))),
    y: Math.min(1000, Math.max(0, round1((box.y / safeH) * 1000))),
    width: Math.min(1000, Math.max(1, round1((box.width / safeW) * 1000))),
    height: Math.min(1000, Math.max(1, round1((box.height / safeH) * 1000))),
  };
}

export function normalizedBoxToPixelBox(
  box: NormalizedBoundingBox,
  pageWidth: number,
  pageHeight: number
): PixelBoundingBox {
  return clampPixelBox(
    {
      x: Math.round((box.x / 1000) * pageWidth),
      y: Math.round((box.y / 1000) * pageHeight),
      width: Math.max(1, Math.round((box.width / 1000) * pageWidth)),
      height: Math.max(1, Math.round((box.height / 1000) * pageHeight)),
    },
    pageWidth,
    pageHeight
  );
}

async function runBoundedParallel<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const runner = async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runner());
  await Promise.all(workers);
  return results;
}

export async function runDesignAnalysisJob(params: RunAnalysisParams): Promise<void> {
  const config = getServerConfig();
  const model = config.geminiModel;
  const maxSchemaAttempts = 1 + config.maxRetries;

  let activeModelUsed = model;
  let totalPromptTokens = 0;
  let totalOutputTokens = 0;
  let totalThoughtTokens = 0;
  let totalTokens = 0;

  const buildTokenMetrics = (): TokenUsageMetrics => ({
    model: activeModelUsed,
    promptTokens: totalPromptTokens,
    outputTokens: totalOutputTokens,
    thoughtTokens: totalThoughtTokens,
    totalTokens,
    estimatedCostUsd: estimateTokenCostUsd(
      activeModelUsed,
      totalPromptTokens,
      totalOutputTokens,
      totalThoughtTokens
    ),
  });

  const recordResponseTokens = (
    label: string,
    response: GenerateContentResponse,
    modelUsed: string
  ): TokenUsageMetrics => {
    activeModelUsed = modelUsed;
    const usage = response.usageMetadata;
    const attemptPrompt = usage?.promptTokenCount ?? 0;
    const attemptOutput = usage?.candidatesTokenCount ?? 0;
    const attemptThought = usage?.thoughtsTokenCount ?? 0;
    const attemptTotal =
      usage?.totalTokenCount ?? attemptPrompt + attemptOutput + attemptThought;

    totalPromptTokens += attemptPrompt;
    totalOutputTokens += attemptOutput;
    totalThoughtTokens += attemptThought;
    totalTokens += attemptTotal;

    const currentMetrics = buildTokenMetrics();
    console.info(
      `[PixelForge Tokens] job=${params.jobId} stage=${label} model=${modelUsed} +${attemptTotal} total=${totalTokens} estCostUsd=$${currentMetrics.estimatedCostUsd.toFixed(6)}`
    );
    return currentMetrics;
  };

  const startedAt = new Date().toISOString();
  appendJobStage(
    params.jobId,
    'ANALYZING_DESIGN' as GenerationStatus,
    10,
    'Running pixel measurement: sampling exact dimensions, k-means palette by role, and horizontal section boundaries.',
    { startedAt, attempts: 1 }
  );

  let ai: ReturnType<typeof getGeminiClient>;
  try {
    ai = getGeminiClient();
  } catch (err) {
    failAnalysisJob({
      jobId: params.jobId,
      errorCode: 'MISSING_API_KEY',
      errorMessage:
        err instanceof Error
          ? err.message
          : 'GEMINI_API_KEY is missing on the server.',
      tokenUsage: null,
    });
    return;
  }

  // =========================================================================
  // STAGE 1: MEASURE, DON'T GUESS + HORIZONTAL SECTION SLICING + 100px GRID
  // =========================================================================
  let measuredMetrics: MeasuredImageMetrics;
  let griddedCrops: GriddedSectionCrop[];
  try {
    measuredMetrics = await analyzeImagePixels(params.imageBuffer);
    griddedCrops = await generateGriddedSectionCrops(params.imageBuffer, measuredMetrics);
  } catch (err) {
    failAnalysisJob({
      jobId: params.jobId,
      errorCode: 'PIXEL_MEASUREMENT_FAILED',
      errorMessage:
        err instanceof Error
          ? `Failed to measure screenshot pixels: ${err.message}`
          : 'Failed to measure screenshot pixels.',
      tokenUsage: null,
    });
    return;
  }

  appendJobStage(
    params.jobId,
    'ANALYZING_DESIGN' as GenerationStatus,
    24,
    `Measured ${measuredMetrics.widthPx}×${measuredMetrics.heightPx}px, sampled ${measuredMetrics.dominantColors.length} exact colors, detected ${griddedCrops.length} section slice(s) with ${measuredMetrics.gridStepPx}px coordinate grids. Launching parallel Gemini vision passes (${model}).`,
    { attempts: 1 }
  );

  const fullImagePart = {
    inlineData: {
      mimeType: params.mimeType,
      data: params.imageBuffer.toString('base64'),
    },
  };

  // Generic strict JSON + Zod validation + automatic 429 RPM & 503 transient retry helper
  async function invokeStructuredPass<T>(opts: {
    label: string;
    systemInstruction: string;
    responseSchema: Schema;
    zodSchema: z.ZodType<T>;
    mediaParts: Array<{ inlineData: { mimeType: string; data: string } }>;
    initialPrompt: string;
    maxAttemptsOverride?: number;
  }): Promise<T> {
    const attemptsAllowed = opts.maxAttemptsOverride ?? maxSchemaAttempts;
    let promptText = opts.initialPrompt;
    let lastValidationError = '';

    for (let attempt = 1; attempt <= attemptsAllowed; attempt += 1) {
      const { response, modelUsed } = await generateContentWithResilience({
        ai,
        primaryModel: model,
        contents: {
          parts: [...opts.mediaParts, { text: promptText }],
        },
        config: {
          systemInstruction: opts.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: opts.responseSchema,
        },
        label: opts.label,
        onStatus: (statusMessage) => {
          appendJobStage(
            params.jobId,
            'ANALYZING_DESIGN' as GenerationStatus,
            38,
            statusMessage,
            { attempts: attempt }
          );
        },
      });

      recordResponseTokens(`${opts.label}#${attempt}`, response, modelUsed);

      const rawText = response.text ?? '';
      if (!rawText.trim()) {
        lastValidationError = `Empty response body on ${opts.label}.`;
        if (attempt < attemptsAllowed) {
          promptText = buildValidationRetryPrompt(lastValidationError, '');
          continue;
        }
        throw new Error(lastValidationError);
      }

      const cleaned = stripMarkdownFences(rawText);
      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch (parseErr) {
        lastValidationError = `JSON parse error (${opts.label}): ${
          parseErr instanceof Error ? parseErr.message : 'Invalid JSON'
        }`;
        if (attempt < attemptsAllowed) {
          promptText = buildValidationRetryPrompt(lastValidationError, cleaned);
          continue;
        }
        throw new Error(lastValidationError);
      }

      const validated = opts.zodSchema.safeParse(parsed);
      if (!validated.success) {
        lastValidationError = validated.error.issues
          .slice(0, 10)
          .map((i) => `- ${i.path.join('.') || 'root'}: ${i.message}`)
          .join('\n');
        console.warn(
          `[PixelForge Validation] job=${params.jobId} pass=${opts.label} attempt=${attempt}/${attemptsAllowed} failed Zod:\n${lastValidationError}`
        );
        if (attempt < attemptsAllowed) {
          promptText = buildValidationRetryPrompt(lastValidationError, cleaned);
          continue;
        }
        throw new Error(`Pass "${opts.label}" failed schema validation:\n${lastValidationError}`);
      }

      return validated.data;
    }

    throw new Error(lastValidationError || `Pass "${opts.label}" exhausted retries.`);
  }

  // =========================================================================
  // STAGE 2: PARALLEL GLOBAL TOKENS PASS + BATCHED GRIDDED SECTION SLICES
  // Group section crops into at most 2 multimodal batches (1-2 gridded crops
  // per batch + full context image) so total Gemini calls stay <= 4 (safe
  // under Gemini Free Tier 5 RPM quota while preserving every gridded crop!).
  // =========================================================================
  const sliceBatches: GriddedSectionCrop[][] = [];
  if (griddedCrops.length <= 2) {
    sliceBatches.push(griddedCrops);
  } else {
    const mid = Math.ceil(griddedCrops.length / 2);
    sliceBatches.push(griddedCrops.slice(0, mid));
    sliceBatches.push(griddedCrops.slice(mid));
  }

  let globalSpec: GlobalDesignSpecPayload;
  let batchResults: Array<{
    batchIndex: number;
    crops: GriddedSectionCrop[];
    payload: SectionSlicePayload;
  }>;

  try {
    const globalPromise = invokeStructuredPass({
      label: 'global',
      systemInstruction: DESIGN_ANALYSIS_SYSTEM_INSTRUCTION,
      responseSchema: GLOBAL_DESIGN_SPEC_RESPONSE_SCHEMA,
      zodSchema: GlobalDesignSpecZod,
      mediaParts: [fullImagePart],
      initialPrompt: buildGlobalAnalysisPrompt({
        metrics: measuredMetrics,
        targetFramework: params.frameworkId,
      }),
    });

    const slicesPromise = runBoundedParallel(sliceBatches, 2, async (batchCrops, batchIdx) => {
      // Small stagger avoids simultaneous burst spikes against per-minute rate limits
      await delayMs(250 * (batchIdx + 1));
      const cropParts = batchCrops.map((crop) => ({
        inlineData: {
          mimeType: crop.mimeType,
          data: crop.buffer.toString('base64'),
        },
      }));
      const payload = await invokeStructuredPass({
        label: `slice_batch_${batchIdx + 1}`,
        systemInstruction: SECTION_SLICE_SYSTEM_INSTRUCTION,
        responseSchema: SECTION_SLICE_RESPONSE_SCHEMA,
        zodSchema: SectionSliceZod,
        mediaParts: [fullImagePart, ...cropParts],
        initialPrompt: buildSectionSliceBatchPrompt({
          crops: batchCrops,
          totalSlices: griddedCrops.length,
          metrics: measuredMetrics,
          targetFramework: params.frameworkId,
        }),
      });
      return { batchIndex: batchIdx, crops: batchCrops, payload };
    });

    [globalSpec, batchResults] = await Promise.all([globalPromise, slicesPromise]);
  } catch (err) {
    const classified = classifyGeminiError(err, model);
    console.error(`[PixelForge Analysis] Job ${params.jobId} multi-pass failure:`, err);
    failAnalysisJob({
      jobId: params.jobId,
      errorCode: classified.code,
      errorMessage: classified.message,
      tokenUsage: totalTokens > 0 ? buildTokenMetrics() : null,
    });
    return;
  }

  // Merge ordered sections with exact pixelBox, percentBox, and normalized 0..1000 boxes
  const pageW = measuredMetrics.widthPx;
  const pageH = measuredMetrics.heightPx;
  const mergedSections: DesignSectionSpec[] = [];
  let sectionSeq = 0;

  const orderedBatches = [...batchResults].sort((a, b) => a.batchIndex - b.batchIndex);
  for (const { crops: batchCrops, payload } of orderedBatches) {
    const batchYStart = batchCrops[0]?.yStartPx ?? 0;
    const batchYEnd = batchCrops[batchCrops.length - 1]?.yEndPx ?? pageH;
    const batchHeight = Math.max(1, batchYEnd - batchYStart);

    const sortedInBatch = [...payload.sections].sort((a, b) => a.pixelBox.y - b.pixelBox.y);
    for (const rawSection of sortedInBatch) {
      sectionSeq += 1;
      const sectionId = `sec_${sectionSeq}`;

      // Guardrail: ensure section Y falls within/near its batch Y-range
      const rawSecBox: PixelBoundingBox = {
        x: rawSection.pixelBox.x,
        y:
          rawSection.pixelBox.y < Math.max(0, batchYStart - 40) ||
          rawSection.pixelBox.y > batchYEnd + 40
            ? batchYStart
            : rawSection.pixelBox.y,
        width: rawSection.pixelBox.width > 10 ? rawSection.pixelBox.width : pageW,
        height: rawSection.pixelBox.height > 10 ? rawSection.pixelBox.height : batchHeight,
      };
      const secPixelBox = clampPixelBox(rawSecBox, pageW, pageH);
      const secPercentBox = pixelBoxToPercentBox(secPixelBox, pageW, pageH);
      const secNormBox = pixelBoxToNormalizedBox(secPixelBox, pageW, pageH);

      const elements: DesignElementSpec[] = rawSection.elements.map((el, elIdx) => {
        const elId = `s${sectionSeq}_el_${elIdx + 1}`;
        // If Gemini returned slice-local Y accidentally on a lower batch, translate cleanly to full-page Y
        let adjustedY = el.pixelBox.y;
        if (batchYStart > 120 && adjustedY < batchYStart - 80 && adjustedY <= batchHeight + 20) {
          adjustedY = batchYStart + adjustedY;
        }
        const elPixelBox = clampPixelBox(
          {
            x: el.pixelBox.x,
            y: adjustedY,
            width: el.pixelBox.width,
            height: el.pixelBox.height,
          },
          pageW,
          pageH
        );
        return {
          id: elId,
          kind: el.kind,
          visibleText: el.visibleText,
          position: pixelBoxToNormalizedBox(elPixelBox, pageW, pageH),
          pixelBox: elPixelBox,
          percentBox: pixelBoxToPercentBox(elPixelBox, pageW, pageH),
          styles: {
            backgroundColor: el.styles.backgroundColor,
            textColor: el.styles.textColor,
            fontSizePx: el.styles.fontSizePx,
            fontWeight: el.styles.fontWeight,
            lineHeight: el.styles.lineHeight ?? null,
            letterSpacing: el.styles.letterSpacing ?? null,
            textAlign: el.styles.textAlign,
            borderRadiusPx: el.styles.borderRadiusPx,
            border: el.styles.border,
          },
          notes: el.notes,
        };
      });

      mergedSections.push({
        id: sectionId,
        name: rawSection.name,
        role: rawSection.role,
        order: sectionSeq,
        layout: rawSection.layout,
        boundingBox: secNormBox,
        pixelBox: secPixelBox,
        percentBox: secPercentBox,
        elements,
        visualNotes: rawSection.visualNotes,
      });
    }
  }

  // Enrich typography tokens with guaranteed fallback stacks + GoogleFontSpecs
  const enrichedTypography: DesignTypographyToken[] = globalSpec.typographyTokens.map((t) => ({
    ...t,
    fallbackStack: deriveFallbackStack(t.googleFontMatch, t.role, t.fallbackStack),
  }));
  const googleFonts = buildGoogleFontSpecs(enrichedTypography);

  // Enrich assets with pixelBox + percentBox + normalized boundingBox
  const enrichedAssets: DesignAssetSpec[] = globalSpec.assets.map((asset) => {
    const pixelBox = asset.pixelBox
      ? clampPixelBox(asset.pixelBox, pageW, pageH)
      : normalizedBoxToPixelBox(asset.boundingBox, pageW, pageH);
    return {
      ...asset,
      pixelBox,
      percentBox: pixelBoxToPercentBox(pixelBox, pageW, pageH),
      boundingBox: asset.pixelBox
        ? pixelBoxToNormalizedBox(pixelBox, pageW, pageH)
        : asset.boundingBox,
    };
  });

  // =========================================================================
  // STAGE 3: OCR CROSS-CHECK SECOND PASS (Verify Verbatim Text Accuracy)
  // =========================================================================
  const textNodesToVerify: Array<{
    elementId: string;
    sectionName: string;
    kind: string;
    visibleText: string;
    pixelBox: PixelBoundingBox;
  }> = [];

  const elementLookup = new Map<
    string,
    { section: DesignSectionSpec; element: DesignElementSpec }
  >();

  for (const section of mergedSections) {
    for (const element of section.elements) {
      elementLookup.set(element.id, { section, element });
      if (element.visibleText && element.visibleText.trim().length > 0) {
        textNodesToVerify.push({
          elementId: element.id,
          sectionName: section.name,
          kind: element.kind,
          visibleText: element.visibleText,
          pixelBox:
            element.pixelBox ?? normalizedBoxToPixelBox(element.position, pageW, pageH),
        });
      }
    }
  }

  appendJobStage(
    params.jobId,
    'EXTRACTING_TOKENS' as GenerationStatus,
    72,
    `Merged ${mergedSections.length} ordered section(s) and ${googleFonts.length} Google Font(s). Running OCR cross-check on ${textNodesToVerify.length} visible text node(s).`,
    { tokenUsage: buildTokenMetrics(), attempts: 1 }
  );

  let ocrVerification: OcrVerificationSummary = {
    verified: false,
    totalTextNodesChecked: textNodesToVerify.length,
    correctionsApplied: 0,
    missedTextFound: 0,
    correctedSamples: [],
  };

  if (textNodesToVerify.length > 0) {
    try {
      const ocrResult = await invokeStructuredPass({
        label: 'ocr_crosscheck',
        systemInstruction: OCR_CROSS_CHECK_SYSTEM_INSTRUCTION,
        responseSchema: OCR_CROSS_CHECK_RESPONSE_SCHEMA,
        zodSchema: OcrCrossCheckZod,
        mediaParts: [fullImagePart],
        initialPrompt: buildOcrCrossCheckPrompt({
          extractedTextNodes: textNodesToVerify.slice(0, 140),
          metrics: measuredMetrics,
        }),
        maxAttemptsOverride: 2,
      });

      const appliedSamples: OcrVerificationCorrection[] = [];
      for (const corr of ocrResult.corrections) {
        const match = elementLookup.get(corr.elementId);
        if (!match) continue;
        const before = match.element.visibleText ?? '';
        const after = corr.correctedText === null ? '' : corr.correctedText;
        if (before.trim() !== after.trim()) {
          match.element.visibleText = corr.correctedText;
          appliedSamples.push({
            elementId: corr.elementId,
            sectionName: match.section.name,
            before,
            after: corr.correctedText ?? '(removed hallucinated text)',
          });
        }
      }

      // Attach any genuinely missed visible text items into the closest matching section by Y
      let missedAdded = 0;
      for (const missed of ocrResult.missedTextItems.slice(0, 10)) {
        const missedBox = clampPixelBox(missed.pixelBox, pageW, pageH);
        const centerY = missedBox.y + missedBox.height / 2;
        const targetSection =
          mergedSections.find((sec) => {
            const box = sec.pixelBox ?? normalizedBoxToPixelBox(sec.boundingBox, pageW, pageH);
            return centerY >= box.y && centerY <= box.y + box.height;
          }) ?? mergedSections[mergedSections.length - 1];

        if (!targetSection) continue;
        // Skip duplicate text already present in the section
        const alreadyPresent = targetSection.elements.some(
          (e) =>
            e.visibleText &&
            e.visibleText.trim().toLowerCase() === missed.visibleText.trim().toLowerCase()
        );
        if (alreadyPresent) continue;

        missedAdded += 1;
        targetSection.elements.push({
          id: `${targetSection.id}_ocr_${missedAdded}`,
          kind: missed.kind,
          visibleText: missed.visibleText,
          position: pixelBoxToNormalizedBox(missedBox, pageW, pageH),
          pixelBox: missedBox,
          percentBox: pixelBoxToPercentBox(missedBox, pageW, pageH),
          styles: {
            backgroundColor: null,
            textColor: missed.textColor,
            fontSizePx: missed.fontSizePx,
            fontWeight: missed.fontWeight,
            lineHeight: 1.35,
            letterSpacing: '0em',
            textAlign: 'left',
            borderRadiusPx: null,
            border: null,
          },
          notes: 'Recovered by OCR cross-check second pass.',
        });
      }

      ocrVerification = {
        verified: ocrResult.verified,
        totalTextNodesChecked: textNodesToVerify.length,
        correctionsApplied: appliedSamples.length,
        missedTextFound: missedAdded,
        correctedSamples: appliedSamples.slice(0, 12),
      };
    } catch (ocrErr) {
      console.warn(
        `[PixelForge OCR] Non-fatal OCR cross-check error for job ${params.jobId}:`,
        ocrErr instanceof Error ? ocrErr.message : String(ocrErr)
      );
    }
  } else {
    ocrVerification = {
      verified: true,
      totalTextNodesChecked: 0,
      correctionsApplied: 0,
      missedTextFound: 0,
      correctedSamples: [],
    };
  }

  // =========================================================================
  // STAGE 4: STRICT FINAL ZOD VALIDATION
  // =========================================================================
  const finalMetrics = buildTokenMetrics();
  appendJobStage(
    params.jobId,
    'VALIDATING_OUTPUT' as GenerationStatus,
    90,
    `OCR cross-check complete (${ocrVerification.correctionsApplied} fix(es), ${ocrVerification.missedTextFound} recovered). Validating assembled DesignSpec against strict Zod schema.`,
    { tokenUsage: finalMetrics, attempts: 1 }
  );

  const assembledPayload = {
    pageTitle: globalSpec.pageTitle,
    pageSummary: globalSpec.pageSummary,
    viewportWidthPx: pageW,
    viewportHeightPx: pageH,
    themeMode: globalSpec.themeMode,
    sectionOrder: mergedSections.map((s) => s.id),
    colorTokens: globalSpec.colorTokens,
    gradients: globalSpec.gradients,
    typographyTokens: enrichedTypography,
    googleFonts,
    spacingScalePx: globalSpec.spacingScalePx,
    borderRadiusScalePx: globalSpec.borderRadiusScalePx,
    borders: globalSpec.borders,
    shadows: globalSpec.shadows,
    sections: mergedSections,
    reusableComponents: globalSpec.reusableComponents,
    assets: enrichedAssets,
    visualHierarchyNotes: globalSpec.visualHierarchyNotes,
    measuredMetrics,
    ocrVerification,
  };

  const finalValidation = DesignSpecPayloadSchema.safeParse(assembledPayload);
  if (!finalValidation.success) {
    const formattedIssues = finalValidation.error.issues
      .slice(0, 12)
      .map((issue) => `- ${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('\n');

    failAnalysisJob({
      jobId: params.jobId,
      errorCode: 'SCHEMA_VALIDATION_FAILED',
      errorMessage: `Assembled DesignSpec failed strict Zod validation:\n${formattedIssues}`,
      tokenUsage: finalMetrics,
    });
    return;
  }

  const finalSpec: DesignSpec = {
    id: `spec_${crypto.randomUUID().slice(0, 10)}`,
    projectId: params.projectId,
    sourceAssetId: params.sourceAssetId,
    ...finalValidation.data,
    extractedAt: new Date().toISOString(),
  };

  completeAnalysisJob({
    jobId: params.jobId,
    spec: finalSpec,
    tokenUsage: finalMetrics,
  });
}
