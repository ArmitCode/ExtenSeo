// lib/report/buildReportView.ts
// Pure function: takes a stored AuditResult (whatever is in reports.snapshot
// or audits.rawFacts/findings) and shapes it into the view model the report
// page, the PDF export and the JSON/CSV exports all read from. No DB, no
// fetch, no React — this is what makes it unit-testable and what guarantees
// a report never needs to "re-compute" anything after it's generated.

import type { AuditResult, AuditStatus, AuditError, Finding, ModuleName, RawFacts, ScoreBreakdown, Severity } from "../audit/types";

export interface ReportSection {
  module: ModuleName;
  label: string;
  findings: Finding[];
  counts: Record<Severity, number>;
}

export interface ReportViewModel {
  generatedAt: string;
  engineVersion: string;
  requestedUrl: string;
  finalUrl: string | null;
  status: AuditStatus;
  error: AuditError | null;
  score: number | null;
  scoreGrade: string | null;
  scoreBreakdown: ScoreBreakdown | null;
  sections: ReportSection[];
  rawFacts: RawFacts | null;
}

export interface ReportSnapshot {
  generatedAt: string;
  engineVersion: string;
  result: AuditResult;
}

const MODULE_LABELS: Record<ModuleName, string> = {
  overview: "Overview",
  headings: "Headings",
  links: "Links",
  images: "Images",
  schema: "Schema",
  social: "Social",
  density: "Keyword Density",
  technologies: "Technologies",
  "user-agent": "User-Agent View",
  history: "Scan History",
};

// Display order, independent of the order checks happened to run in.
const MODULE_ORDER: ModuleName[] = [
  "overview",
  "headings",
  "images",
  "links",
  "schema",
  "social",
  "density",
  "technologies",
  "user-agent",
  "history",
];

const SEVERITIES: Severity[] = ["critical", "warning", "ok", "info"];

export function scoreToGrade(score: number): string {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

export function buildReportView(snapshot: ReportSnapshot): ReportViewModel {
  const { generatedAt, engineVersion, result } = snapshot;

  const byModule = new Map<ModuleName, Finding[]>();
  for (const finding of result.findings) {
    const list = byModule.get(finding.module);
    if (list) {
      list.push(finding);
    } else {
      byModule.set(finding.module, [finding]);
    }
  }

  const sections: ReportSection[] = MODULE_ORDER.filter((moduleName) => byModule.has(moduleName)).map(
    (moduleName) => {
      const findings = byModule.get(moduleName)!;
      const counts = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
      for (const finding of findings) counts[finding.severity] += 1;
      return { module: moduleName, label: MODULE_LABELS[moduleName], findings, counts };
    }
  );

  return {
    generatedAt,
    engineVersion,
    requestedUrl: result.rawFacts?.requestedUrl ?? "",
    finalUrl: result.rawFacts?.finalUrl ?? null,
    status: result.status,
    error: result.error,
    score: result.score,
    scoreGrade: result.score !== null ? scoreToGrade(result.score) : null,
    scoreBreakdown: result.scoreBreakdown,
    sections,
    rawFacts: result.rawFacts,
  };
}
