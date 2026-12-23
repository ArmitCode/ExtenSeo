// lib/audit/checks/linksBroken.ts
// Optional bounded broken-link check. NOT part of the default pure pipeline:
// it performs network I/O, so the orchestrator only calls it when the caller
// explicitly opts in (checkBrokenLinks: true on the audit request).
//
// Bounds per spec: HEAD requests, max 30 links, concurrency 5, 8s timeout each.

import type { LinkRow } from "../types";

export interface BrokenLinkResult {
  url: string;
  status: number | null;
  ok: boolean;
  error: string | null;
}

const MAX_LINKS = 30;
const CONCURRENCY = 5;
const TIMEOUT_MS = 8_000;

export async function checkBrokenLinks(links: LinkRow[]): Promise<BrokenLinkResult[]> {
  const candidates = links.filter((l) => /^https?:\/\//i.test(l.resolvedUrl)).map((l) => l.resolvedUrl);
  const unique = Array.from(new Set(candidates)).slice(0, MAX_LINKS);

  const results: BrokenLinkResult[] = new Array(unique.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const i = nextIndex;
      nextIndex += 1;
      if (i >= unique.length) return;
      const url = unique[i]!;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: controller.signal });
        results[i] = { url, status: res.status, ok: res.status < 400, error: null };
      } catch (err: any) {
        results[i] = {
          url,
          status: null,
          ok: false,
          error: err?.name === "AbortError" ? "timeout" : err?.message ?? "request failed",
        };
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, unique.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
