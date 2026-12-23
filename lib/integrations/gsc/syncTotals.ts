// lib/integrations/gsc/syncTotals.ts
// Syncs the rolling 7-day totals window for one property into
// gsc_daily_totals. Search Console revises the last couple of days'
// numbers as more data comes in, so re-syncing the same 7 days daily keeps
// them current rather than leaving early estimates stuck in the table.

import { db } from "../../db/client";
import { gscDailyTotals } from "../../db/schema";
import { querySearchAnalytics } from "./searchAnalytics";

const WINDOW_DAYS = 7;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function syncPropertyTotals(propertyId: string, siteUrl: string, accessToken: string): Promise<number> {
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 1); // GSC data lags ~2-3 days; yesterday is the freshest reliable end date
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (WINDOW_DAYS - 1));

  const rows = await querySearchAnalytics(accessToken, siteUrl, {
    startDate: isoDate(start),
    endDate: isoDate(end),
    dimensions: ["date"],
  });

  for (const row of rows) {
    const date = row.keys[0]!;
    await db
      .insert(gscDailyTotals)
      .values({
        propertyId,
        date,
        clicks: row.clicks,
        impressions: row.impressions,
        ctr: row.ctr.toFixed(4),
        position: row.position.toFixed(2),
      })
      .onConflictDoUpdate({
        target: [gscDailyTotals.propertyId, gscDailyTotals.date],
        set: {
          clicks: row.clicks,
          impressions: row.impressions,
          ctr: row.ctr.toFixed(4),
          position: row.position.toFixed(2),
        },
      });
  }

  return rows.length;
}
