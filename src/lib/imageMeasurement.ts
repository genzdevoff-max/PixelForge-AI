import type { MeasuredColorSwatch, MeasuredImageMetrics } from '../types';

interface RgbTuple {
  r: number;
  g: number;
  b: number;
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

function rgbSaturation(c: RgbTuple): number {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  return max === 0 ? 0 : (max - min) / max;
}

function rgbLuminance(c: RgbTuple): number {
  return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
}

function quickKMeans(samples: RgbTuple[], k = 8): Array<RgbTuple & { hex: string; pct: number }> {
  if (samples.length === 0) return [];
  const centroids: RgbTuple[] = [samples[Math.floor(samples.length * 0.15)] ?? samples[0]];

  while (centroids.length < Math.min(k, samples.length)) {
    let farthest = samples[0];
    let bestD = -1;
    const step = Math.max(1, Math.floor(samples.length / 800));
    for (let i = 0; i < samples.length; i += step) {
      const s = samples[i];
      let minD = Infinity;
      for (const c of centroids) {
        const d = rgbDistSq(s, c);
        if (d < minD) minD = d;
      }
      if (minD > bestD) {
        bestD = minD;
        farthest = s;
      }
    }
    if (bestD < 100) break;
    centroids.push({ ...farthest });
  }

  const assign = new Int32Array(samples.length);
  for (let iter = 0; iter < 8; iter += 1) {
    const sr = new Float64Array(centroids.length);
    const sg = new Float64Array(centroids.length);
    const sb = new Float64Array(centroids.length);
    const cnt = new Int32Array(centroids.length);

    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c += 1) {
        const d = rgbDistSq(s, centroids[c]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      assign[i] = best;
      sr[best] += s.r;
      sg[best] += s.g;
      sb[best] += s.b;
      cnt[best] += 1;
    }

    for (let c = 0; c < centroids.length; c += 1) {
      if (cnt[c] > 0) {
        centroids[c] = { r: sr[c] / cnt[c], g: sg[c] / cnt[c], b: sb[c] / cnt[c] };
      }
    }
  }

  const counts = new Int32Array(centroids.length);
  for (let i = 0; i < samples.length; i += 1) counts[assign[i]] += 1;

  return centroids
    .map((c, idx) => ({
      r: clampByte(c.r),
      g: clampByte(c.g),
      b: clampByte(c.b),
      hex: rgbToHex(c.r, c.g, c.b),
      pct: Math.round((counts[idx] / samples.length) * 1000) / 10,
    }))
    .filter((c) => c.pct > 0)
    .sort((a, b) => b.pct - a.pct);
}

/**
 * Fast client-side canvas pixel pre-measurement executed immediately upon screenshot selection
 * to preview exact dimensions, sampled k-means palette, and detected horizontal section bands.
 */
export async function measureImageFileClient(file: File): Promise<MeasuredImageMetrics> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image for pixel measurement.'));
      el.src = objectUrl;
    });

    const widthPx = img.naturalWidth || 1440;
    const heightPx = img.naturalHeight || 900;
    const workW = Math.min(widthPx, 320);
    const workH = Math.max(1, Math.round((heightPx / widthPx) * workW));

    const canvas = document.createElement('canvas');
    canvas.width = workW;
    canvas.height = workH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas unavailable.');
    }
    ctx.drawImage(img, 0, 0, workW, workH);
    const { data } = ctx.getImageData(0, 0, workW, workH);

    // Sample pixels for k-means
    const samples: RgbTuple[] = [];
    const total = workW * workH;
    const stride = Math.max(1, Math.floor(total / 8000));
    for (let p = 0; p < total; p += stride) {
      const i = p * 4;
      samples.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
    }
    const clusters = quickKMeans(samples, 8);
    const primaryBg = clusters[0] ?? { r: 255, g: 255, b: 255, hex: '#FFFFFF', pct: 100 };
    const bgLum = rgbLuminance(primaryBg);

    const dominantColors: MeasuredColorSwatch[] = clusters.slice(0, 6).map((c, idx) => {
      let role: MeasuredColorSwatch['role'] = 'surface';
      if (idx === 0) role = 'background';
      else if (rgbSaturation(c) >= 0.4) role = 'button';
      else if (Math.abs(rgbLuminance(c) - bgLum) > 0.45) role = 'text';
      else if (rgbSaturation(c) >= 0.22) role = 'accent';
      return { hex: c.hex, percentage: c.pct, role };
    });

    // Quick row-wise mean RGB shift boundary preview
    const rowR = new Float64Array(workH);
    const rowG = new Float64Array(workH);
    const rowB = new Float64Array(workH);
    for (let y = 0; y < workH; y += 1) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let x = 0; x < workW; x += 2) {
        const i = (y * workW + x) * 4;
        sr += data[i];
        sg += data[i + 1];
        sb += data[i + 2];
      }
      const cnt = Math.ceil(workW / 2);
      rowR[y] = sr / cnt;
      rowG[y] = sg / cnt;
      rowB[y] = sb / cnt;
    }

    const cuts: number[] = [];
    if (heightPx >= 480 && workH >= 100) {
      const win = Math.max(5, Math.floor(workH * 0.025));
      const minGap = Math.max(22, Math.floor(workH * 0.08));
      const scored: Array<{ y: number; s: number }> = [];
      for (let y = win; y < workH - win; y += 1) {
        const dr = rowR[y + win] - rowR[y - win];
        const dg = rowG[y + win] - rowG[y - win];
        const db = rowB[y + win] - rowB[y - win];
        const shift = Math.sqrt(dr * dr + dg * dg + db * db) / 255;
        if (shift > 0.1) scored.push({ y, s: shift });
      }
      scored.sort((a, b) => b.s - a.s);
      for (const c of scored) {
        if (cuts.length >= 5) break;
        if (cuts.every((prev) => Math.abs(prev - c.y) >= minGap)) {
          cuts.push(c.y);
        }
      }
      cuts.sort((a, b) => a - b);
    }

    const scaleY = heightPx / workH;
    const detectedBoundaries = [];
    let prevY = 0;
    for (let i = 0; i <= cuts.length; i += 1) {
      const nextY = i < cuts.length ? Math.round(cuts[i] * scaleY) : heightPx;
      detectedBoundaries.push({
        index: i,
        yStartPx: prevY,
        yEndPx: nextY,
        heightPx: Math.max(1, nextY - prevY),
        yStartPct: Math.round((prevY / heightPx) * 10000) / 100,
        yEndPct: Math.round((nextY / heightPx) * 10000) / 100,
        dominantBgHex: primaryBg.hex,
        edgeStrength: 0,
      });
      prevY = nextY;
    }

    return {
      widthPx,
      heightPx,
      gridStepPx: widthPx < 520 ? 50 : 100,
      dominantColors,
      backgroundColors: dominantColors.filter((c) => c.role === 'background').map((c) => c.hex),
      textColors: dominantColors.filter((c) => c.role === 'text').map((c) => c.hex),
      buttonColors: dominantColors.filter((c) => c.role === 'button').map((c) => c.hex),
      borderColors: [],
      detectedBoundaries,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
