import { describe, it, expect } from "vitest";
import { buildReportView, scoreToGrade } from "../lib/report/buildReportView";
import type { AuditResult, Finding } from "../lib/audit/types";

function finding(overrides: Partial<Finding>): Finding {
  return {
    id: "test/x",
    module: "overview",
    severity: "warning",
    title: "T",
    whatWeChecked: "N/A",
    expected: "N/A",
    actual: "N/A",
    evidence: { snippet: null, selectorOrPath: null, matchedValue: null, position: null },
    whyItMatters: "N/A",
    recommendation: "N/A",
    weight: 1,
    penalty: 1,
    referenceUrl: null,
    ...overrides,
  };
}

describe("scoreToGrade", () => {
  it.each([
    [100, "A"],
    [90, "A"],
    [89, "B"],
    [80, "B"],
    [79, "C"],
    [70, "C"],
    [69, "D"],
    [60, "D"],
    [59, "F"],
    [0, "F"],
  ])("maps score %i to grade %s", (score, grade) => {
    expect(scoreToGrade(score)).toBe(grade);
  });
});

describe("buildReportView", () => {
  it("groups findings by module in the fixed display order, skipping modules with none", () => {
    const result: AuditResult = {
      status: "success",
      error: null,
      score: 82,
      scoreBreakdown: { startingScore: 100, rows: [], totalPenalty: 18, finalScore: 82 },
      rawFacts: null,
      findings: [
        finding({ id: "a", module: "links" }),
        finding({ id: "b", module: "overview", severity: "critical" }),
        finding({ id: "c", module: "overview", severity: "ok" }),
        finding({ id: "d", module: "images", severity: "info" }),
      ],
    };

    const view = buildReportView({ generatedAt: "2026-01-01T00:00:00.000Z", engineVersion: "1.0.0", result });

    expect(view.sections.map((s) => s.module)).toEqual(["overview", "images", "links"]); // fixed order, not input order
    expect(view.scoreGrade).toBe("B");

    const overview = view.sections.find((s) => s.module === "overview")!;
    expect(overview.counts.critical).toBe(1);
    expect(overview.counts.ok).toBe(1);
    expect(overview.counts.warning).toBe(0);
  });

  it("passes through status/error for a failed audit with a null score and no sections", () => {
    const result: AuditResult = {
      status: "failed",
      error: { code: "timeout", message: "Request timed out." },
      score: null,
      scoreBreakdown: null,
      rawFacts: null,
      findings: [],
    };
    const view = buildReportView({ generatedAt: "2026-01-01T00:00:00.000Z", engineVersion: "1.0.0", result });
    expect(view.status).toBe("failed");
    expect(view.error?.code).toBe("timeout");
    expect(view.score).toBeNull();
    expect(view.scoreGrade).toBeNull();
    expect(view.sections).toHaveLength(0);
  });
});
