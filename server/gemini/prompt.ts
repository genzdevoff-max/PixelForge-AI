import type { MeasuredImageMetrics, PixelBoundingBox } from '../../src/types/index.ts';
import type { GriddedSectionCrop } from '../services/pixelAnalyzer.ts';

export const DESIGN_ANALYSIS_SYSTEM_INSTRUCTION = `You are a precision UI reverse-engineering and design-specification analyzer for PixelForge AI.

Your sole job is to inspect the provided UI design screenshot and measured ground-truth pixel data, and produce a faithful, strictly structured JSON specification describing EXACTLY what is visible.

MANDATORY FIDELITY RULES:
1. MEASURE, DO NOT GUESS: Always anchor dimensions, colors, and section vertical spans directly to the MEASURED GROUND-TRUTH PIXEL DATA provided in the prompt. Never approximate or substitute generic Tailwind colors when exact sampled hex colors are given.
2. DO NOT REDESIGN: Never improve, simplify, modernize, or alter the layout, aesthetic, or visual structure of the screenshot.
3. EXACT COORDINATE GRID POSITIONING: When a pixel coordinate grid overlay is present (labeled x0, x100, x200... and y0, y100, y200... in full-page coordinates), read the exact x, y, width, and height in pixels directly off the grid lines.
4. PRESERVE VISIBLE TEXT VERBATIM: Copy all visible headings, labels, navigation links, button captions, paragraphs, numbers, prices, stats, badges, and footer text character-for-character—preserving exact spelling, capitalization, currency symbols, and punctuation. Do NOT paraphrase, truncate, or invent copy. If an element has no visible text, set visibleText to null.
5. TYPOGRAPHY & FONT MATCHING: Record exact font size in px, fontWeight (100-900), unitless lineHeight, letterSpacing (e.g. "-0.02em", "0px", "0.06em"), textAlign, and exact textColor hex. Identify the closest Google Font in googleFontMatch and provide a clean CSS fallbackStack (e.g. "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif").
6. ASSET CLASSIFICATION & CROPPING BOXES: List every distinct visual asset (logos, photos, product images, illustrations, avatars, charts, standalone icons). Provide tight bounding boxes (both pixelBox and normalized 0..1000 boundingBox).
   - Mark extractionStatus "extractable" ONLY when the asset can be cropped directly without cutting through overlapping UI text or controls.
   - Mark extractionStatus "needs_placeholder" when it has overlaid text/buttons, is a full-bleed background behind copy, or cannot be cleanly isolated.

Return strictly valid JSON conforming to the provided responseSchema.`;

export const SECTION_SLICE_SYSTEM_INSTRUCTION = `You are a pixel-accurate UI section analyzer for PixelForge AI.

You are given TWO images:
- Image 1: The FULL website screenshot (for overall page context and color/font consistency).
- Image 2: A zoomed HORIZONTAL SECTION CROP covering a specific Y-range of the page, overlaid with a labeled pixel coordinate grid (vertical lines every gridStepPx labeled x100, x200...; horizontal lines in FULL-PAGE Y coordinates labeled y100, y200...).

RULES:
1. Analyze ONLY the UI content inside the horizontal slice Y-range shown in Image 2. Do NOT duplicate elements from outside this slice.
2. Read exact FULL-PAGE pixel coordinates (pixelBox: { x, y, width, height }) directly from the coordinate grid lines on Image 2. Notice that the Y labels on Image 2 are ALREADY in full-page pixel coordinates!
3. Use the MEASURED GROUND-TRUTH HEX COLORS provided in the prompt for backgroundColor, textColor, buttons, and borders—do NOT guess colors when measured hexes match what you see.
4. Extract EVERY visible text string inside this slice verbatim (headings, nav items, buttons, badges, card titles, body copy, metrics, prices, inputs, footer links) with exact per-element fontSizePx, fontWeight, lineHeight, letterSpacing, textAlign, textColor, backgroundColor, borderRadiusPx, and border.
5. Never invent hidden elements or placeholder text that is not visibly rendered inside Image 2.
6. If the slice contains more than one distinct visual section (e.g., a top navigation bar stacked directly above a hero band), output each as its own section in top-to-bottom order. Otherwise output 1 section covering the slice.

Return strictly valid JSON matching the provided responseSchema.`;

