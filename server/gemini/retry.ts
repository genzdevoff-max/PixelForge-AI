import { ThinkingLevel, type GenerateContentResponse, type GoogleGenAI } from '@google/genai';

const FALLBACK_CANDIDATE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
] as const;

/**
 * Short-term per-model cooldown (ms epoch) when a model hits sustained 503 high demand
 * or 429 RPM limit, so subsequent passes immediately route to a healthy fallback model
 * without burning extra seconds waiting on an overloaded endpoint.
 */
const modelCooldownUntil = new Map<string, number>();

export function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function supportsThinkingLevel(model: string): boolean {
  return model.startsWith('gemini-4-') || model.startsWith('gemini-3');
}

export function extractGeminiStatusCode(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const num = Number((error as { status?: unknown }).status);
    if (Number.isFinite(num)) return num;
  }
  const raw = error instanceof Error ? error.message : String(error);
  const codeMatch = raw.match(/"code"\s*:\s*(\d{3})/);
  if (codeMatch) {
    return Number(codeMatch[1]);
  }
  return undefined;
}

export function isAuthError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  const status = extractGeminiStatusCode(error);
  return (
    status === 401 ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('API key not valid') ||
    raw.includes('GEMINI_API_KEY')
  );
}

export function isModelUnavailableForFallback(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  const status = extractGeminiStatusCode(error);
  return (
    status === 404 ||
    status === 403 ||
    raw.includes('NOT_FOUND') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    status === 429
  );
}

export function isTransientServerError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  const status = extractGeminiStatusCode(error);
  return (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('ECONNRESET') ||
    raw.includes('fetch failed')
  );
}

/**
 * Returns true if the error is a temporary per-minute rate limit (HTTP 429 RPM)
 * that can succeed after waiting `retryDelay`, vs a hard daily/zero quota exhaustion.
 */
export function isRetryableRateLimitError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error);
  const status = extractGeminiStatusCode(error);
  const is429 = status === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429');
  if (!is429) return false;

  // Never retry hard zero-limit or daily quota exhaustion
  if (/limit:\s*0\b/i.test(raw) || /per day/i.test(raw) || /PerDay/i.test(raw)) {
    return false;
  }

  return (
    /per minute/i.test(raw) ||
    /PerMinute/i.test(raw) ||
    /retryDelay/i.test(raw) ||
    /Please retry in/i.test(raw)
  );
}

/**
 * Extracts Google API RetryInfo delay (e.g. `"retryDelay":"24s"` or `Please retry in 24.9s`)
 * and returns a safe wait duration in milliseconds with a small safety buffer.
 */
export function extractRetryDelayMs(error: unknown, fallbackMs = 18_000): number {
  const raw = error instanceof Error ? error.message : String(error);

  const retryInfoMatch = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryInfoMatch) {
    const secs = Number.parseFloat(retryInfoMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(65_000, Math.max(3_000, Math.ceil(secs * 1000) + 1_500));
    }
  }

  const textMatch = raw.match(/Please retry in\s+(\d+(?:\.\d+)?)s/i);
  if (textMatch) {
    const secs = Number.parseFloat(textMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(65_000, Math.max(3_000, Math.ceil(secs * 1000) + 1_500));
    }
  }

  return fallbackMs;
}

export function buildModelFallbackChain(primaryModel: string): string[] {
  const allUnique = Array.from(new Set([primaryModel, ...FALLBACK_CANDIDATE_MODELS]));
  const now = Date.now();
  const healthy: string[] = [];
  const cooledDown: string[] = [];

  for (const m of allUnique) {
    const until = modelCooldownUntil.get(m) ?? 0;
    if (until > now) {
      cooledDown.push(m);
    } else {
      healthy.push(m);
    }
  }

  return [...healthy, ...cooledDown];
}

export function markModelCooldown(model: string, durationMs = 45_000): void {
  modelCooldownUntil.set(model, Date.now() + durationMs);
}

type GenerateParams = Parameters<GoogleGenAI['models']['generateContent']>[0];

