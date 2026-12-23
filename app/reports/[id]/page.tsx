// app/reports/[id]/page.tsx — owner view of a report (cookie-scoped).
// Unknown or foreign ids render notFound() -> Next.js 404, never a 403,
// so a guessed id never confirms whether a report exists.

import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getOwnedReportById, reportRowToView } from "@/lib/db/reports";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor/visitorId";
import { ReportDocument } from "@/components/ReportDocument";

export default async function OwnerReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cookieStore = await cookies();
  const visitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  if (!visitorId) notFound();

  const row = await getOwnedReportById(id, visitorId);
  if (!row) notFound();

  const view = reportRowToView(row);
  const appUrl = process.env.APP_URL ?? "";
  const shareUrl = appUrl ? `${appUrl}/share/${row.shareToken}` : `/share/${row.shareToken}`;

  return <ReportDocument view={view} shareUrl={shareUrl} />;
}
