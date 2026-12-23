// lib/db/reports.ts
// Data-access for the reports table: creating an immutable snapshot from an
// audit, and reading it back either as the owner or via a public share token.
// Per spec: a report is generated once and never re-fetches live data —
// everything a viewer sees comes out of the `snapshot` column.

import { eq, and } from "drizzle-orm";
import { customAlphabet } from "nanoid";
import { db } from "./client";
import { reports } from "./schema";
import { getOwnedAuditById } from "./audits";
import { buildReportView, type ReportSnapshot } from "../report/buildReportView";
import { ENGINE_VERSION } from "../audit";
import type { AuditResult } from "../audit/types";

// URL-safe, no look-alike characters, 24 chars — long enough to be
// unguessable for a public share link without a lookup throttle.
const generateShareToken = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 24);

export class ReportCreationError extends Error {
  code: "audit_not_found" | "audit_failed";
  constructor(code: "audit_not_found" | "audit_failed", message: string) {
    super(message);
    this.code = code;
    this.name = "ReportCreationError";
  }
}

export async function createReportFromAudit(auditId: string, visitorId: string) {
  const audit = await getOwnedAuditById(auditId, visitorId);
  if (!audit) {
    throw new ReportCreationError("audit_not_found", "No audit with that id belongs to this visitor.");
  }
  if (audit.status !== "success") {
    throw new ReportCreationError("audit_failed", "Cannot generate a report from a failed audit.");
  }

  const result: AuditResult = {
    status: audit.status as AuditResult["status"],
    error: null,
    score: audit.score,
    scoreBreakdown: audit.scoreBreakdown as AuditResult["scoreBreakdown"],
    rawFacts: audit.rawFacts as AuditResult["rawFacts"],
    findings: audit.findings as AuditResult["findings"],
  };

  const snapshot: ReportSnapshot = {
    generatedAt: new Date().toISOString(),
    engineVersion: audit.engineVersion || ENGINE_VERSION,
    result,
  };

  const [row] = await db
    .insert(reports)
    .values({
      auditId: audit.id,
      visitorId,
      shareToken: generateShareToken(),
      snapshot,
    })
    .returning();

  if (!row) throw new Error("Insert into reports returned no row.");
  return row;
}

/** Owner view: the report only if this visitor created it. Null means "treat
 *  as 404" — never reveal whether a report with that id exists for someone
 *  else. */
export async function getOwnedReportById(reportId: string, visitorId: string) {
  const [row] = await db
    .select()
    .from(reports)
    .where(and(eq(reports.id, reportId), eq(reports.visitorId, visitorId)))
    .limit(1);
  return row ?? null;
}

/** Public view: looked up by the unguessable share token only, no visitor
 *  check — this is what /share/[token] uses, and it must keep working for
 *  links created by a different visitor/session than the one viewing it. */
export async function getReportByShareToken(shareToken: string) {
  const [row] = await db.select().from(reports).where(eq(reports.shareToken, shareToken)).limit(1);
  return row ?? null;
}

export function reportRowToView(row: { snapshot: unknown }) {
  return buildReportView(row.snapshot as ReportSnapshot);
}
