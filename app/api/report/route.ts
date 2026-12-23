// app/api/report/route.ts
// POST /api/report — turns an existing (successful) audit into an immutable
// report snapshot + share token. Body: { auditId: string }.

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { createReportFromAudit, ReportCreationError } from "@/lib/db/reports";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor/visitorId";

const bodySchema = z.object({ auditId: z.string().uuid() });

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const visitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  if (!visitorId) {
    // No visitor cookie means this client has never created an audit, so it
    // cannot own one either — treat it the same as a not-found audit.
    return NextResponse.json({ error: { code: "not_found", message: "Audit not found." } }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_body", message: "Request body must be valid JSON." } },
      { status: 400 }
    );
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: parsed.error.issues[0]?.message ?? "Invalid request." } },
      { status: 400 }
    );
  }

  try {
    const report = await createReportFromAudit(parsed.data.auditId, visitorId);
    return NextResponse.json(
      { reportId: report.id, shareToken: report.shareToken },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof ReportCreationError) {
      if (err.code === "audit_not_found") {
        // Never distinguish "doesn't exist" from "exists but isn't yours".
        return NextResponse.json({ error: { code: "not_found", message: "Audit not found." } }, { status: 404 });
      }
      return NextResponse.json(
        { error: { code: "audit_failed", message: "Cannot generate a report from a failed audit." } },
        { status: 422 }
      );
    }
    throw err;
  }
}
