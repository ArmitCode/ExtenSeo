// lib/rateLimit/rateLimiter.ts
// Pure windowed-counter rate limiting logic — no DB, no Date.now() calls
// inside the function, so it's fully deterministic and testable. The DB
// read/write wrapper lives in checkAndRecord.ts.

export interface RateLimitRule {
  bucket: string;
  windowMs: number;
  limit: number;
}

export interface WindowCount {
  bucket: string;
  windowStart: number; // epoch ms, floored to windowMs
  count: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterMs: number | null;
  exceededBucket: string | null;
}

// Phase-1-era rate limits are visitor-keyed (anonymous cookie), matching the
// current anonymous-cookie scoping. Switching to owner-keyed limits later is
// a key-construction change in checkAndRecord.ts, not a change here.
export const AUDIT_RATE_LIMIT_RULES: RateLimitRule[] = [
  { bucket: "minute", windowMs: 60_000, limit: 5 },
  { bucket: "hour", windowMs: 3_600_000, limit: 60 },
];

export function windowStartMs(rule: RateLimitRule, nowMs: number): number {
  return Math.floor(nowMs / rule.windowMs) * rule.windowMs;
}

/** Decides whether one more request is allowed right now, given the current
 *  counts already recorded for each rule's active window. Does not mutate
 *  anything — the caller records the hit separately once allowed. */
export function evaluateRateLimit(
  nowMs: number,
  rules: RateLimitRule[],
  currentCounts: WindowCount[]
): RateLimitDecision {
  for (const rule of rules) {
    const windowStart = windowStartMs(rule, nowMs);
    const existing = currentCounts.find((c) => c.bucket === rule.bucket && c.windowStart === windowStart);
    const countAfterThisRequest = (existing?.count ?? 0) + 1;
    if (countAfterThisRequest > rule.limit) {
      return { allowed: false, retryAfterMs: windowStart + rule.windowMs - nowMs, exceededBucket: rule.bucket };
    }
  }
  return { allowed: true, retryAfterMs: null, exceededBucket: null };
}
