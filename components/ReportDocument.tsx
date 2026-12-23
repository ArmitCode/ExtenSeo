// components/ReportDocument.tsx
// Pure presentational server component. Renders a ReportViewModel (already
// shaped by lib/report/buildReportView.ts) — no data fetching here, so the
// same component renders the owner page, the share page, and (by navigating
// to one of those pages) the PDF export.

import type { ReportViewModel } from "@/lib/report/buildReportView";
import type { Severity } from "@/lib/audit/types";

const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Critical",
  warning: "Warning",
  ok: "Passed",
  info: "Info",
};

function ScoreCircle({ score, grade }: { score: number; grade: string }) {
  return (
    <div className={`score-circle score-grade-${grade}`}>
      <span className="num">{score}</span>
      <span className="grade">Grade {grade}</span>
    </div>
  );
}

function FindingRow({ finding }: { finding: ReportViewModel["sections"][number]["findings"][number] }) {
  return (
    <div className="finding">
      <div className="finding-title-row">
        <span className={`finding-dot dot-${finding.severity}`} />
        <span className="finding-title">{finding.title}</span>
      </div>
      <div className="finding-body">
        <div>
          <span className="label">Checked: </span>
          {finding.whatWeChecked}
        </div>
        <div>
          <span className="label">Expected: </span>
          {finding.expected}
        </div>
        <div>
          <span className="label">Found: </span>
          {finding.actual}
        </div>
        {finding.severity !== "ok" && (
          <div>
            <span className="label">Why it matters: </span>
            {finding.whyItMatters}
          </div>
        )}
        {finding.severity !== "ok" && (
          <div>
            <span className="label">Recommendation: </span>
            {finding.recommendation}
          </div>
        )}
        {finding.evidence.snippet && (
          <div>
            <span className="label">Evidence: </span>
            <code>{finding.evidence.snippet}</code>
          </div>
        )}
      </div>
    </div>
  );
}

function ReportSectionBlock({ section }: { section: ReportViewModel["sections"][number] }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{section.label}</h2>
        <div className="badge-row">
          {(["critical", "warning", "ok", "info"] as Severity[])
            .filter((sev) => section.counts[sev] > 0)
            .map((sev) => (
              <span key={sev} className={`badge badge-${sev}`}>
                {section.counts[sev]} {SEVERITY_LABEL[sev]}
              </span>
            ))}
        </div>
      </div>
      {section.findings.map((finding) => (
        <FindingRow key={finding.id} finding={finding} />
      ))}
    </section>
  );
}

export function ReportDocument({ view, shareUrl }: { view: ReportViewModel; shareUrl: string | null }) {
  if (view.status === "failed") {
    return (
      <div className="page">
        <div className="error-box">
          <h1>Audit failed</h1>
          <p>
            {view.requestedUrl} could not be audited: <strong>{view.error?.message}</strong>
          </p>
          <p className="footer-note">Error code: {view.error?.code}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="score-header">
        {view.score !== null && view.scoreGrade !== null && <ScoreCircle score={view.score} grade={view.scoreGrade} />}
        <div className="header-meta">
          <h1>{view.finalUrl ?? view.requestedUrl}</h1>
          <div className="sub">
            Generated {new Date(view.generatedAt).toLocaleString("en-US")} · Engine v{view.engineVersion}
            {shareUrl && (
              <>
                {" "}
                ·{" "}
                <a href={shareUrl} target="_blank" rel="noreferrer">
                  Public share link
                </a>
              </>
            )}
          </div>
        </div>
      </div>

      {view.sections.map((section) => (
        <ReportSectionBlock key={section.module} section={section} />
      ))}

      <p className="footer-note">
        ScopeSEO audit engine v{view.engineVersion} · Score = 100 − sum of penalties, clamped 0–100 · This report is an
        immutable snapshot and does not re-fetch live data.
      </p>
    </div>
  );
}
