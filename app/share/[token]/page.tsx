// app/share/[token]/page.tsx — public, read-only, noindex. Looked up by the
// unguessable share token only (no visitor/owner check), per spec: share
// links must keep working for anyone holding the link, from any device.

import { notFound } from "next/navigation";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { getReportByShareToken, reportRowToView } from "@/lib/db/reports";
import { recordReportView } from "@/lib/db/reportViews";
import { ReportDocument } from "@/components/ReportDocument";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await getReportByShareToken(token);
  if (!row) notFound();

  const headerList = await headers();
  await recordReportView({
    reportId: row.id,
    viaShareLink: true,
    viewerIp: headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: headerList.get("user-agent"),
  });

  const view = reportRowToView(row);
  return <ReportDocument view={view} shareUrl={null} />;
}
