import crypto from 'node:crypto';
import { Type, type GenerateContentResponse, type Schema } from '@google/genai';
import { z } from 'zod';
import type {
  AccuracyBreakdown,
  AccuracyDiffRegion,
  AccuracyPixelMetrics,
  AccuracyWrittenDifference,
  AiEditChatMessage,
  FileDiffSummary,
  ProjectFile,
  SelectedElementContext,
  TokenUsageMetrics,
} from '../../src/types/index.ts';
import { estimateTokenCostUsd, getServerConfig } from '../config.ts';
import { getGeminiClient } from '../gemini/client.ts';
import { generateContentWithResilience } from '../gemini/retry.ts';
import { buildAndValidateProject } from './bundler.ts';
import { recordSuccessfulUsageAndDeductCredits } from './creditService.ts';
import {
  appendProjectChatMessage,
  getProjectBundle,
  getProjectChatMessages,
  getProjectVersionState,
  getStoredScreenshotBinary,
  patchProjectFiles,
  recordDirectUsage,
  recordProjectVersion,
  setProjectBuildResult,
} from './jobStore.ts';

const AiEditResponseZod = z.object({
  summary: z.string().min(1),
  patchedFiles: z
    .array(
      z.object({
        path: z.string().min(1),
        content: z.string().min(1),
      })
    )
    .min(1),
});

const AI_EDIT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['summary', 'patchedFiles'],
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence summary explaining the exact edits applied.',
    },
    patchedFiles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['path', 'content'],
        properties: {
          path: { type: Type.STRING },
          content: { type: Type.STRING },
        },
      },
      description: 'ONLY the files that actually needed changes (or new helper files).',
    },
  },
};

const AccuracyCritiqueZod = z.object({
  summary: z.string().min(1),
  differences: z.array(
    z.object({
      category: z.enum([
        'layout',
        'color',
        'typography',
        'positioning',
        'spacing',
        'imagePlacement',
        'proportions',
        'general',
      ]),
      severity: z.enum(['high', 'medium', 'low']),
      region: z.string().min(1),
      observation: z.string().min(1),
      suggestedFix: z.string().min(1),
    })
  ),
});

const ACCURACY_CRITIQUE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['summary', 'differences'],
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Concise 2-sentence visual comparison summary between reference and rendered preview.',
    },
    differences: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['category', 'severity', 'region', 'observation', 'suggestedFix'],
        properties: {
          category: {
            type: Type.STRING,
            enum: [
              'layout',
              'color',
              'typography',
              'positioning',
              'spacing',
              'imagePlacement',
              'proportions',
              'general',
            ],
          },
          severity: {
            type: Type.STRING,
            enum: ['high', 'medium', 'low'],
          },
          region: { type: Type.STRING },
          observation: { type: Type.STRING },
          suggestedFix: { type: Type.STRING },
        },
      },
    },
  },
};

function stripFences(raw: string): string {
  const t = raw.trim();
  if (t.startsWith('```')) {
    return t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return t;
}

function buildTokenUsage(model: string, resp: GenerateContentResponse): TokenUsageMetrics {
  const u = resp.usageMetadata;
  const promptTokens = u?.promptTokenCount ?? 0;
  const outputTokens = u?.candidatesTokenCount ?? 0;
  const thoughtTokens = u?.thoughtsTokenCount ?? 0;
  const totalTokens = u?.totalTokenCount ?? promptTokens + outputTokens + thoughtTokens;
  return {
    model,
    promptTokens,
    outputTokens,
    thoughtTokens,
    totalTokens,
    estimatedCostUsd: estimateTokenCostUsd(model, promptTokens, outputTokens, thoughtTokens),
  };
}

function extractBase64FromDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([a-zA-Z0-9+/=\s]+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1],
    data: match[2].replace(/\s+/g, ''),
  };
}

/**
 * Computes line-level diff stats and a compact human-readable diff preview hunk.
 */
