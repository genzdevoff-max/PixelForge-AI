import sharp from 'sharp';
import type {
  DetectedSectionBoundary,
  MeasuredColorSwatch,
  MeasuredImageMetrics,
} from '../../src/types/index.ts';

interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

interface ClusterResult {
  r: number;
  g: number;
  b: number;
  hex: string;
  count: number;
  percentage: number;
}

export interface GriddedSectionCrop {
  index: number;
  yStartPx: number;
  yEndPx: number;
  heightPx: number;
  widthPx: number;
  gridStepPx: number;
  dominantBgHex: string;
  mimeType: 'image/png';
  buffer: Buffer;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbDistSq(a: RgbTuple, b: RgbTuple): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
}

function rgbDist(a: RgbTuple, b: RgbTuple): number {
  return Math.sqrt(rgbDistSq(a, b));
}

function rgbLuminance(c: RgbTuple): number {
  return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
}

function rgbSaturation(c: RgbTuple): number {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  if (max === 0) return 0;
  return (max - min) / max;
}

/**
 * Deterministic k-means++ color clustering in RGB space.
 */
function runKMeansColors(samples: RgbTuple[], k = 10, maxIterations = 12): ClusterResult[] {
  if (samples.length === 0) return [];
  const effectiveK = Math.min(k, samples.length);

  // Deterministic k-means++ initialization (no Math.random so results are reproducible)
  const centroids: RgbTuple[] = [samples[Math.floor(samples.length * 0.13)] ?? samples[0]];

  while (centroids.length < effectiveK) {
    let bestSample = samples[0];
    let bestMinDist = -1;
    // Stride across samples to pick farthest point cleanly
    const step = Math.max(1, Math.floor(samples.length / 2500));
    for (let i = 0; i < samples.length; i += step) {
      const s = samples[i];
      let minDist = Infinity;
      for (const c of centroids) {
        const d = rgbDistSq(s, c);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestSample = s;
      }
    }
    if (bestMinDist <= 64) break; // Remaining samples are already close to existing centroids
    centroids.push({ ...bestSample });
  }

  const assignments = new Int32Array(samples.length);
  const clusterCount = centroids.length;

  for (let iter = 0; iter < maxIterations; iter += 1) {
    const sumR = new Float64Array(clusterCount);
    const sumG = new Float64Array(clusterCount);
    const sumB = new Float64Array(clusterCount);
    const counts = new Int32Array(clusterCount);
    let changed = 0;

    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i];
      let nearest = 0;
      let nearestDist = Infinity;
      for (let c = 0; c < clusterCount; c += 1) {
        const d = rgbDistSq(s, centroids[c]);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = c;
        }
      }
      if (assignments[i] !== nearest) {
        assignments[i] = nearest;
        changed += 1;
      }
      sumR[nearest] += s.r;
      sumG[nearest] += s.g;
      sumB[nearest] += s.b;
      counts[nearest] += 1;
    }

    for (let c = 0; c < clusterCount; c += 1) {
      if (counts[c] > 0) {
        centroids[c] = {
          r: sumR[c] / counts[c],
          g: sumG[c] / counts[c],
          b: sumB[c] / counts[c],
        };
      }
    }

    if (changed < samples.length * 0.002) break;
  }

  const finalCounts = new Int32Array(clusterCount);
  for (let i = 0; i < samples.length; i += 1) {
    finalCounts[assignments[i]] += 1;
  }

  const rawClusters: ClusterResult[] = [];
  for (let c = 0; c < clusterCount; c += 1) {
    if (finalCounts[c] === 0) continue;
    const r = clampByte(centroids[c].r);
    const g = clampByte(centroids[c].g);
    const b = clampByte(centroids[c].b);
    rawClusters.push({
      r,
      g,
      b,
      hex: rgbToHex(r, g, b),
      count: finalCounts[c],
      percentage: Math.round((finalCounts[c] / samples.length) * 1000) / 10,
    });
  }

  // Merge perceptually near-identical clusters (distance < 16)
  rawClusters.sort((a, b) => b.count - a.count);
  const merged: ClusterResult[] = [];
  for (const cl of rawClusters) {
    const close = merged.find((m) => rgbDist(m, cl) < 16);
    if (close) {
      const total = close.count + cl.count;
      close.r = clampByte((close.r * close.count + cl.r * cl.count) / total);
      close.g = clampByte((close.g * close.count + cl.g * cl.count) / total);
      close.b = clampByte((close.b * close.count + cl.b * cl.count) / total);
      close.hex = rgbToHex(close.r, close.g, close.b);
      close.count = total;
      close.percentage = Math.round((total / samples.length) * 1000) / 10;
    } else {
      merged.push({ ...cl });
    }
  }

  return merged.sort((a, b) => b.count - a.count);
}

