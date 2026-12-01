import type { DesignTypographyToken, GoogleFontSpec } from '../../src/types/index.ts';

const GENERIC_FAMILIES = new Set([
  'system-ui',
  'sans-serif',
  'serif',
  'monospace',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'cursive',
  'fantasy',
  'helvetica',
  'arial',
  'times new roman',
  'georgia',
  'courier new',
  '-apple-system',
  'blinkmacsystemfont',
  'segoe ui',
]);

const KNOWN_SERIF_HINTS = /(serif|playfair|merriweather|lora|garamond|baskerville|crimson|fraunces|dm serif|libre|eb garamond|bodoni|cormorant|newsreader|instrument serif|pt serif|source serif)/i;
const KNOWN_MONO_HINTS = /(mono|code|fira code|jetbrains|inconsolata|ibm plex mono|space mono|roboto mono|source code|ubuntu mono|courier)/i;

export function cleanGoogleFontName(raw: string): string {
  const first = raw
    .split(',')[0]
    ?.replace(/['"]/g, '')
    .trim();
  return first || 'Inter';
}

export function isLoadableGoogleFont(family: string): boolean {
  const cleaned = cleanGoogleFontName(family);
  return cleaned.length > 0 && !GENERIC_FAMILIES.has(cleaned.toLowerCase());
}

export function deriveFallbackStack(
  googleFontMatch: string,
  role?: DesignTypographyToken['role'],
  providedStack?: string
): string {
  const cleaned = cleanGoogleFontName(googleFontMatch);
  const quoted = cleaned.includes(' ') ? `'${cleaned}'` : `'${cleaned}'`;

  if (providedStack && providedStack.trim().length > 0) {
    const trimmed = providedStack.trim();
    if (trimmed.toLowerCase().includes(cleaned.toLowerCase())) {
      return trimmed;
    }
    return `${quoted}, ${trimmed}`;
  }

  if (role === 'mono' || KNOWN_MONO_HINTS.test(cleaned)) {
    return `${quoted}, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  }
  if (KNOWN_SERIF_HINTS.test(cleaned)) {
    return `${quoted}, Georgia, Cambria, 'Times New Roman', Times, serif`;
  }
  return `${quoted}, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
}

function normalizeWeights(weights: number[]): number[] {
  const set = new Set<number>([400, 500, 600, 700]);
  for (const w of weights) {
    const rounded = Math.round(w / 100) * 100;
    if (rounded >= 100 && rounded <= 900) {
      set.add(rounded);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function buildSingleGoogleFontCssUrl(family: string, weights: number[]): string {
  const cleaned = cleanGoogleFontName(family);
  const encoded = encodeURIComponent(cleaned).replace(/%20/g, '+');
  const weightList = normalizeWeights(weights).join(';');
  return `https://fonts.googleapis.com/css2?family=${encoded}:wght@${weightList}&display=swap`;
}

export function buildGoogleFontSpecs(tokens: DesignTypographyToken[]): GoogleFontSpec[] {
  const map = new Map<
    string,
    { family: string; weights: Set<number>; fallbackStack: string }
  >();

  for (const token of tokens) {
    const rawMatch = token.googleFontMatch || token.fontFamily;
    if (!rawMatch || !isLoadableGoogleFont(rawMatch)) continue;

    const family = cleanGoogleFontName(rawMatch);
    const key = family.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      if (Number.isFinite(token.fontWeight)) {
        existing.weights.add(token.fontWeight);
      }
    } else {
      map.set(key, {
        family,
        weights: new Set<number>([400, 500, 600, 700, token.fontWeight || 400]),
        fallbackStack: deriveFallbackStack(family, token.role, token.fallbackStack),
      });
    }
  }

  if (map.size === 0) {
    const defaultWeights = [400, 500, 600, 700];
    return [
      {
        family: 'Inter',
        weights: defaultWeights,
        fallbackStack: deriveFallbackStack('Inter', 'body'),
        cssImportUrl: buildSingleGoogleFontCssUrl('Inter', defaultWeights),
      },
    ];
  }

  return Array.from(map.values())
    .slice(0, 5)
    .map((entry) => {
      const weights = normalizeWeights(Array.from(entry.weights));
      return {
        family: entry.family,
        weights,
        fallbackStack: entry.fallbackStack,
        cssImportUrl: buildSingleGoogleFontCssUrl(entry.family, weights),
      };
    });
}

export function buildCombinedGoogleFontsCssUrl(
  fonts: Array<string | GoogleFontSpec>
): string | null {
  const map = new Map<string, { family: string; weights: Set<number> }>();

  for (const item of fonts) {
    const family = cleanGoogleFontName(typeof item === 'string' ? item : item.family);
    if (!isLoadableGoogleFont(family)) continue;
    const key = family.toLowerCase();
    const itemWeights = typeof item === 'string' ? [400, 500, 600, 700] : item.weights;

    const existing = map.get(key);
    if (existing) {
      for (const w of itemWeights) existing.weights.add(w);
    } else {
      map.set(key, {
        family,
        weights: new Set<number>([400, 500, 600, 700, ...itemWeights]),
      });
    }
  }

  const entries = Array.from(map.values()).slice(0, 5);
  if (entries.length === 0) return null;

  const query = entries
    .map((entry) => {
      const encoded = encodeURIComponent(entry.family).replace(/%20/g, '+');
      const weights = normalizeWeights(Array.from(entry.weights)).join(';');
      return `family=${encoded}:wght@${weights}`;
    })
    .join('&');

  return `https://fonts.googleapis.com/css2?${query}&display=swap`;
}

export function buildGoogleFontsLinkTag(fonts: Array<string | GoogleFontSpec>): string {
  const url = buildCombinedGoogleFontsCssUrl(fonts);
  if (!url) return '';
  return `<link rel="preconnect" href="https://fonts.googleapis.com" />\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n  <link rel="stylesheet" href="${url}" />`;
}