export function computeFileDiffSummaries(
  beforeFiles: ProjectFile[],
  patchedFiles: Array<{ path: string; content: string }>
): FileDiffSummary[] {
  const beforeMap = new Map(beforeFiles.map((f) => [f.path, f.content]));
  const summaries: FileDiffSummary[] = [];

  for (const patched of patchedFiles) {
    const cleanPath = patched.path.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
    const oldContent = beforeMap.get(cleanPath);

    if (oldContent === undefined) {
      const newLines = patched.content.split('\n');
      summaries.push({
        path: cleanPath,
        action: 'added',
        addedLines: newLines.length,
        removedLines: 0,
        previewHunk: newLines
          .slice(0, 10)
          .map((l) => `+ ${l}`)
          .join('\n'),
      });
      continue;
    }

    if (oldContent === patched.content) continue;

    const oldLines = oldContent.split('\n');
    const newLines = patched.content.split('\n');
    const oldSet = new Map<string, number>();
    for (const l of oldLines) oldSet.set(l, (oldSet.get(l) ?? 0) + 1);

    const newSet = new Map<string, number>();
    for (const l of newLines) newSet.set(l, (newSet.get(l) ?? 0) + 1);

    let added = 0;
    let removed = 0;
    const hunkLines: string[] = [];

    const maxLen = Math.max(oldLines.length, newLines.length);
    for (let i = 0; i < maxLen; i++) {
      const o = oldLines[i];
      const n = newLines[i];
      if (o === n) continue;
      if (o !== undefined && (newSet.get(o) ?? 0) === 0) {
        removed++;
        if (hunkLines.length < 14) hunkLines.push(`- ${o}`);
      } else if (o !== undefined && n !== undefined && o !== n) {
        removed++;
        if (hunkLines.length < 14) hunkLines.push(`- ${o}`);
      }
      if (n !== undefined && (oldSet.get(n) ?? 0) === 0) {
        added++;
        if (hunkLines.length < 14) hunkLines.push(`+ ${n}`);
      } else if (o !== undefined && n !== undefined && o !== n) {
        added++;
        if (hunkLines.length < 14) hunkLines.push(`+ ${n}`);
      }
    }

    summaries.push({
      path: cleanPath,
      action: 'modified',
      addedLines: Math.max(added, 1),
      removedLines: removed,
      previewHunk: hunkLines.join('\n') || '(formatting or inline change)',
    });
  }

  return summaries;
}

/**
 * Selects ONLY the relevant source files from the project VFS based on the user's edit instruction
 * and optional Select-Element-to-Edit context, so Gemini never rewrites unrelated components.
 */
