import 'dotenv/config';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export const AVAILABLE_GEMINI_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Default)',
    description: 'Fast, accurate multimodal vision and structured JSON output.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    description: 'Lowest-cost lightweight multimodal model.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    description: 'Higher-reasoning multimodal model (requires billing-enabled API key).',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    description: 'Deep reasoning model for dense enterprise layouts (requires billing-enabled API key).',
  },
] as const;

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export type AllowedImageMimeType = (typeof ALLOWED_MIME_TYPES)[number];

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export interface ServerAnalysisConfig {
  port: number;
  geminiModel: string;
  maxRetries: number;
  maxRepairRetries: number;
  maxAccuracyIterations: number;
  maxFileSizeMb: number;
  maxFileSizeBytes: number;
  allowedMimeTypes: readonly AllowedImageMimeType[];
  rateLimitMaxRequests: number;
  rateLimitWindowMs: number;
}

interface RuntimeOverrides {
  geminiModel?: string;
  maxRetries?: number;
  maxRepairRetries?: number;
  maxAccuracyIterations?: number;
  maxFileSizeMb?: number;
  rateLimitMaxRequests?: number;
  rateLimitWindowMs?: number;
}

const runtimeOverrides: RuntimeOverrides = {};

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key === 'YOUR_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey() !== null;
}

export function isAllowedGeminiModel(model: string): boolean {
  return AVAILABLE_GEMINI_MODELS.some((m) => m.id === model);
}

export function updateServerAnalysisSettings(updates: {
  geminiModel?: string;
  maxRetries?: number;
  maxRepairRetries?: number;
  maxAccuracyIterations?: number;
  maxFileSizeMb?: number;
  rateLimitMaxRequests?: number;
  rateLimitWindowSeconds?: number;
}): ServerAnalysisConfig {
  if (updates.geminiModel !== undefined) {
    const trimmed = updates.geminiModel.trim();
    if (!isAllowedGeminiModel(trimmed)) {
      throw new Error(
        `Unsupported Gemini model "${trimmed}". Choose one of: ${AVAILABLE_GEMINI_MODELS.map(
          (m) => m.id
        ).join(', ')}.`
      );
    }
    runtimeOverrides.geminiModel = trimmed;
  }

  if (updates.maxRetries !== undefined) {
    if (!Number.isInteger(updates.maxRetries) || updates.maxRetries < 0 || updates.maxRetries > 5) {
      throw new Error('maxRetries must be an integer between 0 and 5.');
    }
    runtimeOverrides.maxRetries = updates.maxRetries;
  }

  if (updates.maxRepairRetries !== undefined) {
    if (
      !Number.isInteger(updates.maxRepairRetries) ||
      updates.maxRepairRetries < 0 ||
      updates.maxRepairRetries > 5
    ) {
      throw new Error('maxRepairRetries must be an integer between 0 and 5.');
    }
    runtimeOverrides.maxRepairRetries = updates.maxRepairRetries;
  }

  if (updates.maxAccuracyIterations !== undefined) {
    if (
      !Number.isInteger(updates.maxAccuracyIterations) ||
      updates.maxAccuracyIterations < 1 ||
      updates.maxAccuracyIterations > 5
    ) {
      throw new Error('maxAccuracyIterations must be an integer between 1 and 5.');
    }
    runtimeOverrides.maxAccuracyIterations = updates.maxAccuracyIterations;
  }

  if (updates.maxFileSizeMb !== undefined) {
    if (
      !Number.isInteger(updates.maxFileSizeMb) ||
      updates.maxFileSizeMb < 1 ||
      updates.maxFileSizeMb > 25
    ) {
      throw new Error('maxFileSizeMb must be an integer between 1 and 25.');
    }
    runtimeOverrides.maxFileSizeMb = updates.maxFileSizeMb;
  }

  if (updates.rateLimitMaxRequests !== undefined) {
    if (
      !Number.isInteger(updates.rateLimitMaxRequests) ||
      updates.rateLimitMaxRequests < 1 ||
      updates.rateLimitMaxRequests > 120
    ) {
      throw new Error('rateLimitMaxRequests must be an integer between 1 and 120.');
    }
    runtimeOverrides.rateLimitMaxRequests = updates.rateLimitMaxRequests;
  }

  if (updates.rateLimitWindowSeconds !== undefined) {
    if (
      !Number.isInteger(updates.rateLimitWindowSeconds) ||
      updates.rateLimitWindowSeconds < 10 ||
      updates.rateLimitWindowSeconds > 3600
    ) {
      throw new Error('rateLimitWindowSeconds must be an integer between 10 and 3600.');
    }
    runtimeOverrides.rateLimitWindowMs = updates.rateLimitWindowSeconds * 1000;
  }

  return getServerConfig();
}

export function getServerConfig(): ServerAnalysisConfig {
  const maxFileSizeMb =
    runtimeOverrides.maxFileSizeMb ?? parsePositiveInt(process.env.ANALYZE_MAX_FILE_MB, 10);
  const geminiModel =
    runtimeOverrides.geminiModel ??
    (process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
  const maxRetries =
    runtimeOverrides.maxRetries ?? parseNonNegativeInt(process.env.GEMINI_MAX_RETRIES, 2);
  const maxRepairRetries =
    runtimeOverrides.maxRepairRetries ??
    parseNonNegativeInt(process.env.GEMINI_MAX_REPAIR_RETRIES, 2);
  const maxAccuracyIterations =
    runtimeOverrides.maxAccuracyIterations ??
    parsePositiveInt(process.env.GEMINI_MAX_ACCURACY_ITERATIONS, 2);
  const rateLimitMaxRequests =
    runtimeOverrides.rateLimitMaxRequests ??
    parsePositiveInt(process.env.RATE_LIMIT_MAX_REQUESTS, 10);
  const rateLimitWindowMs =
    runtimeOverrides.rateLimitWindowMs ??
    parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60_000);

  return {
    port: parsePositiveInt(process.env.PORT, 3000),
    geminiModel,
    maxRetries,
    maxRepairRetries,
    maxAccuracyIterations,
    maxFileSizeMb,
    maxFileSizeBytes: maxFileSizeMb * 1024 * 1024,
    allowedMimeTypes: ALLOWED_MIME_TYPES,
    rateLimitMaxRequests,
    rateLimitWindowMs,
  };
}

/**
 * Configurable per-1M token USD cost estimation rates for logging and cost transparency.
 */
const MODEL_PRICING_PER_MILLION: Record<string, { inputUsd: number; outputUsd: number }> = {
  'gemini-4-hydrogen': { inputUsd: 0.3, outputUsd: 2.5 },
  'gemini-3.8-flash': { inputUsd: 0.3, outputUsd: 2.5 },
  'gemini-4-neon': { inputUsd: 1.25, outputUsd: 10.0 },
  'gemini-4-carbon': { inputUsd: 2.5, outputUsd: 15.0 },
  'gemini-4-argon': { inputUsd: 1.25, outputUsd: 10.0 },
  'gemini-3.1-flash-lite': { inputUsd: 0.1, outputUsd: 0.4 },
};

export function estimateTokenCostUsd(
  model: string,
  promptTokens: number,
  outputTokens: number,
  thoughtTokens: number
): number {
  const rates = MODEL_PRICING_PER_MILLION[model] ?? { inputUsd: 0.3, outputUsd: 2.5 };
  const inputCost = (promptTokens / 1_000_000) * rates.inputUsd;
  const outputCost = ((outputTokens + thoughtTokens) / 1_000_000) * rates.outputUsd;
  return Number((inputCost + outputCost).toFixed(6));
}
