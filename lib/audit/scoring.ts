// lib/audit/scoring.ts
// Fixed, published formula: score = 100 - sum(penalties), clamped to 0..100.
// No randomness, no AI. The returned breakdown is what the report prints so a
// reader can recompute the score by hand.

import type { Finding, ScoreBreakdown, ScoreBreakdownRow } from "./types";

export function computeScore(findings: Finding[]): ScoreBreakdown {
  const rows: ScoreBreakdownRow[] = findings
    .filter((f) => f.penalty > 0)
    .map((f) => ({
      findingId: f.id,
      module: f.module,
      title: f.title,
      weight: f.weight,
      penalty: f.penalty,
      severity: f.severity,
    }));

  const totalPenalty = rows.reduce((sum, r) => sum + r.penalty, 0);
  const finalScore = Math.max(0, Math.min(100, 100 - totalPenalty));

  return {
    startingScore: 100,
    rows,
    totalPenalty,
    finalScore,
  };
}
