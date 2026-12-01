import crypto from 'node:crypto';
import type { DesignSpec, TokenUsageMetrics } from '../../src/types/index.ts';
import { estimateTokenCostUsd, getServerConfig } from '../config.ts';
import { getGeminiClient } from '../gemini/client.ts';
import { buildGoogleFontSpecs, deriveFallbackStack } from '../gemini/fontHelpers.ts';
import {
  buildInitialAnalysisPrompt,
  buildValidationRetryPrompt,
  DESIGN_ANALYSIS_SYSTEM_INSTRUCTION,
} from '../gemini/prompt.ts';
import { generateContentWithResilience } from '../gemini/retry.ts';
import {
  DESIGN_SPEC_RESPONSE_SCHEMA,
  DesignSpecPayloadSchema,
} from '../gemini/schema.ts';
import {
  clampPixelBox,
  normalizedBoxToPixelBox,
  pixelBoxToNormalizedBox,
  pixelBoxToPercentBox,
} from './analyzer.ts';
import {
  recordDirectUsage,
  updateProjectPageSpec,
} from './jobStore.ts';
import { recordSuccessfulUsageAndDeductCredits } from './creditService.ts';
import { analyzeImagePixels } from './pixelAnalyzer.ts';

function stripFences(raw: string): string {
  const t = raw.trim();
  if (t.startsWith('```')) {
    return t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return t;
}

/**
 * Runs real Gemini multimodal DesignSpec analysis for an additional page screenshot
 * in a Multi-Page project, anchored to server-measured ground-truth pixel metrics.
 */
export async function analyzeAdditionalPageScreenshot(params: {
  projectId: string;
  pageId: string;
  pageName: string;
  frameworkId: string;
  buffer: Buffer;
  mimeType: string;
  widthPx: number;
  heightPx: number;
  userId: string;
}): Promise<{ designSpec: DesignSpec; tokenUsage: TokenUsageMetrics }> {
  const config = getServerConfig();
  const model = config.geminiModel;
  const ai = getGeminiClient();

  const measuredMetrics = await analyzeImagePixels(params.buffer);
  const pageW = measuredMetrics.widthPx || params.widthPx;
  const pageH = measuredMetrics.heightPx || params.heightPx;

  const imagePart = {
    inlineData: {
      mimeType: params.mimeType,
      data: params.buffer.toString('base64'),
    },
  };

  let lastValidationError: string | undefined;
  let lastRawOutput = '';
  let totalPrompt = 0;
  let totalOutput = 0;
  let totalThought = 0;
  let totalTokens = 0;

  for (let attempt = 1; attempt <= 1 + config.maxRetries; attempt++) {
    const promptBody =
      attempt === 1 || !lastValidationError
        ? buildInitialAnalysisPrompt({
            imageWidthPx: pageW,
            imageHeightPx: pageH,
            targetFramework: params.frameworkId,
            metrics: measuredMetrics,
          })
        : buildValidationRetryPrompt(lastValidationError, lastRawOutput);

    const textPart = {
      text: `Page tag: "${params.pageName}"\n\n${promptBody}`,
    };

    const { response: resp } = await generateContentWithResilience({
      ai,
      primaryModel: model,
      contents: { parts: [imagePart, textPart] },
      config: {
        systemInstruction: DESIGN_ANALYSIS_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: DESIGN_SPEC_RESPONSE_SCHEMA,
      },
      label: `page_${params.pageName}`,
    });

    const u = resp.usageMetadata;
    const p = u?.promptTokenCount ?? 0;
    const o = u?.candidatesTokenCount ?? 0;
    const th = u?.thoughtsTokenCount ?? 0;
    totalPrompt += p;
    totalOutput += o;
    totalThought += th;
    totalTokens += u?.totalTokenCount ?? p + o + th;

    const raw = stripFences(resp.text ?? '');
    lastRawOutput = raw;
    try {
      const parsedJson = JSON.parse(raw);
      const validated = DesignSpecPayloadSchema.safeParse(parsedJson);
      if (!validated.success) {
        lastValidationError = validated.error.issues
          .slice(0, 6)
          .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
          .join('; ');
        continue;
      }

      const enrichedTypography = validated.data.typographyTokens.map((t) => ({
        ...t,
        fallbackStack: deriveFallbackStack(t.googleFontMatch, t.role, t.fallbackStack),
      }));
      const googleFonts = buildGoogleFontSpecs(enrichedTypography);

      const enrichedSections = [...validated.data.sections]
        .sort((a, b) => a.order - b.order)
        .map((sec) => {
          const secPixel = sec.pixelBox
            ? clampPixelBox(sec.pixelBox, pageW, pageH)
            : normalizedBoxToPixelBox(sec.boundingBox, pageW, pageH);
          return {
            ...sec,
            pixelBox: secPixel,
            percentBox: pixelBoxToPercentBox(secPixel, pageW, pageH),
            boundingBox: sec.pixelBox
              ? pixelBoxToNormalizedBox(secPixel, pageW, pageH)
              : sec.boundingBox,
            elements: sec.elements.map((el) => {
              const elPixel = el.pixelBox
                ? clampPixelBox(el.pixelBox, pageW, pageH)
                : normalizedBoxToPixelBox(el.position, pageW, pageH);
              return {
                ...el,
                pixelBox: elPixel,
                percentBox: pixelBoxToPercentBox(elPixel, pageW, pageH),
                position: el.pixelBox
                  ? pixelBoxToNormalizedBox(elPixel, pageW, pageH)
                  : el.position,
              };
            }),
          };
        });

      const spec: DesignSpec = {
        id: `spec_${crypto.randomUUID().slice(0, 10)}`,
        projectId: params.projectId,
        sourceAssetId: params.pageId,
        ...validated.data,
        viewportWidthPx: pageW,
        viewportHeightPx: pageH,
        typographyTokens: enrichedTypography,
        googleFonts,
        sections: enrichedSections,
        measuredMetrics,
        extractedAt: new Date().toISOString(),
      };

      const tokenUsage: TokenUsageMetrics = {
        model,
        promptTokens: totalPrompt,
        outputTokens: totalOutput,
        thoughtTokens: totalThought,
        totalTokens,
        estimatedCostUsd: estimateTokenCostUsd(model, totalPrompt, totalOutput, totalThought),
      };

      updateProjectPageSpec(params.projectId, params.pageId, {
        status: 'READY',
        designSpec: spec,
        errorMessage: null,
      });

      await recordSuccessfulUsageAndDeductCredits({
        uid: params.userId,
        idempotencyKey: `page_analyze:${params.pageId}`,
        eventType: 'DESIGN_ANALYSIS',
        projectId: params.projectId,
        jobId: params.pageId,
        frameworkId: params.frameworkId,
        tokenUsage,
        note: `Multi-page analysis (${params.pageName})`,
      });

      recordDirectUsage({
        userId: params.userId,
        projectId: params.projectId,
        eventType: 'DESIGN_ANALYSIS' as any,
        frameworkId: params.frameworkId,
        tokenUsage,
        metadata: {
          pageName: params.pageName,
          pageId: params.pageId,
        },
      });

      return { designSpec: spec, tokenUsage };
    } catch (err) {
      lastValidationError = err instanceof Error ? err.message : 'Invalid JSON returned by Gemini.';
    }
  }

  const failMessage = lastValidationError || 'Failed to analyze additional page screenshot.';
  updateProjectPageSpec(params.projectId, params.pageId, {
    status: 'FAILED',
    errorMessage: failMessage,
  });
  throw new Error(failMessage);
}
