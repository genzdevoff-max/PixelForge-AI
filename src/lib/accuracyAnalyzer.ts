import type {
  AccuracyBreakdown,
  AccuracyDiffRegion,
  AccuracyPixelMetrics,
  AccuracyReport,
  AccuracyWrittenDifference,
} from '../types';

export const ACCURACY_DISCLAIMER =
  'Estimate only: this 0–100 score is computed from canvas pixel similarity metrics (SSIM, edge gradients, color histograms, and section density) plus optional multimodal critique. It is an engineering estimate and not a guarantee of pixel-perfect accuracy.';

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode screenshot image onto canvas.'));
    img.src = src;
  });
}

/**
 * Renders the generated preview HTML inside an isolated offscreen sandbox iframe
 * at the EXACT width of the reference image and captures a real PNG via html2canvas-pro.
 */
export function captureSandboxPreviewScreenshot(params: {
  previewHtml: string;
  targetWidth: number;
  targetHeight: number;
  timeoutMs?: number;
}): Promise<{ dataUrl: string; width: number; height: number }> {
  const width = Math.max(320, Math.min(1920, Math.round(params.targetWidth || 1440)));
  const height = Math.max(480, Math.min(3600, Math.round(params.targetHeight || 900)));
  const timeoutMs = params.timeoutMs ?? 20_000;
  const requestId = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0px';
    iframe.style.width = `${width}px`;
    iframe.style.height = `${height}px`;
    iframe.style.border = '0';
    iframe.style.opacity = '0.01';
    iframe.style.pointerEvents = 'none';

    let settled = false;
    let captureTriggered = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(timer);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const triggerCapture = () => {
      if (captureTriggered || settled || !iframe.contentWindow) return;
      captureTriggered = true;
      iframe.contentWindow.postMessage(
        {
          source: 'pixelforge-host',
          type: 'capture-screenshot',
          requestId,
          width,
          height,
        },
        '*'
      );
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data = event.data as {
        source?: string;
        type?: string;
        requestId?: string;
        dataUrl?: string;
        width?: number;
        height?: number;
        error?: string;
      } | null;

      if (!data || data.source !== 'pixelforge-sandbox') return;

      if (data.type === 'ready') {
        // Give Tailwind CDN & fonts a brief settle window after load before capture
        window.setTimeout(triggerCapture, 450);
        return;
      }

      if (data.type === 'screenshot-captured' && data.requestId === requestId && data.dataUrl) {
        settled = true;
        cleanup();
        resolve({
          dataUrl: data.dataUrl,
          width: data.width || width,
          height: data.height || height,
        });
        return;
      }

      if (data.type === 'screenshot-error' && data.requestId === requestId) {
        settled = true;
        cleanup();
        reject(new Error(data.error || 'Sandbox screenshot capture failed.'));
      }
    };

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Timed out waiting for isolated sandbox screenshot capture.'));
      }
    }, timeoutMs);

    window.addEventListener('message', onMessage);

    iframe.onload = () => {
      // Fallback trigger if sandbox ready event wasn't received within 1.2s
      window.setTimeout(triggerCapture, 1200);
    };

    iframe.srcdoc = params.previewHtml;
    document.body.appendChild(iframe);
  });
}

function getRegionLabel(col: number, row: number, cols: number, rows: number): string {
  const vZone =
    row === 0
      ? 'Header / Top Bar'
      : row === 1
      ? 'Upper Hero Section'
      : row === rows - 1
      ? 'Footer / Bottom Band'
      : row < rows / 2
      ? 'Upper-Mid Content'
      : 'Lower-Mid Content';
  const hZone =
    col === 0
      ? 'Left'
      : col === cols - 1
      ? 'Right'
      : 'Center';
  return `${vZone} (${hZone})`;
}

/**
 * Computes real pixel-level visual fidelity metrics, 6x6 spatial diff regions,
 * and a perceptual diff heatmap canvas comparing Reference vs Captured Preview.
 */
