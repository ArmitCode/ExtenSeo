// lib/db/reportViews.ts
import crypto from "node:crypto";
import { db } from "./client";
import { reportViews } from "./schema";

/** Hashes an IP before storing it — report_views tracks view counts, not
 *  who specifically viewed a report, so we never persist a raw IP address. */
export function hashIp(ip: string): string {
  return crypto.createHash("sha256").update(ip).digest("hex");
}

export async function recordReportView(input: {
  reportId: string;
  viaShareLink: boolean;
  viewerIp: string | null;
  userAgent: string | null;
}) {
  await db.insert(reportViews).values({
    reportId: input.reportId,
    viaShareLink: input.viaShareLink,
    viewerIpHash: input.viewerIp ? hashIp(input.viewerIp) : null,
    userAgent: input.userAgent,
  });
}
