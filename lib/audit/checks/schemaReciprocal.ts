// lib/audit/checks/schemaReciprocal.ts
// Optional, bounded "does the linked page link back?" check for hreflang
// entries. NOT part of the default pure pipeline (network I/O), same pattern
// as linksBroken.ts. The orchestrator only calls this when the caller opts
// in (e.g. checkHreflangReciprocity: true on the audit request).
//
// Bounds (not specified numerically in the brief; chosen to mirror the
// bounded broken-link check's spirit): max 10 alternates, concurrency 3,
// 8s timeout each, GET (not HEAD, since we must parse the response body).

import * as cheerio from "cheerio";
import type { HreflangEntry } from "../types";

export interface ReciprocalCheckResult {
  lang: string;
  href: string;
  ok: boolean;
  linksBack: boolean | null; // null when the fetch itself failed
  error: string | null;
}

const MAX_ENTRIES = 10;
const CONCURRENCY = 3;
const TIMEOUT_MS = 8_000;

function normalize(u: string): string {
  try {
    const parsed = new URL(u);
    parsed.hash = "";
    return parsed.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return u.toLowerCase();
  }
}

export async function checkHreflangReciprocity(
  entries: HreflangEntry[],
  originUrl: string
): Promise<ReciprocalCheckResult[]> {
  const normalizedOrigin = normalize(originUrl);
  const candidates = entries
    .filter((e) => /^https?:\/\//i.test(e.resolvedHref) && normalize(e.resolvedHref) !== normalizedOrigin)
    .slice(0, MAX_ENTRIES);

  const results: ReciprocalCheckResult[] = new Array(candidates.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const i = nextIndex;
      nextIndex += 1;
      if (i >= candidates.length) return;
      const entry = candidates[i]!;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(entry.resolvedHref, { method: "GET", redirect: "follow", signal: controller.signal });
        const contentType = res.headers.get("content-type") ?? "";
        if (!contentType.includes("html")) {
          results[i] = { lang: entry.lang, href: entry.resolvedHref, ok: true, linksBack: false, error: null };
          continue;
        }
        const html = await res.text();
        const $ = cheerio.load(html);
        const linksBack = $('link[rel="alternate"][hreflang]').toArray().some((el) => {
          const href = $(el).attr("href");
          if (!href) return false;
          try {
            return normalize(new URL(href, entry.resolvedHref).toString()) === normalizedOrigin;
          } catch {
            return false;
          }
        });
        results[i] = { lang: entry.lang, href: entry.resolvedHref, ok: true, linksBack, error: null };
      } catch (err: any) {
        results[i] = {
          lang: entry.lang,
          href: entry.resolvedHref,
          ok: false,
          linksBack: null,
          error: err?.name === "AbortError" ? "timeout" : err?.message ?? "request failed",
        };
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