function selectRelevantFilesForEdit(
  allFiles: ProjectFile[],
  instruction: string,
  entryFile: string,
  selectedElement?: SelectedElementContext | null
): ProjectFile[] {
  const codeFiles = allFiles.filter((f) => f.kind !== 'ASSET');
  if (codeFiles.length <= 4) return codeFiles;

  const scores = new Map<string, number>();
  const lowerInst = instruction.toLowerCase();
  const tokens = lowerInst
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !['the', 'and', 'for', 'with', 'change', 'make', 'update', 'this', 'that'].includes(t));

  const isGlobalStyleEdit = /\b(font|typography|theme|dark|light|color|palette|background|global|body|all|spacing|poppins|inter|roboto|jakarta|montserrat)\b/i.test(
    instruction
  );

  for (const file of codeFiles) {
    let score = 0;
    const lowerPath = file.path.toLowerCase();
    const lowerContent = file.content.toLowerCase();

    // Strong boost if Select-Element-to-Edit identified exact source file
    if (selectedElement?.sourceFileHint) {
      const hint = selectedElement.sourceFileHint.toLowerCase();
      if (lowerPath === hint || lowerPath.endsWith(`/${hint}`)) {
        score += 100;
      }
    }

    // Match text/classes from selected element inside file contents
    if (selectedElement?.textPreview && selectedElement.textPreview.length >= 4) {
      const snippet = selectedElement.textPreview.slice(0, 48).toLowerCase();
      if (lowerContent.includes(snippet)) score += 60;
    }
    if (selectedElement?.selector) {
      const selParts = selectedElement.selector
        .split(/[\s>#.:]+/)
        .filter((p) => p.length >= 3);
      for (const sp of selParts) {
        if (lowerContent.includes(sp.toLowerCase())) score += 10;
      }
    }

    // Keyword match against file path & content
    for (const tok of tokens) {
      if (lowerPath.includes(tok)) score += 28;
      if (lowerContent.includes(tok)) score += 6;
    }

    // Global font/color changes need CSS tokens + entry/HTML files
    if (isGlobalStyleEdit && (file.path.endsWith('.css') || file.path.endsWith('.html') || file.path === entryFile)) {
      score += 35;
    }

    // Entry file small baseline so imports/routing remain coherent if needed
    if (file.path === entryFile) score += 8;

    scores.set(file.path, score);
  }

  const ranked = [...codeFiles].sort((a, b) => (scores.get(b.path) ?? 0) - (scores.get(a.path) ?? 0));
  const picked = ranked.filter((f) => (scores.get(f.path) ?? 0) > 0).slice(0, 5);
  return picked.length > 0 ? picked : ranked.slice(0, 3);
}

export async function runAiWebsiteEdit(params: {
  projectId: string;
  instruction: string;
  selectedElement?: SelectedElementContext | null;
  userId: string;
}) {
  const bundle = getProjectBundle(params.projectId);
  if (!bundle || bundle.files.length === 0 || !bundle.entryFile) {
    throw new Error('Generate website code before running AI edits.');
  }

  const config = getServerConfig();
  const model = config.geminiModel;
  const ai = getGeminiClient();

  const relevantFiles = selectRelevantFilesForEdit(
    bundle.files,
    params.instruction,
    bundle.entryFile,
    params.selectedElement
  );

  const fileTree = bundle.files
    .map((f) => `- ${f.path}${f.isEntryPoint ? ' (entry)' : ''}${f.kind === 'ASSET' ? ' [binary asset]' : ''}`)
    .join('\n');

  const filesBlock = relevantFiles
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}\n--- END FILE ---`)
    .join('\n\n');

  const elementBlock = params.selectedElement
    ? [
        'SELECTED TARGET ELEMENT (EDIT ONLY THIS ELEMENT AND ITS DIRECT STYLES/MARKUP):',
        `- CSS Selector: ${params.selectedElement.selector}`,
        `- Tag: <${params.selectedElement.tagName}>`,
        `- Source File Hint: ${params.selectedElement.sourceFileHint ?? 'infer from outerHTML'}`,
        `- Visible Text: "${params.selectedElement.textPreview}"`,
        `- Computed Styles: color=${params.selectedElement.computedStyles.color}, bg=${params.selectedElement.computedStyles.backgroundColor}, font=${params.selectedElement.computedStyles.fontFamily} ${params.selectedElement.computedStyles.fontSize} weight ${params.selectedElement.computedStyles.fontWeight}, radius=${params.selectedElement.computedStyles.borderRadius}`,
        `- Outer HTML:\n${params.selectedElement.outerHtml}`,
      ].join('\n')
    : 'No single element selected — apply the instruction cleanly to the matching section/styles.';

  const prompt = [
    `USER EDIT INSTRUCTION: "${params.instruction}"`,
    '',
    elementBlock,
    '',
    `FRAMEWORK: ${bundle.project.frameworkId}`,
    `ENTRY FILE: ${bundle.entryFile}`,
    '',
    'FULL PROJECT FILE TREE (for import awareness — DO NOT modify unrelated files):',
    fileTree,
    '',
    'RELEVANT FILES PROVIDED FOR SURGICAL EDITING:',
    filesBlock,
    '',
    'STRICT EDITING RULES:',
    '1. Return ONLY the minimal files in "patchedFiles" that require changes to fulfill the instruction. Preserve all unrelated components, layout sections, and copy untouched.',
    '2. If changing a Google Font (e.g., Poppins, Playfair Display, DM Sans), load it via @import url("https://fonts.googleapis.com/css2?family=...") in the CSS file AND apply font-family on the target elements.',
    '3. Keep all imports valid against the FULL PROJECT FILE TREE and only use allowed packages (react, react-dom/client, lucide-react, next/link, next/image).',
    '4. Never truncate code or leave "// ... rest of file" placeholders—each file in patchedFiles must be complete valid source code.',
  ].join('\n');

  const { response: resp, modelUsed } = await generateContentWithResilience({
    ai,
    primaryModel: model,
    contents: prompt,
    config: {
      systemInstruction:
        'You are a surgical frontend code editor for PixelForge AI. You apply targeted user instructions to existing multi-file web projects without regenerating or altering unrelated components. Return strictly valid JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: AI_EDIT_RESPONSE_SCHEMA,
    },
    label: 'ai_edit',
  });

  const rawText = resp.text?.trim() ?? '';
  const parsed = AiEditResponseZod.parse(JSON.parse(stripFences(rawText)));
  const tokenUsage = buildTokenUsage(modelUsed, resp);

  const beforeFiles = bundle.files;
  const diffSummary = computeFileDiffSummaries(beforeFiles, parsed.patchedFiles);

  let updatedFiles = patchProjectFiles(params.projectId, parsed.patchedFiles);
  const googleFonts = bundle.designSpec
    ? Array.from(
        new Set(bundle.designSpec.typographyTokens.map((t) => t.googleFontMatch).filter(Boolean))
      )
    : [];

  let buildResult = await buildAndValidateProject({
    files: updatedFiles,
    frameworkId: bundle.project.frameworkId,
    entryFile: bundle.entryFile,
    googleFonts,
  });
  setProjectBuildResult(params.projectId, buildResult);

  const changedPaths = diffSummary.map((d) => d.path);
  const versionMeta = recordProjectVersion({
    projectId: params.projectId,
    source: 'AI_EDIT',
    label: params.instruction.slice(0, 48),
    summary: parsed.summary,
    changedPaths,
    files: updatedFiles,
    entryFile: bundle.entryFile,
    dependencies: bundle.dependencies,
  });

  const now = new Date().toISOString();
  const userMsg: AiEditChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    content: params.instruction,
    createdAt: now,
    selectedElement: params.selectedElement ?? null,
  };
  const assistantMsg: AiEditChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    content: parsed.summary,
    createdAt: new Date().toISOString(),
    diffSummary,
    versionId: versionMeta.id,
    tokenUsage,
  };

  appendProjectChatMessage(params.projectId, userMsg);
  appendProjectChatMessage(params.projectId, assistantMsg);

  if (buildResult.success) {
    await recordSuccessfulUsageAndDeductCredits({
      uid: params.userId,
      idempotencyKey: `ai_edit:${versionMeta.id}`,
      eventType: 'AI_EDIT',
      projectId: params.projectId,
      jobId: versionMeta.id,
      frameworkId: bundle.project.frameworkId,
      tokenUsage,
      note: `AI chat edit (${changedPaths.length} files)`,
    });
  }

  recordDirectUsage({
    userId: params.userId,
    projectId: params.projectId,
    eventType: 'ITERATION_REFINEMENT' as any,
    frameworkId: bundle.project.frameworkId,
    tokenUsage,
    metadata: {
      action: 'ai_chat_edit',
      changedFiles: changedPaths.length,
      targetedElement: Boolean(params.selectedElement),
    },
  });

  return {
    files: updatedFiles,
    buildResult,
    diffSummary,
    assistantMessage: parsed.summary,
    version: versionMeta,
    versionState: getProjectVersionState(params.projectId),
    chatMessages: getProjectChatMessages(params.projectId),
    tokenUsage,
  };
}

export async function runGeminiAccuracyCritique(params: {
  projectId: string;
  capturedPreviewDataUrl: string;
  overallScore: number;
  breakdown: AccuracyBreakdown;
  pixelMetrics: AccuracyPixelMetrics;
  diffRegions: AccuracyDiffRegion[];
  userId: string;
}): Promise<{
  summary: string;
  differences: AccuracyWrittenDifference[];
  tokenUsage: TokenUsageMetrics;
}> {
  const bundle = getProjectBundle(params.projectId);
  const referenceBinary = getStoredScreenshotBinary(params.projectId);
  if (!bundle || !referenceBinary) {
    throw new Error('Reference screenshot not available for this project.');
  }

  const captured = extractBase64FromDataUrl(params.capturedPreviewDataUrl);
  if (!captured) {
    throw new Error('Invalid captured preview screenshot data URL.');
  }

  const config = getServerConfig();
  const model = config.geminiModel;
  const ai = getGeminiClient();

  const prompt = [
    'Compare IMAGE 1 (Original Reference UI Screenshot) against IMAGE 2 (Generated Website Preview Screenshot).',
    '',
    'REAL CANVAS PIXEL ANALYSIS METRICS ALREADY COMPUTED:',
    `- Overall Estimated Score: ${params.overallScore}/100`,
    `- Breakdown: ${JSON.stringify(params.breakdown)}`,
    `- Raw Pixel Metrics: ${JSON.stringify(params.pixelMetrics)}`,
    `- Highest-Divergence Regions: ${JSON.stringify(params.diffRegions.slice(0, 6))}`,
    '',
    'Describe the most impactful concrete visual differences across layout, color, typography, positioning, spacing, image placement, and proportions.',
    'For each difference, state the exact region, what differs visually between Image 1 and Image 2, and a concrete CSS/Tailwind/markup fix.',
    'Be honest and grounded strictly in what is visible in the two images.',
  ].join('\n');

  const { response: resp, modelUsed } = await generateContentWithResilience({
    ai,
    primaryModel: model,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: referenceBinary.mimeType,
            data: referenceBinary.buffer.toString('base64'),
          },
        },
        {
          inlineData: {
            mimeType: captured.mimeType,
            data: captured.data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      systemInstruction:
        'You are a precision UI visual QA engineer comparing a reference design screenshot against a rendered web implementation. Report objective visual discrepancies concisely in structured JSON.',
      responseMimeType: 'application/json',
      responseSchema: ACCURACY_CRITIQUE_SCHEMA,
    },
    label: 'accuracy_critique',
  });

  const parsed = AccuracyCritiqueZod.parse(JSON.parse(stripFences(resp.text ?? '')));
  const tokenUsage = buildTokenUsage(modelUsed, resp);

  await recordSuccessfulUsageAndDeductCredits({
    uid: params.userId,
    idempotencyKey: `critique:${params.projectId}:${Date.now()}`,
    eventType: 'ACCURACY_CRITIQUE',
    projectId: params.projectId,
    jobId: null,
    frameworkId: bundle.project.frameworkId,
    tokenUsage,
    note: `Multimodal visual critique (score ${params.overallScore}%)`,
  });

  recordDirectUsage({
    userId: params.userId,
    projectId: params.projectId,
    eventType: 'DESIGN_ANALYSIS' as any,
    frameworkId: bundle.project.frameworkId,
    tokenUsage,
    metadata: {
      action: 'accuracy_critique',
      overallScore: params.overallScore,
    },
  });

  return {
    summary: parsed.summary,
    differences: parsed.differences,
    tokenUsage,
  };
}

export async function runAccuracyImprovementPass(params: {
  projectId: string;
  iteration: number;
  capturedPreviewDataUrl: string;
  overallScore: number;
  breakdown: AccuracyBreakdown;
  diffRegions: AccuracyDiffRegion[];
  writtenDifferences: AccuracyWrittenDifference[];
  userId: string;
}) {
  const bundle = getProjectBundle(params.projectId);
  const referenceBinary = getStoredScreenshotBinary(params.projectId);
  if (!bundle || !referenceBinary || bundle.files.length === 0 || !bundle.entryFile) {
    throw new Error('Project files or reference screenshot are unavailable.');
  }

  const captured = extractBase64FromDataUrl(params.capturedPreviewDataUrl);
  if (!captured) {
    throw new Error('Invalid captured preview screenshot data URL.');
  }

  const config = getServerConfig();
  const model = config.geminiModel;
  const ai = getGeminiClient();

  const codeFiles = bundle.files.filter((f) => f.kind !== 'ASSET');
  // Send up to 6 key layout/style/component files so Gemini can refine visual fidelity cleanly
  const targetFiles = codeFiles.slice(0, 6);
  const filesBlock = targetFiles
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}\n--- END FILE ---`)
    .join('\n\n');

  const prompt = [
    `DESIGN ACCURACY REFINEMENT PASS #${params.iteration}`,
    'IMAGE 1 is the Original Reference Screenshot. IMAGE 2 is the Current Generated Website Preview.',
    '',
    `CURRENT ESTIMATED ACCURACY SCORE: ${params.overallScore}/100`,
    `BREAKDOWN: ${JSON.stringify(params.breakdown)}`,
    '',
    'HIGHEST-DIVERGENCE PIXEL REGIONS:',
    JSON.stringify(params.diffRegions.slice(0, 6), null, 2),
    '',
    'IDENTIFIED VISUAL DIFFERENCES TO FIX:',
    JSON.stringify(params.writtenDifferences.slice(0, 8), null, 2),
    '',
    'ALL PROJECT FILE PATHS:',
    bundle.files.map((f) => `- ${f.path}`).join('\n'),
    '',
    'CURRENT PROJECT CODE:',
    filesBlock,
    '',
    'INSTRUCTIONS:',
    '1. Carefully compare IMAGE 1 (reference) and IMAGE 2 (current preview) focusing on the lowest-scoring categories and highest-divergence regions.',
    '2. Patch ONLY the files needed to bring colors, background shades, typography sizes/weights, section proportions, spacing, padding, alignment, border radii, and visual hierarchy closer to IMAGE 1.',
    '3. Preserve all exact visible text and valid asset paths. Never use the reference screenshot as a background image.',
    '4. Ensure valid TypeScript/JSX/HTML/CSS with zero broken imports.',
  ].join('\n');

  const { response: resp, modelUsed } = await generateContentWithResilience({
    ai,
    primaryModel: model,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: referenceBinary.mimeType,
            data: referenceBinary.buffer.toString('base64'),
          },
        },
        {
          inlineData: {
            mimeType: captured.mimeType,
            data: captured.data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      systemInstruction:
        'You are a pixel-precision frontend visual fidelity engineer. Patch only the necessary files so the generated website closely matches the reference screenshot. Return strictly valid JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: AI_EDIT_RESPONSE_SCHEMA,
    },
    label: 'accuracy_improve',
  });

  const parsed = AiEditResponseZod.parse(JSON.parse(stripFences(resp.text ?? '')));
  const tokenUsage = buildTokenUsage(modelUsed, resp);

  const beforeFiles = bundle.files;
  const diffSummary = computeFileDiffSummaries(beforeFiles, parsed.patchedFiles);
  const updatedFiles = patchProjectFiles(params.projectId, parsed.patchedFiles);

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
  setProjectBuildResult(params.projectId, buildResult);

  const changedPaths = diffSummary.map((d) => d.path);
  const versionMeta = recordProjectVersion({
    projectId: params.projectId,
    source: 'ACCURACY_IMPROVEMENT',
    label: `Accuracy pass #${params.iteration} (from ${params.overallScore}%)`,
    summary: parsed.summary,
    changedPaths,
    files: updatedFiles,
    entryFile: bundle.entryFile,
    dependencies: bundle.dependencies,
  });

  if (buildResult.success) {
    await recordSuccessfulUsageAndDeductCredits({
      uid: params.userId,
      idempotencyKey: `accuracy_improve:${versionMeta.id}`,
      eventType: 'ACCURACY_IMPROVEMENT',
      projectId: params.projectId,
      jobId: versionMeta.id,
      frameworkId: bundle.project.frameworkId,
      tokenUsage,
      note: `Accuracy improvement pass #${params.iteration}`,
    });
  }

  recordDirectUsage({
    userId: params.userId,
    projectId: params.projectId,
    eventType: 'ITERATION_REFINEMENT' as any,
    frameworkId: bundle.project.frameworkId,
    tokenUsage,
    metadata: {
      action: 'accuracy_improvement',
      iteration: params.iteration,
      beforeScore: params.overallScore,
      changedFiles: changedPaths.length,
    },
  });

  return {
    files: updatedFiles,
    buildResult,
    diffSummary,
    changedPaths,
    summary: parsed.summary,
    version: versionMeta,
    versionState: getProjectVersionState(params.projectId),
    tokenUsage,
  };
}