/**
 * Executes a Gemini `generateContent` call with:
 * 1. Exponential backoff retries on transient HTTP 503/500 spikes
 * 2. Automatic failover across healthy fallback models (independent serving & RPM quota pools)
 * 3. Automatic RetryInfo wait + retry on per-minute HTTP 429 rate limits when all models are busy
 */
export async function generateContentWithResilience(params: {
  ai: GoogleGenAI;
  primaryModel: string;
  contents: GenerateParams['contents'];
  config?: GenerateParams['config'];
  useLowThinking?: boolean;
  label?: string;
  onStatus?: (message: string) => void;
}): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const {
    ai,
    primaryModel,
    contents,
    config,
    useLowThinking = true,
    label = 'gemini',
    onStatus,
  } = params;

  const chain = buildModelFallbackChain(primaryModel);
  let primaryError: unknown = null;
  let lastError: unknown = null;

  for (let idx = 0; idx < chain.length; idx += 1) {
    const candidateModel = chain[idx];
    const isPrimary = candidateModel === primaryModel;
    const hasMoreFallbacks = idx < chain.length - 1;
    const max503Retries = idx === 0 ? 2 : 1;
    let rateLimitRetries = 0;

    if (idx > 0) {
      const msg = `Switching to fallback model "${candidateModel}" for ${label}...`;
      console.info(`[PixelForge Failover] ${msg}`);
      onStatus?.(msg);
    }

    const effectiveConfig: GenerateParams['config'] = {
      ...(config ?? {}),
      ...(useLowThinking && supportsThinkingLevel(candidateModel)
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
    };

    for (let attempt = 0; attempt <= max503Retries + 2; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents,
          config: effectiveConfig,
        });
        return { response, modelUsed: candidateModel };
      } catch (err) {
        lastError = err;
        if (isPrimary && !primaryError) {
          primaryError = err;
        }

        // Invalid API key won't be fixed by switching models
        if (isAuthError(err)) {
          throw err;
        }

        // Handle temporary per-minute 429 rate limit
        if (isRetryableRateLimitError(err)) {
          const waitMs = extractRetryDelayMs(err, 22_000);
          markModelCooldown(candidateModel, waitMs);

          // If another healthy model is available, fail over immediately to its independent RPM pool!
          if (hasMoreFallbacks) {
            console.warn(
              `[PixelForge Failover] Model "${candidateModel}" hit 429 RPM on ${label}. Failing over to "${chain[idx + 1]}"...`
            );
            break;
          }

          if (rateLimitRetries < 2) {
            rateLimitRetries += 1;
            const waitSecs = Math.ceil(waitMs / 1000);
            const msg = `Gemini per-minute rate limit reached on ${candidateModel}. Pausing ${waitSecs}s before retry ${rateLimitRetries}/2...`;
            console.warn(`[PixelForge RateLimit] ${msg}`);
            onStatus?.(msg);
            await delayMs(waitMs);
            continue;
          }
          break;
        }

        // Handle 503 high demand / transient 500 server spikes
        if (isTransientServerError(err)) {
          if (attempt < max503Retries) {
            const backoffMs = (attempt + 1) * 1800 + Math.floor(Math.random() * 400);
            const msg = `Gemini "${candidateModel}" temporarily busy (503). Retrying in ${(
              backoffMs / 1000
            ).toFixed(1)}s...`;
            console.warn(`[PixelForge Retry] ${label}: ${msg}`);
            onStatus?.(msg);
            await delayMs(backoffMs);
            continue;
          }

          // Sustained 503 on this model: cool it down for 45s and fail over to next model
          markModelCooldown(candidateModel, 45_000);
          if (hasMoreFallbacks) {
            const msg = `Model "${candidateModel}" is experiencing high demand (503). Failing over to "${chain[idx + 1]}"...`;
            console.warn(`[PixelForge Failover] ${label}: ${msg}`);
            onStatus?.(msg);
            break;
          }
          break;
        }

        // Fallback model unavailable (e.g. billing-only model returning 403/429-zero/404): skip to next
        if (hasMoreFallbacks && isModelUnavailableForFallback(err)) {
          markModelCooldown(candidateModel, 60_000);
          break;
        }

        throw err;
      }
    }
  }

  throw primaryError ?? lastError ?? new Error(`Gemini request failed for ${label}.`);
}