export async function analyzeVisualAccuracy(params: {
  referenceDataUrl: string;
  capturedPreviewDataUrl: string;
}): Promise<AccuracyReport> {
  const [refImg, capImg] = await Promise.all([
    loadImage(params.referenceDataUrl),
    loadImage(params.capturedPreviewDataUrl),
  ]);

  const refNaturalW = refImg.naturalWidth || 1440;
  const refNaturalH = refImg.naturalHeight || 900;

  // Normalize analysis buffer to 420px wide preserving exact reference aspect ratio
  const workW = 420;
  const workH = Math.max(200, Math.min(840, Math.round((refNaturalH / refNaturalW) * workW)));

  const refCanvas = document.createElement('canvas');
  refCanvas.width = workW;
  refCanvas.height = workH;
  const refCtx = refCanvas.getContext('2d', { willReadFrequently: true });

  const capCanvas = document.createElement('canvas');
  capCanvas.width = workW;
  capCanvas.height = workH;
  const capCtx = capCanvas.getContext('2d', { willReadFrequently: true });

  if (!refCtx || !capCtx) {
    throw new Error('2D Canvas context is unavailable for pixel accuracy analysis.');
  }

  refCtx.fillStyle = '#FFFFFF';
  refCtx.fillRect(0, 0, workW, workH);
  refCtx.drawImage(refImg, 0, 0, workW, workH);

  // Align captured preview to top-left matching reference aspect ratio
  capCtx.fillStyle = '#FFFFFF';
  capCtx.fillRect(0, 0, workW, workH);
  const capAspectH = Math.round(((capImg.naturalHeight || workH) / (capImg.naturalWidth || workW)) * workW);
  capCtx.drawImage(capImg, 0, 0, workW, Math.max(workH, capAspectH));

  const refData = refCtx.getImageData(0, 0, workW, workH).data;
  const capData = capCtx.getImageData(0, 0, workW, workH).data;
  const totalPixels = workW * workH;

  // Luminance buffers + 3D 8x8x8 Color Histograms (512 bins) + saturation buffers
  const refLum = new Float32Array(totalPixels);
  const capLum = new Float32Array(totalPixels);
  const refHist = new Float32Array(512);
  const capHist = new Float32Array(512);
  const refSat = new Float32Array(totalPixels);
  const capSat = new Float32Array(totalPixels);

  // Diff heatmap canvas
  const heatCanvas = document.createElement('canvas');
  heatCanvas.width = workW;
  heatCanvas.height = workH;
  const heatCtx = heatCanvas.getContext('2d');
  const heatImg = heatCtx ? heatCtx.createImageData(workW, workH) : null;

  // Estimate dominant background luminance per image using border pixels
  let refBgSum = 0;
  let capBgSum = 0;
  let borderCount = 0;

  for (let y = 0; y < workH; y++) {
    for (let x = 0; x < workW; x++) {
      const idx = y * workW + x;
      const p = idx * 4;

      const r1 = refData[p];
      const g1 = refData[p + 1];
      const b1 = refData[p + 2];
      const l1 = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;
      refLum[idx] = l1;

      const r2 = capData[p];
      const g2 = capData[p + 1];
      const b2 = capData[p + 2];
      const l2 = 0.299 * r2 + 0.587 * g2 + 0.114 * b2;
      capLum[idx] = l2;

      const bin1 = ((r1 >> 5) << 6) | ((g1 >> 5) << 3) | (b1 >> 5);
      const bin2 = ((r2 >> 5) << 6) | ((g2 >> 5) << 3) | (b2 >> 5);
      refHist[bin1] += 1;
      capHist[bin2] += 1;

      const max1 = Math.max(r1, g1, b1);
      const min1 = Math.min(r1, g1, b1);
      refSat[idx] = max1 > 0 ? (max1 - min1) / max1 : 0;

      const max2 = Math.max(r2, g2, b2);
      const min2 = Math.min(r2, g2, b2);
      capSat[idx] = max2 > 0 ? (max2 - min2) / max2 : 0;

      if (x < 6 || x >= workW - 6 || y < 6 || y >= workH - 6) {
        refBgSum += l1;
        capBgSum += l2;
        borderCount++;
      }

      // Render perceptual RGB diff onto heatmap (dim reference grayscale + blue/amber/crimson diff)
      if (heatImg) {
        const dr = r1 - r2;
        const dg = g1 - g2;
        const db = b1 - b2;
        const dist = Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) / 255;
        const baseGray = Math.round(l1 * 0.35);

        let hr = baseGray;
        let hg = baseGray;
        let hb = baseGray;
        if (dist > 0.32) {
          // High divergence: crimson
          const t = Math.min(1, (dist - 0.32) / 0.45);
          hr = Math.round(baseGray * (1 - t) + 239 * t);
          hg = Math.round(baseGray * (1 - t) + 68 * t);
          hb = Math.round(baseGray * (1 - t) + 68 * t);
        } else if (dist > 0.14) {
          // Medium divergence: amber
          const t = Math.min(1, (dist - 0.14) / 0.18);
          hr = Math.round(baseGray * (1 - t) + 245 * t);
          hg = Math.round(baseGray * (1 - t) + 158 * t);
          hb = Math.round(baseGray * (1 - t) + 11 * t);
        } else if (dist > 0.05) {
          // Mild divergence: electric blue tint
          const t = Math.min(1, (dist - 0.05) / 0.09) * 0.55;
          hr = Math.round(baseGray * (1 - t) + 59 * t);
          hg = Math.round(baseGray * (1 - t) + 130 * t);
          hb = Math.round(baseGray * (1 - t) + 246 * t);
        }

        heatImg.data[p] = hr;
        heatImg.data[p + 1] = hg;
        heatImg.data[p + 2] = hb;
        heatImg.data[p + 3] = 255;
      }
    }
  }

  if (heatCtx && heatImg) {
    heatCtx.putImageData(heatImg, 0, 0);
  }

  // 1. Color Histogram Similarity (Bhattacharyya coefficient across 512 quantized RGB bins)
  let bhatta = 0;
  for (let i = 0; i < 512; i++) {
    const p1 = refHist[i] / totalPixels;
    const p2 = capHist[i] / totalPixels;
    bhatta += Math.sqrt(p1 * p2);
  }
  const colorHistogramSimilarity = clampScore(bhatta * 100);

  // 2. Block SSIM (16x16 blocks)
  const blockSize = 16;
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let ssimSum = 0;
  let blockCount = 0;

  for (let by = 0; by + blockSize <= workH; by += blockSize) {
    for (let bx = 0; bx + blockSize <= workW; bx += blockSize) {
      let m1 = 0;
      let m2 = 0;
      const n = blockSize * blockSize;
      for (let dy = 0; dy < blockSize; dy++) {
        const rowOff = (by + dy) * workW + bx;
        for (let dx = 0; dx < blockSize; dx++) {
          m1 += refLum[rowOff + dx];
          m2 += capLum[rowOff + dx];
        }
      }
      m1 /= n;
      m2 /= n;

      let v1 = 0;
      let v2 = 0;
      let cov = 0;
      for (let dy = 0; dy < blockSize; dy++) {
        const rowOff = (by + dy) * workW + bx;
        for (let dx = 0; dx < blockSize; dx++) {
          const d1 = refLum[rowOff + dx] - m1;
          const d2 = capLum[rowOff + dx] - m2;
          v1 += d1 * d1;
          v2 += d2 * d2;
          cov += d1 * d2;
        }
      }
      v1 /= n;
      v2 /= n;
      cov /= n;

      const ssim =
        ((2 * m1 * m2 + C1) * (2 * cov + C2)) /
        ((m1 * m1 + m2 * m2 + C1) * (v1 + v2 + C2));
      ssimSum += Math.max(0, Math.min(1, ssim));
      blockCount++;
    }
  }
  const ssimScore = clampScore((blockCount > 0 ? ssimSum / blockCount : 0) * 100);

  // 3. Sobel Edge Map Correlation & High-Frequency Text Density
  let edgeDot = 0;
  let edgeMag1 = 0;
  let edgeMag2 = 0;
  let highFreq1 = 0;
  let highFreq2 = 0;

  for (let y = 1; y < workH - 1; y += 2) {
    for (let x = 1; x < workW - 1; x += 2) {
      const i = y * workW + x;
      const gx1 =
        -refLum[i - workW - 1] +
        refLum[i - workW + 1] -
        2 * refLum[i - 1] +
        2 * refLum[i + 1] -
        refLum[i + workW - 1] +
        refLum[i + workW + 1];
      const gy1 =
        -refLum[i - workW - 1] -
        2 * refLum[i - workW] -
        refLum[i - workW + 1] +
        refLum[i + workW - 1] +
        2 * refLum[i + workW] +
        refLum[i + workW + 1];
      const e1 = Math.sqrt(gx1 * gx1 + gy1 * gy1);

      const gx2 =
        -capLum[i - workW - 1] +
        capLum[i - workW + 1] -
        2 * capLum[i - 1] +
        2 * capLum[i + 1] -
        capLum[i + workW - 1] +
        capLum[i + workW + 1];
      const gy2 =
        -capLum[i - workW - 1] -
        2 * capLum[i - workW] -
        capLum[i - workW + 1] +
        capLum[i + workW - 1] +
        2 * capLum[i + workW] +
        capLum[i + workW + 1];
      const e2 = Math.sqrt(gx2 * gx2 + gy2 * gy2);

      edgeDot += e1 * e2;
      edgeMag1 += e1 * e1;
      edgeMag2 += e2 * e2;

      if (e1 > 65) highFreq1++;
      if (e2 > 65) highFreq2++;
    }
  }
  const edgeCosine =
    edgeMag1 > 0 && edgeMag2 > 0 ? edgeDot / (Math.sqrt(edgeMag1) * Math.sqrt(edgeMag2)) : 0;
  const edgeCorrelation = clampScore(edgeCosine * 100);

  const hfMax = Math.max(1, highFreq1, highFreq2);
  const textDensityRatio = 1 - Math.abs(highFreq1 - highFreq2) / hfMax;
  const textDensityScore = clampScore((textDensityRatio * 0.55 + edgeCosine * 0.45) * 100);

  // 4. Section Proportion & Horizontal Band Density + Whitespace Balance
  const refBgLum = borderCount > 0 ? refBgSum / borderCount : 240;
  const capBgLum = borderCount > 0 ? capBgSum / borderCount : 240;
  const bands = 10;
  const bandH = Math.floor(workH / bands);
  let bandScoreSum = 0;
  let refBgTotal = 0;
  let capBgTotal = 0;

  for (let b = 0; b < bands; b++) {
    let fg1 = 0;
    let fg2 = 0;
    const yStart = b * bandH;
    const yEnd = Math.min(workH, yStart + bandH);
    const bandPixels = (yEnd - yStart) * workW;
    for (let y = yStart; y < yEnd; y++) {
      for (let x = 0; x < workW; x++) {
        const idx = y * workW + x;
        const isFg1 = Math.abs(refLum[idx] - refBgLum) > 20;
        const isFg2 = Math.abs(capLum[idx] - capBgLum) > 20;
        if (isFg1) fg1++;
        else refBgTotal++;
        if (isFg2) fg2++;
        else capBgTotal++;
      }
    }
    const d1 = fg1 / Math.max(1, bandPixels);
    const d2 = fg2 / Math.max(1, bandPixels);
    bandScoreSum += Math.max(0, 1 - Math.abs(d1 - d2) * 1.4);
  }
  const sectionProportionScore = clampScore((bandScoreSum / bands) * 100);

  const ws1 = refBgTotal / totalPixels;
  const ws2 = capBgTotal / totalPixels;
  const whitespaceBalanceScore = clampScore(Math.max(0, 1 - Math.abs(ws1 - ws2) * 1.8) * 100);

  // 5. Image / Media Placement (high-saturation or high-variance visual blocks)
  let satIntersect = 0;
  let satUnion = 0;
  for (let i = 0; i < totalPixels; i += 2) {
    const s1 = refSat[i] > 0.28;
    const s2 = capSat[i] > 0.28;
    if (s1 && s2) satIntersect++;
    if (s1 || s2) satUnion++;
  }
  const mediaPlacementScore =
    satUnion > 40
      ? clampScore(((satIntersect / satUnion) * 0.65 + (ssimScore / 100) * 0.35) * 100)
      : clampScore((ssimScore * 0.6 + colorHistogramSimilarity * 0.4));

  // 6. 6x6 Spatial Grid Diff Regions for pinpointing highest-divergence zones
  const gridCols = 4;
  const gridRows = 5;
  const cellW = workW / gridCols;
  const cellH = workH / gridRows;
  const rawRegions: AccuracyDiffRegion[] = [];

  for (let row = 0; row < gridRows; row++) {
    for (let col = 0; col < gridCols; col++) {
      const x0 = Math.floor(col * cellW);
      const y0 = Math.floor(row * cellH);
      const x1 = Math.min(workW, Math.floor((col + 1) * cellW));
      const y1 = Math.min(workH, Math.floor((row + 1) * cellH));
      let diffAccum = 0;
      let count = 0;

      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const p = (y * workW + x) * 4;
          const dr = refData[p] - capData[p];
          const dg = refData[p + 1] - capData[p + 1];
          const db = refData[p + 2] - capData[p + 2];
          diffAccum += Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) / 255;
          count++;
        }
      }

      const avgDelta = count > 0 ? diffAccum / count : 0;
      const deltaScore = clampScore(avgDelta * 100);
      if (deltaScore >= 14) {
        rawRegions.push({
          id: `reg_${row}_${col}`,
          label: getRegionLabel(col, row, gridCols, gridRows),
          xPercent: Math.round((x0 / workW) * 100),
          yPercent: Math.round((y0 / workH) * 100),
          widthPercent: Math.round(((x1 - x0) / workW) * 100),
          heightPercent: Math.round(((y1 - y0) / workH) * 100),
          severity: deltaScore >= 34 ? 'high' : deltaScore >= 22 ? 'medium' : 'low',
          deltaScore,
        });
      }
    }
  }

  rawRegions.sort((a, b) => b.deltaScore - a.deltaScore);
  const diffRegions = rawRegions.slice(0, 8);

  const avgGridMatch =
    rawRegions.length > 0
      ? Math.max(
          0,
          100 -
            rawRegions.reduce((acc, r) => acc + r.deltaScore, 0) /
              Math.max(gridCols * gridRows, rawRegions.length)
        )
      : ssimScore;

  const pixelMetrics: AccuracyPixelMetrics = {
    ssimScore,
    edgeCorrelation,
    colorHistogramSimilarity,
    sectionProportionScore,
    whitespaceBalanceScore,
    textDensityScore,
    mediaPlacementScore,
  };

  // Map real computed pixel metrics cleanly into the 7 requested breakdown dimensions
  const breakdown: AccuracyBreakdown = {
    layout: clampScore(ssimScore * 0.55 + edgeCorrelation * 0.45),
    color: colorHistogramSimilarity,
    typography: textDensityScore,
    positioning: clampScore(avgGridMatch * 0.5 + edgeCorrelation * 0.5),
    spacing: clampScore(whitespaceBalanceScore * 0.6 + sectionProportionScore * 0.4),
    imagePlacement: mediaPlacementScore,
    proportions: sectionProportionScore,
  };

  const overallScore = clampScore(
    breakdown.layout * 0.22 +
      breakdown.color * 0.18 +
      breakdown.typography * 0.14 +
      breakdown.positioning * 0.14 +
      breakdown.spacing * 0.12 +
      breakdown.imagePlacement * 0.1 +
      breakdown.proportions * 0.1
  );

  // Deterministic, truthful written differences derived directly from the real canvas measurements
  const writtenDifferences: AccuracyWrittenDifference[] = [];
  if (breakdown.color < 75) {
    writtenDifferences.push({
      category: 'color',
      severity: breakdown.color < 55 ? 'high' : 'medium',
      region: 'Global Palette & Surfaces',
      observation: `Color histogram similarity measured ${breakdown.color}%, indicating noticeable differences in surface background shades, accent saturation, or text contrast.`,
      suggestedFix:
        'Audit root CSS color variables and section background hex values against the extracted DesignSpec color tokens.',
    });
  }
  if (breakdown.layout < 75) {
    writtenDifferences.push({
      category: 'layout',
      severity: breakdown.layout < 55 ? 'high' : 'medium',
      region: diffRegions[0]?.label ?? 'Main Layout Grid',
      observation: `Structural SSIM (${ssimScore}%) and edge correlation (${edgeCorrelation}%) show column alignment or container width divergence.`,
      suggestedFix:
        'Adjust max-width containers, grid column counts, and section flex alignment to match the reference viewport geometry.',
    });
  }
  if (breakdown.proportions < 78) {
    writtenDifferences.push({
      category: 'proportions',
      severity: breakdown.proportions < 60 ? 'high' : 'medium',
      region: 'Vertical Section Bands',
      observation: `Horizontal band density comparison scored ${breakdown.proportions}%, suggesting vertical section heights or hero/card proportions differ from the reference.`,
      suggestedFix:
        'Calibrate vertical padding, hero min-height, and card aspect ratios across each horizontal section band.',
    });
  }
  if (breakdown.spacing < 78) {
    writtenDifferences.push({
      category: 'spacing',
      severity: 'medium',
      region: 'Whitespace & Margins',
      observation: `Whitespace balance scored ${breakdown.spacing}% (${Math.round(ws1 * 100)}% reference background vs ${Math.round(ws2 * 100)}% rendered background).`,
      suggestedFix:
        'Refine section padding, element gaps, and horizontal container margins to balance negative space.',
    });
  }
  if (diffRegions[0]) {
    writtenDifferences.push({
      category: 'positioning',
      severity: diffRegions[0].severity,
      region: diffRegions[0].label,
      observation: `Highest pixel divergence (${diffRegions[0].deltaScore}% mean delta) detected in ${diffRegions[0].label} (x:${diffRegions[0].xPercent}% y:${diffRegions[0].yPercent}%).`,
      suggestedFix:
        'Inspect positioning, sizing, and background/border contrast inside this region and align with the reference screenshot.',
    });
  }
  if (writtenDifferences.length === 0) {
    writtenDifferences.push({
      category: 'general',
      severity: 'low',
      region: 'Full Page',
      observation:
        'Canvas pixel metrics indicate strong overall alignment across layout, color histogram, and section proportions. Run optional Gemini Multimodal Critique for fine typographic and micro-spacing review.',
      suggestedFix: 'Optionally inspect subtle font-weight or border-opacity polish.',
    });
  }

  return {
    id: `acc_${Date.now()}`,
    createdAt: new Date().toISOString(),
    overallScore,
    breakdown,
    pixelMetrics,
    diffRegions,
    heatmapDataUrl: heatCanvas.toDataURL('image/png'),
    capturedPreviewDataUrl: params.capturedPreviewDataUrl,
    referenceDataUrl: params.referenceDataUrl,
    widthPx: refNaturalW,
    heightPx: refNaturalH,
    writtenDifferences,
    geminiCritiqueSummary: null,
    usedGeminiCritique: false,
    disclaimer: ACCURACY_DISCLAIMER,
  };
}
