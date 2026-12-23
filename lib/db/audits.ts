// lib/db/audits.ts
// Data-access functions for the audits table. Thin wrappers around Drizzle —
// kept separate from the API route so route handlers stay focused on
// HTTP concerns (status codes, cookies) and this stays focused on SQL.

import { eq, and, desc } from "drizzle-orm";
import { db } from "./client";
import { audits } from "./schema";
import type { AuditResult } from "../audit/types";
import { ENGINE_VERSION } from "../audit";

export interface InsertAuditInput {
  visitorId: string;
  requestedUrl: string;
  userAgent: string;
  renderMode: string;
  result: AuditResult;
}

export async function insertAudit(input: InsertAuditInput) {
  const [row] = await db
    .insert(audits)
    .values({
      visitorId: input.visitorId,
      requestedUrl: input.requestedUrl,
      finalUrl: input.result.rawFacts?.finalUrl ?? null,
      userAgent: input.userAgent,
      renderMode: input.renderMode,
      status: input.result.status,
      errorCode: input.result.error?.code ?? null,
      errorMessage: input.result.error?.message ?? null,
      score: input.result.score,
      scoreBreakdown: input.result.scoreBreakdown,
      rawFacts: input.result.rawFacts,
      findings: input.result.findings,
      engineVersion: ENGINE_VERSION,
    })
    .returning();

  if (!row) {
    throw new Error("Insert into audits returned no row.");
  }
  return row;
}

/** Returns the audit only if it belongs to this visitor — callers must treat
 *  a null result as "not found" (404), never distinguishing "doesn't exist"
 *  from "exists but isn't yours", so foreign ids never leak existence. */
export async function getOwnedAuditById(auditId: string, visitorId: string) {
  const [row] = await db
    .select()
    .from(audits)
    .where(and(eq(audits.id, auditId), eq(audits.visitorId, visitorId)))
    .limit(1);
  return row ?? null;
}

export async function listAuditsForVisitor(visitorId: string, limit = 20) {
  return db
    .select()
    .from(audits)
    .where(eq(audits.visitorId, visitorId))
    .orderBy(desc(audits.createdAt))
    .limit(limit);
}