function dedupeHexList(hexes: string[], maxCount: number): string[] {
  const result: string[] = [];
  for (const hex of hexes) {
    if (!result.includes(hex)) {
      result.push(hex);
      if (result.length >= maxCount) break;
    }
  }
  return result;
}

/**
 * Detects horizontal section boundaries using row-wise color variance and
 * vertical gradient/edge detection across horizontal scanlines.
 */
function detectHorizontalBoundaries(
  raw: Buffer,
  workW: number,
  workH: number,
  origH: number
): DetectedSectionBoundary[] {
  const rowMeanR = new Float64Array(workH);
  const rowMeanG = new Float64Array(workH);
  const rowMeanB = new Float64Array(workH);
  const rowVariance = new Float64Array(workH);
  const rowEdgeMag = new Float64Array(workH);

  // Sample every 2nd column horizontally for fast scanline metrics
  const xStep = Math.max(1, Math.floor(workW / 240));

  for (let y = 0; y < workH; y += 1) {
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;
    const rowOff = y * workW * 3;
    for (let x = 0; x < workW; x += xStep) {
      const idx = rowOff + x * 3;
      sumR += raw[idx];
      sumG += raw[idx + 1];
      sumB += raw[idx + 2];
      count += 1;
    }
    const mR = sumR / count;
    const mG = sumG / count;
    const mB = sumB / count;
    rowMeanR[y] = mR;
    rowMeanG[y] = mG;
    rowMeanB[y] = mB;

    let varSum = 0;
    let edgeSum = 0;
    const prevOff = Math.max(0, y - 1) * workW * 3;
    for (let x = 0; x < workW; x += xStep) {
      const idx = rowOff + x * 3;
      const dr = raw[idx] - mR;
      const dg = raw[idx + 1] - mG;
      const db = raw[idx + 2] - mB;
      varSum += (dr * dr + dg * dg + db * db) / 3;

      if (y > 0) {
        const pIdx = prevOff + x * 3;
        edgeSum +=
          (Math.abs(raw[idx] - raw[pIdx]) +
            Math.abs(raw[idx + 1] - raw[pIdx + 1]) +
            Math.abs(raw[idx + 2] - raw[pIdx + 2])) /
          3;
      }
    }
    rowVariance[y] = Math.sqrt(varSum / count); // std dev in 0..255
    rowEdgeMag[y] = edgeSum / count; // vertical gradient magnitude in 0..255
  }

  // Helper to compute dominant background hex of a vertical band
  const bandBgHex = (y0: number, y1: number): string => {
    const bandSamples: RgbTuple[] = [];
    const safeStart = Math.max(0, Math.min(workH - 1, y0));
    const safeEnd = Math.max(safeStart + 1, Math.min(workH, y1));
    const yStep = Math.max(1, Math.floor((safeEnd - safeStart) / 32));
    // Prefer outer margin strips (first/last 8% of width) + uniform rows
    for (let y = safeStart; y < safeEnd; y += yStep) {
      const rowOff = y * workW * 3;
      const marginW = Math.max(4, Math.floor(workW * 0.08));
      for (let x = 0; x < marginW; x += 2) {
        const idx = rowOff + x * 3;
        bandSamples.push({ r: raw[idx], g: raw[idx + 1], b: raw[idx + 2] });
      }
      for (let x = Math.max(marginW, workW - marginW); x < workW; x += 2) {
        const idx = rowOff + x * 3;
        bandSamples.push({ r: raw[idx], g: raw[idx + 1], b: raw[idx + 2] });
      }
    }
    const clusters = runKMeansColors(bandSamples, 3, 6);
    return clusters[0]?.hex ?? '#FFFFFF';
  };

  // Very short screenshots don't need slicing
  if (origH < 480 || workH < 120) {
    return [
      {
        index: 0,
        yStartPx: 0,
        yEndPx: origH,
        heightPx: origH,
        yStartPct: 0,
        yEndPct: 100,
        dominantBgHex: bandBgHex(0, workH),
        edgeStrength: 0,
      },
    ];
  }

  // Score each row for section boundary likelihood:
  // 1. Background color transition between a window above and window below
  // 2. Strong horizontal divider line (high vertical edge magnitude + low horizontal variance)
  // 3. Clean uniform whitespace gap separating two higher-variance content zones
  const win = Math.max(6, Math.min(18, Math.floor(workH * 0.025)));
  const boundaryScore = new Float64Array(workH);

  for (let y = win; y < workH - win; y += 1) {
    // Compare mean RGB above vs below
    let upR = 0;
    let upG = 0;
    let upB = 0;
    let dnR = 0;
    let dnG = 0;
    let dnB = 0;
    let upVar = 0;
    let dnVar = 0;

    for (let d = 1; d <= win; d += 1) {
      upR += rowMeanR[y - d];
      upG += rowMeanG[y - d];
      upB += rowMeanB[y - d];
      upVar += rowVariance[y - d];

      dnR += rowMeanR[y + d];
      dnG += rowMeanG[y + d];
      dnB += rowMeanB[y + d];
      dnVar += rowVariance[y + d];
    }

    const colorShift =
      Math.sqrt(
        Math.pow((upR - dnR) / win, 2) +
          Math.pow((upG - dnG) / win, 2) +
          Math.pow((upB - dnB) / win, 2)
      ) / 255;

    const avgEdge = (rowEdgeMag[y] + rowEdgeMag[Math.min(workH - 1, y + 1)]) / (2 * 255);
    const localVar = rowVariance[y] / 255;
    const neighborVar = (upVar + dnVar) / (2 * win * 255);

    // Uniform horizontal seam / whitespace valley between content bands
    const isWhitespaceValley = localVar < 0.045 && neighborVar > 0.08 ? (neighborVar - localVar) * 1.4 : 0;
    // Crisp horizontal border / background shift
    const isSharpHorizontalEdge = colorShift > 0.06 ? colorShift * 2.2 + avgEdge * 1.2 : avgEdge > 0.08 && localVar < 0.07 ? avgEdge * 1.5 : 0;

    boundaryScore[y] = Math.min(1, isSharpHorizontalEdge + isWhitespaceValley);
  }

  // Non-maximum suppression with minimum section height spacing
  const minSliceOrigPx = Math.max(88, Math.round(origH * 0.065));
  const minSliceWorkPx = Math.max(24, Math.round((minSliceOrigPx / origH) * workH));

  const candidates: Array<{ yWork: number; score: number }> = [];
  for (let y = minSliceWorkPx; y < workH - minSliceWorkPx; y += 1) {
    const score = boundaryScore[y];
    if (score < 0.14) continue;

    let isLocalMax = true;
    const radius = Math.floor(minSliceWorkPx * 0.45);
    for (let k = Math.max(0, y - radius); k <= Math.min(workH - 1, y + radius); k += 1) {
      if (boundaryScore[k] > score) {
        isLocalMax = false;
        break;
      }
    }
    if (isLocalMax) {
      candidates.push({ yWork: y, score });
    }
  }

  // Sort by strength and greedily pick up to 3 cuts (max 4 well-proportioned slices)
  // keeping total Gemini multimodal calls <= 4 per analysis (safe under Free Tier 5 RPM!)
  const maxCuts = origH > 1500 ? 3 : origH > 900 ? 2 : 1;
  candidates.sort((a, b) => b.score - a.score);

  const chosenCuts: Array<{ yWork: number; score: number }> = [];
  for (const cand of candidates) {
    if (chosenCuts.length >= maxCuts) break;
    const tooClose = chosenCuts.some((c) => Math.abs(c.yWork - cand.yWork) < minSliceWorkPx);
    if (!tooClose) {
      chosenCuts.push(cand);
    }
  }

  // If the screenshot is tall (>= 950px) and had zero strong shifts, find lowest-variance
  // horizontal valleys around target chunk intervals (~750px) so parallel slicing still gives crisp detail!
  if (origH >= 950 && chosenCuts.length === 0) {
    const targetSlices = Math.min(4, Math.max(2, Math.round(origH / 750)));
    for (let s = 1; s < targetSlices; s += 1) {
      const targetY = Math.round((workH * s) / targetSlices);
      const searchRad = Math.max(12, Math.floor(workH * 0.07));
      let bestY = targetY;
      let lowestVar = Infinity;
      for (
        let y = Math.max(minSliceWorkPx, targetY - searchRad);
        y <= Math.min(workH - minSliceWorkPx, targetY + searchRad);
        y += 1
      ) {
        if (rowVariance[y] < lowestVar) {
          lowestVar = rowVariance[y];
          bestY = y;
        }
      }
      chosenCuts.push({ yWork: bestY, score: 0.12 });
    }
  }

  chosenCuts.sort((a, b) => a.yWork - b.yWork);

  const scaleToOrig = origH / workH;
  const boundaries: DetectedSectionBoundary[] = [];
  let prevOrigY = 0;
  let prevWorkY = 0;

  for (let i = 0; i <= chosenCuts.length; i += 1) {
    const cut = chosenCuts[i];
    const nextWorkY = cut ? cut.yWork : workH;
    const nextOrigY = cut ? Math.min(origH - 1, Math.round(cut.yWork * scaleToOrig)) : origH;
    const heightPx = Math.max(1, nextOrigY - prevOrigY);

    boundaries.push({
      index: i,
      yStartPx: prevOrigY,
      yEndPx: nextOrigY,
      heightPx,
      yStartPct: Math.round((prevOrigY / origH) * 10000) / 100,
      yEndPct: Math.round((nextOrigY / origH) * 10000) / 100,
      dominantBgHex: bandBgHex(prevWorkY, nextWorkY),
      edgeStrength: cut ? Math.round(cut.score * 100) / 100 : 0,
    });

    prevOrigY = nextOrigY;
    prevWorkY = nextWorkY;
  }

  return boundaries;
}

