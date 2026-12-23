import { describe, it, expect } from "vitest";
import { evaluateRateLimit, windowStartMs, AUDIT_RATE_LIMIT_RULES, type WindowCount } from "../lib/rateLimit/rateLimiter";

const MINUTE = { bucket: "minute", windowMs: 60_000, limit: 5 };
const HOUR = { bucket: "hour", windowMs: 3_600_000, limit: 60 };

describe("rateLimiter", () => {
  it("allows the first request in a fresh window", () => {
    const decision = evaluateRateLimit(0, [MINUTE], []);
    expect(decision.allowed).toBe(true);
  });

  it("allows up to the limit and denies the one after it", () => {
    const now = 1_000;
    const windowStart = windowStartMs(MINUTE, now);
    const counts: WindowCount[] = [{ bucket: "minute", windowStart, count: 4 }];
    expect(evaluateRateLimit(now, [MINUTE], counts).allowed).toBe(true); // 4 -> 5th request, at the limit

    const atLimit: WindowCount[] = [{ bucket: "minute", windowStart, count: 5 }];
    const decision = evaluateRateLimit(now, [MINUTE], atLimit);
    expect(decision.allowed).toBe(false);
    expect(decision.exceededBucket).toBe("minute");
    expect(decision.retryAfterMs).toBe(windowStart + MINUTE.windowMs - now);
  });

  it("checks rules in order and reports whichever is exceeded first", () => {
    const now = 1_000;
    const minuteWs = windowStartMs(MINUTE, now);
    const hourWs = windowStartMs(HOUR, now);
    const counts: WindowCount[] = [
      { bucket: "minute", windowStart: minuteWs, count: 2 }, // fine
      { bucket: "hour", windowStart: hourWs, count: 60 }, // at the hourly limit
    ];
    const decision = evaluateRateLimit(now, [MINUTE, HOUR], counts);
    expect(decision.allowed).toBe(false);
    expect(decision.exceededBucket).toBe("hour");
  });

  it("resets once a new window starts", () => {
    const counts: WindowCount[] = [{ bucket: "minute", windowStart: 0, count: 5 }];
    // 60_000ms later we're in a brand new minute window, so the old count doesn't apply.
    const decision = evaluateRateLimit(60_000, [MINUTE], counts);
    expect(decision.allowed).toBe(true);
  });

  it("exports exactly the documented default rules (5/min, 60/hour)", () => {
    expect(AUDIT_RATE_LIMIT_RULES).toEqual([
      { bucket: "minute", windowMs: 60_000, limit: 5 },
      { bucket: "hour", windowMs: 3_600_000, limit: 60 },
    ]);
  });
});
