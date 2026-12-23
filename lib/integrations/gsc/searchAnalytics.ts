// lib/integrations/gsc/searchAnalytics.ts
// Thin wrapper around the Search Console searchAnalytics.query endpoint.
// One real endpoint, documented here rather than scattered across callers.

export interface SearchAnalyticsRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export async function querySearchAnalytics(
  accessToken: string,
  siteUrl: string,
  body: {
    startDate: string;
    endDate: string;
    dimensions: string[];
    dimensionFilterGroups?: unknown[];
    rowLimit?: number;
    startRow?: number;
  }
): Promise<SearchAnalyticsRow[]> {
  const res = await fetch(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ rowLimit: 25000, startRow: 0, dataState: "final", ...body }),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`searchAnalytics.query returned ${res.status}: ${text.slice(0, 300)}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  const json = await res.json();
  return json.rows ?? [];
}