export const OCR_CROSS_CHECK_SYSTEM_INSTRUCTION = `You are a strict visual OCR auditor for PixelForge AI.

Your job is to inspect the original UI screenshot and verify EVERY extracted visible text string character-by-character against what is actually rendered in the screenshot.

STRICT AUDIT RULES:
1. Check spelling, capitalization, punctuation, numbers, currency symbols, dates, abbreviations, and line breaks.
2. Only add an entry to "corrections" when the extracted visibleText does NOT exactly match the screenshot.
3. If an extracted string was hallucinated (does not appear in the screenshot at that location), set correctedText to null.
4. Do NOT rewrite or "improve" grammar—match the exact characters visible in the screenshot.
5. If a clearly visible heading, nav link, CTA button, metric, or label in the screenshot was completely omitted from the extracted list, add it to "missedTextItems" (up to 10 most important items) with its approximate full-page pixelBox.
6. If all text already matches verbatim, return verified: true with empty corrections and empty missedTextItems.

Return strictly valid JSON matching the provided responseSchema.`;

export function formatMeasuredMetricsForPrompt(metrics: MeasuredImageMetrics): string {
  const paletteLines = metrics.dominantColors
    .map((c) => `  - ${c.hex} (${c.percentage}% of pixels, likely role: ${c.role})`)
    .join('\n');

  const boundaryLines = metrics.detectedBoundaries
    .map(
      (b) =>
        `  - Slice ${b.index + 1}: y=${b.yStartPx}..${b.yEndPx}px (height=${b.heightPx}px, ${b.yStartPct}%..${b.yEndPct}%, dominantBg=${b.dominantBgHex})`
    )
    .join('\n');

  return [
    'MEASURED GROUND-TRUTH PIXEL DATA (computed directly from raw image pixels — USE THESE EXACT VALUES, DO NOT GUESS):',
    `- Exact image dimensions: ${metrics.widthPx}px wide × ${metrics.heightPx}px tall`,
    `- Coordinate grid step: ${metrics.gridStepPx}px`,
    `- Sampled background hexes: ${metrics.backgroundColors.join(', ') || 'none'}`,
    `- Sampled text ink hexes: ${metrics.textColors.join(', ') || 'none'}`,
    `- Sampled button/CTA accent hexes: ${metrics.buttonColors.join(', ') || 'none'}`,
    `- Sampled border/divider hexes: ${metrics.borderColors.join(', ') || 'none'}`,
    '- K-means dominant color clusters:',
    paletteLines,
    '- Detected horizontal section boundaries (via row-wise variance + vertical edge detection):',
    boundaryLines,
  ].join('\n');
}

