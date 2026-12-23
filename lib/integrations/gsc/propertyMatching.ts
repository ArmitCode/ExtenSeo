// lib/integrations/gsc/propertyMatching.ts
// Pure URL -> GSC property matching. No network, no DB — fully unit
// testable. Given a URL, picks the most specific connected property:
// - url_prefix ("https://example.com/blog/"): the URL starts with the
//   exact string.
// - domain ("sc-domain:example.com"): the hostname equals the domain or
//   ends with "." + domain (so subdomains match a domain property).
// - If several match, the longest siteUrl wins (most specific).
// Never guesses: returns null when nothing matches.

export interface GscPropertyLike {
  siteUrl: string;
  kind: "url_prefix" | "domain";
}

export function matchProperty<T extends GscPropertyLike>(url: string, properties: T[]): T | null {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }

  const matches = properties.filter((p) => {
    if (p.kind === "url_prefix") {
      return url.startsWith(p.siteUrl);
    }
    const domain = p.siteUrl.replace(/^sc-domain:/i, "").toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  });

  if (matches.length === 0) return null;

  // Longest siteUrl = most specific. Ties broken by original array order
  // (stable sort), so callers get deterministic results for identical input.
  return [...matches].sort((a, b) => b.siteUrl.length - a.siteUrl.length)[0]!;
}
