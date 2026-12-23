// lib/audit/checks/links.ts
// Links module (parsing part, pure): total, unique, internal vs external,
// rel attributes (nofollow/sponsored/ugc), empty anchor detection.
// The bounded broken-link HEAD check lives separately in linksBroken.ts
// because it performs network I/O and is optional per spec section 2.3.

import type { CheerioAPI } from "cheerio";
import type { Finding, LinkRow } from "../types";

export interface LinksOutput {
  links: LinkRow[];
  findings: Finding[];
}

function f(partial: Omit<Finding, "module">): Finding {
  return { module: "links", ...partial };
}

function noEvidence(): Finding["evidence"] {
  return { snippet: null, selectorOrPath: null, matchedValue: null, position: null };
}

export function runLinks($: CheerioAPI, finalUrl: string): LinksOutput {
  let baseHost: string | null = null;
  try {
    baseHost = new URL(finalUrl).hostname.replace(/^www\./, "");
  } catch {
    baseHost = null;
  }

  const anchorEls = $("a[href]").toArray();
  const links: LinkRow[] = anchorEls.map((el) => {
    const $el = $(el);
    const href = $el.attr("href") ?? "";
    let resolvedUrl = href;
    let isInternal = false;
    let isExternal = false;
    try {
      const u = new URL(href, finalUrl);
      resolvedUrl = u.toString();
      if (u.protocol === "http:" || u.protocol === "https:") {
        const host = u.hostname.replace(/^www\./, "");
        isInternal = baseHost !== null && host === baseHost;
        isExternal = !isInternal;
      }
    } catch {
      isInternal = !/^[a-z]+:/i.test(href) && !href.startsWith("//");
      isExternal = !isInternal;
    }
    const relAttr = $el.attr("rel") ?? "";
    const rel = relAttr.split(/\s+/).filter(Boolean);
    const anchorText = $el.text().replace(/\s+/g, " ").trim();
    const hasImageChild = $el.find("img").length > 0;
    return {
      url: href,
      resolvedUrl,
      anchorText,
      isInternal,
      isExternal,
      rel,
      isNofollow: rel.includes("nofollow"),
      isSponsored: rel.includes("sponsored"),
      isUgc: rel.includes("ugc"),
      hasEmptyAnchor: anchorText.length === 0 && !hasImageChild,
    };
  });

  const findings: Finding[] = [];
  const total = links.length;
  const uniqueUrls = new Set(links.map((l) => l.resolvedUrl));
  const internal = links.filter((l) => l.isInternal).length;
  const external = links.filter((l) => l.isExternal).length;
  const emptyAnchors = links.filter((l) => l.hasEmptyAnchor);

  findings.push(
    total === 0
      ? f({
          id: "links/none",
          severity: "warning",
          title: "No links found on the page",
          whatWeChecked: "Whether the page contains any <a href> elements.",
          expected: "At least some internal links for navigation and link equity flow.",
          actual: "No links found.",
          evidence: noEvidence(),
          whyItMatters: "A page with zero links is isolated from the rest of the site and offers crawlers nowhere to go.",
          recommendation: "Add internal links to related pages.",
          weight: 3,
          penalty: 3,
          referenceUrl: null,
        })
      : f({
          id: "links/none",
          severity: "ok",
          title: "Links found",
          whatWeChecked: "Whether the page contains any <a href> elements.",
          expected: "At least some links present.",
          actual: `${total} link(s) found (${internal} internal, ${external} external, ${uniqueUrls.size} unique).`,
          evidence: noEvidence(),
          whyItMatters: "Links let crawlers discover other pages and distribute link equity.",
          recommendation: "No action needed.",
          weight: 3,
          penalty: 0,
          referenceUrl: null,
        })
  );

  if (total > 0) {
    findings.push(
      emptyAnchors.length > 0
        ? f({
            id: "links/empty-anchor",
            severity: "warning",
            title: "Links with empty anchor text",
            whatWeChecked: "Whether any link has no visible anchor text and contains no image.",
            expected: "Every link has descriptive anchor text or a child image.",
            actual: `${emptyAnchors.length} of ${total} link(s) have empty anchor text, e.g. href="${emptyAnchors[0]!.url}".`,
            evidence: { snippet: emptyAnchors[0]!.url, selectorOrPath: "a", matchedValue: null, position: null },
            whyItMatters: "Links with no text give users and search engines no information about the destination.",
            recommendation: "Add descriptive anchor text to every link, or an alt-texted image for icon links.",
            weight: 2,
            penalty: Math.min(4, Math.ceil(emptyAnchors.length / 3)),
            referenceUrl: null,
          })
        : f({
            id: "links/empty-anchor",
            severity: "ok",
            title: "No links with empty anchor text",
            whatWeChecked: "Whether any link has no visible anchor text and contains no image.",
            expected: "Every link has descriptive anchor text or a child image.",
            actual: "All links have anchor text or an image child.",
            evidence: noEvidence(),
            whyItMatters: "Descriptive anchors help both users and search engines understand link destinations.",
            recommendation: "No action needed.",
            weight: 2,
            penalty: 0,
            referenceUrl: null,
          })
    );
  }

  return { links, findings };
}
