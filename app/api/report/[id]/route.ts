// app/api/report/[id]/route.ts
// GET — owner view of a single report (cookie-scoped). Unknown or foreign
// ids return 404, never 403, so existence is never leaked.

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getOwnedReportById, reportRowToView } from "@/lib/db/reports";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor/visitorId";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cookieStore = await cookies();
  const visitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  if (!visitorId) {
    return NextResponse.json({ error: { code: "not_found", message: "Report not found." } }, { status: 404 });
  }

  const row = await getOwnedReportById(id, visitorId);
  if (!row) {
    return NextResponse.json({ error: { code: "not_found", message: "Report not found." } }, { status: 404 });
  }

  return NextResponse.json({ reportId: row.id, shareToken: row.shareToken, view: reportRowToView(row) });
}
