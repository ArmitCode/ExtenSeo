// lib/integrations/gsc/queryPageCache.ts
// On-demand (not cron-driven) top-queries-for-a-page lookup, cached 24h in
// gsc_query_page_cache per spec B1/B8. Used by the audit page's Search
// Console tab — never re-fetched on every report view, only when the
// cached entry for this exact (property, page, range) is missing or stale.

import { and, eq, gt } from "drizzle-orm";
import { db } from "../../db/client";
import { gscQueryPageCache } from "../../db/schema";
import { querySearchAnalytics } from "./searchAnalytics";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface TopQueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export async function getTopQueriesForPage(
  propertyId: string,
  siteUrl: string,
  page: string,
  rangeStart: string,
  rangeEnd: string,
  accessToken: string
): Promise<TopQueryRow[]> {
  const cutoff = new Date(Date.now() - CACHE_TTL_MS);

  const [cached] = await db
    .select()
    .from(gscQueryPageCache)
    .where(
      and(
        eq(gscQueryPageCache.propertyId, propertyId),
        eq(gscQueryPageCache.page, page),
        eq(gscQueryPageCache.rangeStart, rangeStart),
        eq(gscQueryPageCache.rangeEnd, rangeEnd),
        gt(gscQueryPageCache.fetchedAt, cutoff)
      )
    )
    .limit(1);

  if (cached) {
    return cached.payload as TopQueryRow[];
  }

  const rows = await querySearchAnalytics(accessToken, siteUrl, {
    startDate: rangeStart,
    endDate: rangeEnd,
    dimensions: ["query"],
    dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: page }] }],
    rowLimit: 10,
  });

  const payload: TopQueryRow[] = rows.map((r) => ({
    query: r.keys[0]!,
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    position: r.position,
  }));

  await db
    .insert(gscQueryPageCache)
    .values({ propertyId, page, rangeStart, rangeEnd, payload, fetchedAt: new Date() })
    .onConflictDoUpdate({
      target: [gscQueryPageCache.propertyId, gscQueryPageCache.page, gscQueryPageCache.rangeStart, gscQueryPageCache.rangeEnd],
      set: { payload, fetchedAt: new Date() },
    });

  return payload;
}