/**
 * Measures exact dimensions, k-means color palette by UI role (backgrounds, text, buttons, borders),
 * and horizontal section boundaries via row-wise variance + vertical edge detection.
 */
export async function analyzeImagePixels(imageBuffer: Buffer): Promise<MeasuredImageMetrics> {
  const baseImage = sharp(imageBuffer).rotate();
  const meta = await baseImage.metadata();
  const widthPx = meta.width ?? 1440;
  const heightPx = meta.height ?? 900;
  const gridStepPx = widthPx < 520 ? 50 : 100;

  // Downscale working copy to <= 440px wide for fast (<80ms) pixel sampling and scanline analysis
  const workWidth = Math.min(widthPx, 440);
  const workHeight = Math.max(1, Math.round((heightPx / widthPx) * workWidth));

  const { data: raw, info } = await baseImage
    .clone()
    .resize(workWidth, workHeight, { fit: 'fill', kernel: 'nearest' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;

  // 1. Uniform pixel sample for global k-means dominant colors
  const totalPixels = w * h;
  const sampleStride = Math.max(1, Math.floor(totalPixels / 18000));
  const globalSamples: RgbTuple[] = [];
  for (let p = 0; p < totalPixels; p += sampleStride) {
    const idx = p * 3;
    globalSamples.push({ r: raw[idx], g: raw[idx + 1], b: raw[idx + 2] });
  }
  const globalClusters = runKMeansColors(globalSamples, 10, 12);

  // 2. Sample background colors from page margins & uniform rows
  const bgSamples: RgbTuple[] = [];
  const marginCols = Math.max(3, Math.floor(w * 0.06));
  const bgYStep = Math.max(1, Math.floor(h / 180));
  for (let y = 0; y < h; y += bgYStep) {
    const rowOff = y * w * 3;
    for (let x = 0; x < marginCols; x += 2) {
      const idx = rowOff + x * 3;
      bgSamples.push({ r: raw[idx], g: raw[idx + 1], b: raw[idx + 2] });
    }
    for (let x = Math.max(marginCols, w - marginCols); x < w; x += 2) {
      const idx = rowOff + x * 3;
      bgSamples.push({ r: raw[idx], g: raw[idx + 1], b: raw[idx + 2] });
    }
  }
  const bgClusters = runKMeansColors(bgSamples, 4, 8);
  const backgroundColors = dedupeHexList(
    [
      ...bgClusters.filter((c) => c.percentage >= 5).map((c) => c.hex),
      ...globalClusters.slice(0, 2).map((c) => c.hex),
    ],
    4
  );

  // 3. Sample text ink, button/accent fills, and thin border lines from interior pixels
  const textSamples: RgbTuple[] = [];
  const buttonSamples: RgbTuple[] = [];
  const borderSamples: RgbTuple[] = [];

  const primaryBg: RgbTuple = bgClusters[0] ?? globalClusters[0] ?? { r: 255, g: 255, b: 255 };
  const primaryBgLum = rgbLuminance(primaryBg);

  const scanYStep = Math.max(1, Math.floor(h / 260));
  const scanXStep = Math.max(1, Math.floor(w / 260));

  for (let y = 1; y < h - 1; y += scanYStep) {
    const rowOff = y * w * 3;
    for (let x = 1; x < w - 1; x += scanXStep) {
      const idx = rowOff + x * 3;
      const cur: RgbTuple = { r: raw[idx], g: raw[idx + 1], b: raw[idx + 2] };
      const left: RgbTuple = { r: raw[idx - 3], g: raw[idx - 2], b: raw[idx - 1] };
      const right: RgbTuple = { r: raw[idx + 3], g: raw[idx + 4], b: raw[idx + 5] };

      const sat = rgbSaturation(cur);
      const chroma = Math.max(cur.r, cur.g, cur.b) - Math.min(cur.r, cur.g, cur.b);
      const lum = rgbLuminance(cur);
      const contrastToBg = Math.abs(lum - primaryBgLum);

      // High-saturation coherent fill pixel with real chroma -> candidate CTA button / brand accent
      if (
        sat >= 0.35 &&
        chroma >= 36 &&
        rgbDist(cur, left) < 18 &&
        rgbDist(cur, right) < 18 &&
        buttonSamples.length < 4000
      ) {
        buttonSamples.push(cur);
      }

      // High-contrast crisp stroke pixel (text ink against local background)
      const hGrad = Math.max(rgbDist(cur, left), rgbDist(cur, right));
      if (
        hGrad > 55 &&
        contrastToBg > 0.28 &&
        chroma < 45 &&
        textSamples.length < 4500
      ) {
        textSamples.push(cur);
      }
    }
  }

  // Dedicated full-row scan (no Y skip) so crisp 1-2px horizontal borders/dividers are never missed
  const borderXStep = Math.max(2, Math.floor(w / 90));
  for (let y = 1; y < h - 1; y += 1) {
    const rowOff = y * w * 3;
    const prevOff = (y - 1) * w * 3;
    const nextOff = (y + 1) * w * 3;
    for (let x = 2; x < w - 2; x += borderXStep) {
      const idx = rowOff + x * 3;
      const cur: RgbTuple = { r: raw[idx], g: raw[idx + 1], b: raw[idx + 2] };
      const left: RgbTuple = { r: raw[idx - 3], g: raw[idx - 2], b: raw[idx - 1] };
      const right: RgbTuple = { r: raw[idx + 3], g: raw[idx + 4], b: raw[idx + 5] };
      const up: RgbTuple = { r: raw[prevOff + x * 3], g: raw[prevOff + x * 3 + 1], b: raw[prevOff + x * 3 + 2] };
      const dn: RgbTuple = { r: raw[nextOff + x * 3], g: raw[nextOff + x * 3 + 1], b: raw[nextOff + x * 3 + 2] };
      const chroma = Math.max(cur.r, cur.g, cur.b) - Math.min(cur.r, cur.g, cur.b);

      if (
        rgbDist(cur, left) < 10 &&
        rgbDist(cur, right) < 10 &&
        rgbDist(cur, up) > 12 &&
        rgbDist(cur, dn) > 12 &&
        chroma < 45 &&
        borderSamples.length < 3000
      ) {
        borderSamples.push(cur);
      }
    }
  }

  const textClusters = runKMeansColors(textSamples, 4, 8);
  const buttonClusters = runKMeansColors(buttonSamples, 4, 8);
  const borderClusters = runKMeansColors(borderSamples, 3, 8);

  const textColors = dedupeHexList(
    textClusters
      .filter((c) => !backgroundColors.includes(c.hex))
      .map((c) => c.hex),
    4
  );

  const buttonColors = dedupeHexList(
    buttonClusters
      .filter((c) => rgbSaturation(c) >= 0.3 && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) >= 36)
      .map((c) => c.hex),
    4
  );

  const borderColors = dedupeHexList(
    borderClusters
      .filter((c) => !backgroundColors.includes(c.hex))
      .map((c) => c.hex),
    3
  );

  // Assign semantic roles to top global clusters
  const dominantColors: MeasuredColorSwatch[] = globalClusters.slice(0, 8).map((c, idx) => {
    const chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    let role: MeasuredColorSwatch['role'] = 'surface';
    if (idx === 0 || backgroundColors[0] === c.hex) {
      role = 'background';
    } else if (buttonColors.includes(c.hex) || (rgbSaturation(c) >= 0.42 && chroma >= 36)) {
      role = 'button';
    } else if (textColors.includes(c.hex) || Math.abs(rgbLuminance(c) - primaryBgLum) > 0.48) {
      role = 'text';
    } else if (borderColors.includes(c.hex)) {
      role = 'border';
    } else if (rgbSaturation(c) >= 0.25 && chroma >= 30) {
      role = 'accent';
    }
    return {
      hex: c.hex,
      percentage: c.percentage,
      role,
    };
  });

  // 4. Horizontal section boundary detection
  const detectedBoundaries = detectHorizontalBoundaries(raw, w, h, heightPx);

  return {
    widthPx,
    heightPx,
    gridStepPx,
    dominantColors,
    backgroundColors,
    textColors,
    buttonColors,
    borderColors,
    detectedBoundaries,
  };
}

/**
 * Generates an SVG pixel coordinate grid overlay using FULL-PAGE pixel coordinates
 * so Gemini can read exact x, y, width, height values directly off the section crop.
 */
function buildCoordinateGridSvg(params: {
  renderWidth: number;
  renderHeight: number;
  origWidth: number;
  yStartPx: number;
  yEndPx: number;
  gridStepPx: number;
}): string {
  const { renderWidth, renderHeight, origWidth, yStartPx, yEndPx, gridStepPx } = params;
  const origSliceHeight = Math.max(1, yEndPx - yStartPx);
  const scaleX = renderWidth / origWidth;
  const scaleY = renderHeight / origSliceHeight;

  const lines: string[] = [];
  const labels: string[] = [];

  // Vertical lines every gridStepPx (x = 0, 100, 200, ...)
  for (let gx = 0; gx <= origWidth; gx += gridStepPx) {
    const rx = Math.round(gx * scaleX * 10) / 10;
    const isMajor = gx % (gridStepPx * 2) === 0;
    const stroke = isMajor ? 'rgba(220, 38, 38, 0.42)' : 'rgba(37, 99, 235, 0.28)';
    lines.push(
      `<line x1="${rx}" y1="0" x2="${rx}" y2="${renderHeight}" stroke="${stroke}" stroke-width="1" stroke-dasharray="${isMajor ? '4,3' : '2,4'}" />`
    );

    if (gx > 0 && rx < renderWidth - 34) {
      const labelW = gx >= 1000 ? 38 : 32;
      labels.push(
        `<rect x="${rx + 2}" y="2" width="${labelW}" height="14" rx="2" fill="rgba(15, 23, 42, 0.78)" />` +
          `<text x="${rx + 4}" y="12" fill="#FFFFFF" font-family="monospace" font-size="9" font-weight="700">x${gx}</text>`
      );
    }
  }

  // Horizontal lines at multiples of gridStepPx in FULL-PAGE Y coordinates
  const firstGy = Math.ceil(yStartPx / gridStepPx) * gridStepPx;
  for (let gy = firstGy; gy <= yEndPx; gy += gridStepPx) {
    const ry = Math.round((gy - yStartPx) * scaleY * 10) / 10;
    if (ry < 0 || ry > renderHeight) continue;
    const isMajor = gy % (gridStepPx * 2) === 0;
    const stroke = isMajor ? 'rgba(220, 38, 38, 0.42)' : 'rgba(37, 99, 235, 0.28)';
    lines.push(
      `<line x1="0" y1="${ry}" x2="${renderWidth}" y2="${ry}" stroke="${stroke}" stroke-width="1" stroke-dasharray="${isMajor ? '4,3' : '2,4'}" />`
    );

    if (ry >= 14 && ry < renderHeight - 6) {
      const labelW = gy >= 1000 ? 40 : 34;
      labels.push(
        `<rect x="2" y="${Math.max(16, ry - 12)}" width="${labelW}" height="13" rx="2" fill="rgba(15, 23, 42, 0.78)" />` +
          `<text x="4" y="${Math.max(25, ry - 2)}" fill="#FFFFFF" font-family="monospace" font-size="9" font-weight="700">y${gy}</text>`
      );
    }
  }

  // Top-left slice origin badge so the model always sees exact slice yStart..yEnd
  const originText = `Y:${yStartPx}..${yEndPx}px (W:${origWidth}px)`;
  const originW = Math.min(renderWidth - 8, originText.length * 6 + 12);
  labels.push(
    `<rect x="2" y="2" width="${originW}" height="15" rx="2" fill="rgba(37, 99, 235, 0.88)" />` +
      `<text x="6" y="12.5" fill="#FFFFFF" font-family="monospace" font-size="9" font-weight="700">${originText}</text>`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${renderWidth}" height="${renderHeight}" viewBox="0 0 ${renderWidth} ${renderHeight}">
  ${lines.join('\n  ')}
  ${labels.join('\n  ')}
</svg>`;
}

/**
 * Slices the screenshot into horizontal section crops based on detected boundaries
 * and composites a labeled 100px pixel coordinate grid overlay onto each crop.
 */
export async function generateGriddedSectionCrops(
  imageBuffer: Buffer,
  metrics: MeasuredImageMetrics
): Promise<GriddedSectionCrop[]> {
  const baseImage = sharp(imageBuffer).rotate();
  const maxCropRenderWidth = 1440;
  const crops: GriddedSectionCrop[] = [];

  for (const band of metrics.detectedBoundaries) {
    const top = Math.max(0, Math.min(metrics.heightPx - 1, band.yStartPx));
    const height = Math.max(1, Math.min(metrics.heightPx - top, band.heightPx));

    let pipeline = baseImage.clone().extract({
      left: 0,
      top,
      width: metrics.widthPx,
      height,
    });

    const scale = metrics.widthPx > maxCropRenderWidth ? maxCropRenderWidth / metrics.widthPx : 1;
    const renderWidth = Math.max(1, Math.round(metrics.widthPx * scale));
    const renderHeight = Math.max(1, Math.round(height * scale));

    if (scale < 1) {
      pipeline = pipeline.resize(renderWidth, renderHeight, { fit: 'fill' });
    }

    const svgOverlay = buildCoordinateGridSvg({
      renderWidth,
      renderHeight,
      origWidth: metrics.widthPx,
      yStartPx: band.yStartPx,
      yEndPx: band.yEndPx,
      gridStepPx: metrics.gridStepPx,
    });

    const pngBuffer = await pipeline
      .composite([{ input: Buffer.from(svgOverlay, 'utf8'), top: 0, left: 0 }])
      .png({ compressionLevel: 6 })
      .toBuffer();

    crops.push({
      index: band.index,
      yStartPx: band.yStartPx,
      yEndPx: band.yEndPx,
      heightPx: band.heightPx,
      widthPx: metrics.widthPx,
      gridStepPx: metrics.gridStepPx,
      dominantBgHex: band.dominantBgHex,
      mimeType: 'image/png',
      buffer: pngBuffer,
    });
  }

  return crops;
}
