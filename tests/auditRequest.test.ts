import { describe, it, expect } from "vitest";
import { auditRequestSchema } from "../lib/validation/auditRequest";

describe("auditRequestSchema", () => {
  it("accepts a plain https URL", () => {
    const result = auditRequestSchema.safeParse({ url: "https://example.com/page" });
    expect(result.success).toBe(true);
  });

  it("accepts an optional valid userAgentPreset", () => {
    const result = auditRequestSchema.safeParse({ url: "https://example.com/", userAgentPreset: "googlebot" });
    expect(result.success).toBe(true);
  });

  it("rejects a missing url", () => {
    expect(auditRequestSchema.safeParse({}).success).toBe(false);
  });

  it("rejects a non-URL string", () => {
    expect(auditRequestSchema.safeParse({ url: "not a url" }).success).toBe(false);
  });

  it("rejects ftp:// and other non-http(s) schemes", () => {
    expect(auditRequestSchema.safeParse({ url: "ftp://example.com/file" }).success).toBe(false);
  });

  it("rejects an invalid userAgentPreset value", () => {
    expect(auditRequestSchema.safeParse({ url: "https://example.com/", userAgentPreset: "bingbot" }).success).toBe(
      false
    );
  });

  it("rejects a url over 2048 characters", () => {
    const longUrl = "https://example.com/" + "a".repeat(2048);
    expect(auditRequestSchema.safeParse({ url: longUrl }).success).toBe(false);
  });

  it("trims whitespace around the url", () => {
    const result = auditRequestSchema.safeParse({ url: "  https://example.com/  " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.url).toBe("https://example.com/");
  });
});
