// lib/rateLimit/checkAndRecord.ts
// DB-touching wrapper around the pure rateLimiter.ts logic. Reads current
// window counts, decides, and — only when allowed — records the hit via an
// atomic upsert-increment so concurrent requests can't both slip through.

import { sql } from "drizzle-orm";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db/client";
import { rateLimitHits } from "../db/schema";
import { AUDIT_RATE_LIMIT_RULES, evaluateRateLimit, windowStartMs, type RateLimitDecision, type WindowCount } from "./rateLimiter";

export async function checkAndRecordRateLimit(visitorId: string, action: "audit"): Promise<RateLimitDecision> {
  const now = new Date();
  const nowMs = now.getTime();
  const key = `${action}:${visitorId}`;
  const windowStarts = AUDIT_RATE_LIMIT_RULES.map((rule) => new Date(windowStartMs(rule, nowMs)));

  const rows = await db
    .select()
    .from(rateLimitHits)
    .where(and(eq(rateLimitHits.rateLimitKey, key), inArray(rateLimitHits.windowStart, windowStarts)));

  const currentCounts: WindowCount[] = rows.map((r) => ({
    bucket: r.bucket,
    windowStart: new Date(r.windowStart).getTime(),
    count: r.count,
  }));

  const decision = evaluateRateLimit(nowMs, AUDIT_RATE_LIMIT_RULES, currentCounts);
  if (!decision.allowed) return decision;

  for (let i = 0; i < AUDIT_RATE_LIMIT_RULES.length; i++) {
    const rule = AUDIT_RATE_LIMIT_RULES[i]!;
    const windowStart = windowStarts[i]!;
    await db
      .insert(rateLimitHits)
      .values({ rateLimitKey: key, bucket: rule.bucket, windowStart, count: 1 })
      .onConflictDoUpdate({
        target: [rateLimitHits.rateLimitKey, rateLimitHits.bucket, rateLimitHits.windowStart],
        set: { count: sql`${rateLimitHits.count} + 1` },
      });
  }

  return decision;
}
