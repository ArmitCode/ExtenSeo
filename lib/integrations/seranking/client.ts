// lib/integrations/seranking/client.ts
//
// *** VERIFY AGAINST SE RANKING'S CURRENT API DOCS BEFORE PRODUCTION USE ***
// This environment has no web access, so I could not confirm SE Ranking's
// current API base URL, auth header format, or exact endpoint paths/
// response field names against their live documentation. Everything below
// — the base URL, "/sites", the positions endpoint shape, the response
// field names — is a best-effort placeholder written from general
// knowledge of how a rank-tracking REST API is typically shaped (API-key
// auth, a project/sites list endpoint, a per-keyword position-history
// endpoint). Treat every literal string below as needing a check against
// https://seranking.com/api.html (or wherever their current reference
// lives) before this ever makes a real call. The module boundary itself —
// one isolated client file, called only from the routes/cron below, never
// imported by the audit engine — is the part that's solid regardless of
// exact endpoint details, and is what lets the real values be swapped in
// as a one-file change.

const SERANKING_API_BASE = "https://api4.seranking.com";

export class SeRankingApiError extends Error {
  status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
    this.name = "SeRankingApiError";
  }
}

async function serankingFetch(path: string, apiKey: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`${SERANKING_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new SeRankingApiError(`SE Ranking API returned ${res.status}: ${body.slice(0, 300)}`, res.status);
  }
  return res.json();
}

export interface SeRankingProject {
  id: string;
  domain: string;
}

/** Validates the API key and lists the account's tracked sites/projects.
 *  Used both at connect-time (confirms the key works) and to refresh the
 *  project list. VERIFY the path and response shape — see the file header. */
export async function listProjects(apiKey: string): Promise<SeRankingProject[]> {
  const data = (await serankingFetch("/sites", apiKey)) as { sites?: unknown[] } | unknown[];
  const raw: unknown[] = Array.isArray(data) ? data : (data.sites ?? []);
  return raw.map((entry) => {
    const s = entry as Record<string, unknown>;
    return { id: String(s.id ?? s.site_id), domain: String(s.domain ?? s.url) };
  });
}

export interface SeRankingKeywordPosition {
  keyword: string;
  searchEngine: string;
  device: string;
  date: string; // YYYY-MM-DD
  position: number | null;
  url: string | null;
  searchVolume: number | null;
}

/** Fetches keyword positions for one project over a date range. VERIFY the
 *  path, query params and response field names — see the file header. */
export async function getKeywordPositions(
  apiKey: string,
  projectId: string,
  dateFrom: string,
  dateTo: string
): Promise<SeRankingKeywordPosition[]> {
  const params = new URLSearchParams({ site_id: projectId, date_from: dateFrom, date_to: dateTo });
  const data = (await serankingFetch(`/sites/${encodeURIComponent(projectId)}/positions?${params.toString()}`, apiKey)) as
    | { positions?: unknown[] }
    | unknown[];
  const raw: unknown[] = Array.isArray(data) ? data : (data.positions ?? []);
  return raw.map((entry) => {
    const p = entry as Record<string, unknown>;
    return {
      keyword: String(p.keyword ?? p.kw),
      searchEngine: String(p.search_engine ?? "google"),
      device: String(p.device ?? "desktop"),
      date: String(p.date),
      position: p.position === undefined || p.position === null ? null : Number(p.position),
      url: (p.url as string | undefined) ?? null,
      searchVolume: p.volume === undefined || p.volume === null ? null : Number(p.volume),
    };
  });
}