export function buildGlobalAnalysisPrompt(params: {
  metrics: MeasuredImageMetrics;
  targetFramework?: string;
}): string {
  const { metrics, targetFramework } = params;
  return [
    'Inspect the full attached UI screenshot and extract the GLOBAL design system specification (pageTitle, pageSummary, themeMode, colorTokens, gradients, typographyTokens with Google Font matches & fallbackStack, spacingScalePx, borderRadiusScalePx, borders, shadows, reusableComponents, assets, and visualHierarchyNotes).',
    '',
    formatMeasuredMetricsForPrompt(metrics),
    '',
    targetFramework
      ? `Target downstream framework context (for component taxonomy awareness only — do NOT alter visual fidelity): ${targetFramework}.`
      : '',
    'CRITICAL REQUIREMENTS:',
    '1. Anchor colorTokens hex values to the measured ground-truth hexes above wherever they match visible UI surfaces, text, buttons, and borders.',
    '2. For every typographyToken, specify the closest real Google Font in googleFontMatch (e.g. "Inter", "Plus Jakarta Sans", "DM Sans", "Poppins", "Playfair Display", "Space Grotesk", "JetBrains Mono") AND a complete CSS fallbackStack.',
    `3. For every visual asset (logo, photo, avatar, illustration, chart), provide tight bounding boxes in BOTH pixelBox (0..${metrics.widthPx} × 0..${metrics.heightPx}) and normalized 0..1000 boundingBox.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildSectionSlicePrompt(params: {
  crop: GriddedSectionCrop;
  totalSlices: number;
  metrics: MeasuredImageMetrics;
  targetFramework?: string;
}): string {
  return buildSectionSliceBatchPrompt({
    crops: [params.crop],
    totalSlices: params.totalSlices,
    metrics: params.metrics,
    targetFramework: params.targetFramework,
  });
}

export function buildSectionSliceBatchPrompt(params: {
  crops: GriddedSectionCrop[];
  totalSlices: number;
  metrics: MeasuredImageMetrics;
  targetFramework?: string;
}): string {
  const { crops, totalSlices, metrics, targetFramework } = params;
  const firstCrop = crops[0];
  const lastCrop = crops[crops.length - 1];
  const yMin = firstCrop?.yStartPx ?? 0;
  const yMax = lastCrop?.yEndPx ?? metrics.heightPx;

  const cropListLines = crops.map(
    (crop, idx) =>
      `- Image ${idx + 2}: HORIZONTAL SLICE ${crop.index + 1} of ${totalSlices} — full-page Y-range y=${crop.yStartPx}..${crop.yEndPx}px (height=${crop.heightPx}px, dominantBg=${crop.dominantBgHex}, ${crop.gridStepPx}px full-page coordinate grid overlay)`
  );

  return [
    `Analyze ${
      crops.length === 1
        ? `HORIZONTAL SLICE ${firstCrop.index + 1} of ${totalSlices} shown in Image 2`
        : `the ${crops.length} consecutive HORIZONTAL SLICES shown in Images 2..${crops.length + 1}`
    } (with Image 1 provided as full-page context).`,
    `Combined full-page Y-range covered by this batch: y = ${yMin}px to y = ${yMax}px (full page = ${metrics.widthPx}px × ${metrics.heightPx}px).`,
    '',
    'ATTACHED GRIDDED SECTION CROPS IN THIS CALL:',
    ...cropListLines,
    '',
    formatMeasuredMetricsForPrompt(metrics),
    '',
    targetFramework ? `Downstream framework context: ${targetFramework}.` : '',
    'SLICE EXTRACTION INSTRUCTIONS:',
    `1. Analyze ONLY the UI content inside y=${yMin}..${yMax}px shown in the gridded crop image(s). Do NOT include sections outside this Y-range.`,
    `2. Read exact FULL-PAGE pixel coordinates (pixelBox: { x, y, width, height }) directly from the ${metrics.gridStepPx}px labeled coordinate grid lines on the crop image(s). Notice the Y labels are ALREADY in full-page pixel coordinates!`,
    '3. Output sections in strict top-to-bottom order covering every distinct visual section inside this batch (e.g., header, hero, features, pricing, footer).',
    '4. Record EVERY visible text element verbatim (do not skip nav links, subtle subtitles, badges, metrics, pricing figures, button labels, or footer items).',
    '5. For every text element, populate styles.fontSizePx, styles.fontWeight, styles.lineHeight, styles.letterSpacing, styles.textAlign, and styles.textColor accurately.',
    '6. Use the measured ground-truth hex colors for backgrounds, cards, buttons, borders, and text whenever visible.',
    `7. Keep element IDs clean and unique within this batch (e.g. "b${firstCrop.index + 1}_heading_1", "b${firstCrop.index + 1}_btn_cta").`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildOcrCrossCheckPrompt(params: {
  extractedTextNodes: Array<{
    elementId: string;
    sectionName: string;
    kind: string;
    visibleText: string;
    pixelBox: PixelBoundingBox;
  }>;
  metrics: MeasuredImageMetrics;
}): string {
  const serialized = JSON.stringify(params.extractedTextNodes, null, 2);
  return [
    `Perform a strict character-by-character OCR cross-check of the extracted text nodes below against the attached original screenshot (${params.metrics.widthPx}×${params.metrics.heightPx}px).`,
    '',
    'EXTRACTED TEXT NODES TO VERIFY:',
    serialized,
    '',
    'Return ONLY actual discrepancies in "corrections" and any clearly missed visible text in "missedTextItems".',
  ].join('\n');
}

export function buildInitialAnalysisPrompt(params: {
  imageWidthPx?: number;
  imageHeightPx?: number;
  targetFramework?: string;
  metrics?: MeasuredImageMetrics;
}): string {
  const dimensionsLine =
    params.imageWidthPx && params.imageHeightPx
      ? `Source screenshot pixel dimensions: ${params.imageWidthPx}px wide by ${params.imageHeightPx}px tall.`
      : 'Estimate the viewport pixel dimensions from the screenshot proportions.';

  const frameworkLine = params.targetFramework
    ? `Target downstream framework context (for component taxonomy awareness only — do NOT alter visual fidelity): ${params.targetFramework}.`
    : '';

  return [
    'Analyze the attached UI screenshot and output the complete DesignSpec JSON.',
    dimensionsLine,
    frameworkLine,
    params.metrics ? `\n${formatMeasuredMetricsForPrompt(params.metrics)}\n` : '',
    'Provide BOTH exact pixelBox (in full-page pixels) AND normalized 0..1000 bounding boxes for all sections, elements, and assets.',
    'Include fallbackStack for every typographyToken, plus lineHeight and letterSpacing for every text element.',
    'Ensure every visible section from top to bottom is captured in sectionOrder and sections.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildValidationRetryPrompt(validationErrors: string, previousJson: string): string {
  const truncatedPrevious =
    previousJson.length > 6000
      ? `${previousJson.slice(0, 6000)}\n... [truncated]`
      : previousJson;

  return [
    'Your previous JSON output failed strict schema validation. Fix EVERY listed validation error while preserving 100% fidelity to the attached screenshot.',
    '',
    'Validation errors:',
    validationErrors,
    '',
    'Previous output snippet:',
    truncatedPrevious,
    '',
    'Return ONLY the corrected, valid JSON object matching the responseSchema.',
  ].join('\n');
}
