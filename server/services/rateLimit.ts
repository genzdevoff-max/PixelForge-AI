export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

const requestTimestamps = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const existing = requestTimestamps.get(key) ?? [];
  const valid = existing.filter((ts) => ts > windowStart);

  if (valid.length >= maxRequests) {
    const oldest = valid[0] ?? now;
    const resetAtMs = oldest + windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
    requestTimestamps.set(key, valid);
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      resetAtMs,
      retryAfterSeconds,
    };
  }

  valid.push(now);
  requestTimestamps.set(key, valid);

  return {
    allowed: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - valid.length),
    resetAtMs: now + windowMs,
    retryAfterSeconds: 0,
  };
}
