// lib/audit/checks/social.ts
// Social module: Open Graph + Twitter Card extraction, per-field presence
// findings, and the computed share-preview (what a social platform would
// actually render), with OG -> Twitter -> page-meta fallback.

import type { CheerioAPI } from "cheerio";
import type { Finding, OpenGraphFacts, SharePreview, SocialFacts, TwitterCardFacts } from "../types";
import { normalizeWhitespace } from "../htmlUtils";

export interface SocialOutput {
  facts: SocialFacts;
  findings: Finding[];
}

function f(partial: Omit<Finding, "module">): Finding {
  return { module: "social", ...partial };
}

function noEvidence(): Finding["evidence"] {
  return { snippet: null, selectorOrPath: null, matchedValue: null, position: null };
}

function metaProp($: CheerioAPI, property: string): string | null {
  const v = $(`meta[property="${property}"]`).first().attr("content");
  return v ? normalizeWhitespace(v) : null;
}

function metaName($: CheerioAPI, name: string): string | null {
  const v = $(`meta[name="${name}"]`).first().attr("content");
  return v ? normalizeWhitespace(v) : null;
}

export function runSocial(
  $: CheerioAPI,
  pageTitle: string | null,
  pageDescription: string | null
): SocialOutput {
  const findings: Finding[] = [];

  const openGraph: OpenGraphFacts = {
    title: metaProp($, "og:title"),
    description: metaProp($, "og:description"),
    image: metaProp($, "og:image"),
    type: metaProp($, "og:type"),
    url: metaProp($, "og:url"),
    siteName: metaProp($, "og:site_name"),
  };

  const twitterCard: TwitterCardFacts = {
    card: metaName($, "twitter:card"),
    title: metaName($, "twitter:title"),
    description: metaName($, "twitter:description"),
    image: metaName($, "twitter:image"),
    site: metaName($, "twitter:site"),
  };

  // ---- Open Graph: the three fields that actually control how a share
  // card looks get a real (warning-weighted) finding; the rest are info. ----
  const ogCoreFields: { key: keyof OpenGraphFacts; label: string; weight: number }[] = [
    { key: "title", label: "og:title", weight: 3 },
    { key: "description", label: "og:description", weight: 2 },
    { key: "image", label: "og:image", weight: 3 },
  ];
  for (const { key, label, weight } of ogCoreFields) {
    const value = openGraph[key];
    findings.push(
      value
        ? f({
            id: `social/og-${key}`,
            severity: "ok",
            title: `${label} is present`,
            whatWeChecked: `Whether a <meta property="${label}"> tag with content is present.`,
            expected: `A non-empty ${label}.`,
            actual: `${label} = "${value.slice(0, 120)}"`,
            evidence: { snippet: value, selectorOrPath: `meta[property="${label}"]`, matchedValue: value, position: null },
            whyItMatters: "This field directly controls what social platforms render when the page is shared.",
            recommendation: "No action needed.",
            weight,
            penalty: 0,
            referenceUrl: null,
          })
        : f({
            id: `social/og-${key}`,
            severity: "warning",
            title: `Missing ${label}`,
            whatWeChecked: `Whether a <meta property="${label}"> tag with content is present.`,
            expected: `A non-empty ${label}.`,
            actual: `No ${label} tag found.`,
            evidence: noEvidence(),
            whyItMatters: `Without ${label}, platforms fall back to a generic or guessed value, which looks less intentional when the page is shared.`,
            recommendation: `Add <meta property="${label}" content="..."> with a value specific to this page.`,
            weight,
            penalty: weight,
            referenceUrl: "https://ogp.me/",
          })
    );
  }

  // Secondary OG fields: informational only, no score impact.
  const ogSecondaryFields: { key: keyof OpenGraphFacts; label: string }[] = [
    { key: "type", label: "og:type" },
    { key: "url", label: "og:url" },
    { key: "siteName", label: "og:site_name" },
  ];
  for (const { key, label } of ogSecondaryFields) {
    const value = openGraph[key];
    if (!value) {
      findings.push(
        f({
          id: `social/og-${key}`,
          severity: "info",
          title: `${label} not set`,
          whatWeChecked: `Whether a <meta property="${label}"> tag is present.`,
          expected: `A ${label} value (optional).`,
          actual: `No ${label} tag found.`,
          evidence: noEvidence(),
          whyItMatters: "This field is a minor completeness signal for the share preview, not required.",
          recommendation: `Consider adding <meta property="${label}" content="...">.`,
          weight: 0,
          penalty: 0,
          referenceUrl: null,
        })
      );
    }
  }

  // ---- Twitter Card ----
  if (!twitterCard.card) {
    findings.push(
      f({
        id: "social/twitter-card-missing",
        severity: "info",
        title: "No twitter:card tag",
        whatWeChecked: 'Whether a <meta name="twitter:card"> tag is present.',
        expected: 'A twitter:card value, e.g. "summary_large_image" (optional — X falls back to Open Graph tags).',
        actual: "No twitter:card tag found.",
        evidence: noEvidence(),
        whyItMatters: "Without an explicit Twitter Card, X falls back to Open Graph tags, which is usually fine but gives less control.",
        recommendation: 'Optionally add <meta name="twitter:card" content="summary_large_image"> for explicit control.',
        weight: 0,
        penalty: 0,
        referenceUrl: "https://developer.x.com/en/docs/x-for-websites/cards/overview/abouts-cards",
      })
    );
  } else {
    const missingCompanions = (["title", "description", "image"] as const).filter((k) => !twitterCard[k] && !openGraph[k]);
    findings.push(
      missingCompanions.length > 0
        ? f({
            id: "social/twitter-card-incomplete",
            severity: "warning",
            title: "twitter:card is set but missing companion fields",
            whatWeChecked: "Whether twitter:title/description/image (or their Open Graph equivalents) are present when twitter:card is declared.",
            expected: "twitter:title, twitter:description and twitter:image present, or covered by Open Graph fallback.",
            actual: `Missing (with no Open Graph fallback either): ${missingCompanions.join(", ")}.`,
            evidence: { snippet: null, selectorOrPath: 'meta[name="twitter:card"]', matchedValue: missingCompanions.join(","), position: null },
            whyItMatters: "A declared Twitter Card with missing fields can render an incomplete or broken-looking share card on X.",
            recommendation: `Add twitter:${missingCompanions.join(", twitter:")} (or the matching og: tags, which Twitter also reads).`,
            weight: 2,
            penalty: Math.min(4, missingCompanions.length * 2),
            referenceUrl: null,
          })
        : f({
            id: "social/twitter-card-incomplete",
            severity: "ok",
            title: "twitter:card companion fields are present",
            whatWeChecked: "Whether twitter:title/description/image (or their Open Graph equivalents) are present when twitter:card is declared.",
            expected: "twitter:title, twitter:description and twitter:image present, or covered by Open Graph fallback.",
            actual: "All companion fields are present, directly or via Open Graph fallback.",
            evidence: noEvidence(),
            whyItMatters: "A complete card renders reliably when shared on X.",
            recommendation: "No action needed.",
            weight: 2,
            penalty: 0,
            referenceUrl: null,
          })
    );
  }

  // ---- Computed share preview (what a platform would actually show) ----
  let sharePreview: SharePreview;
  if (openGraph.title || openGraph.description || openGraph.image) {
    sharePreview = {
      title: openGraph.title ?? twitterCard.title ?? pageTitle,
      description: openGraph.description ?? twitterCard.description ?? pageDescription,
      image: openGraph.image ?? twitterCard.image,
      source: "og",
    };
  } else if (twitterCard.title || twitterCard.description || twitterCard.image) {
    sharePreview = {
      title: twitterCard.title ?? pageTitle,
      description: twitterCard.description ?? pageDescription,
      image: twitterCard.image,
      source: "twitter",
    };
  } else {
    sharePreview = { title: pageTitle, description: pageDescription, image: null, source: "fallback" };
  }

  if (sharePreview.source === "fallback") {
    findings.push(
      f({
        id: "social/share-preview-fallback",
        severity: "warning",
        title: "Share preview falls back to page title/description only",
        whatWeChecked: "Whether any Open Graph or Twitter Card data exists to build an intentional share preview.",
        expected: "Open Graph or Twitter Card tags controlling the share preview.",
        actual: "No og: or twitter: tags found; platforms will guess a preview from page content, often without an image.",
        evidence: noEvidence(),
        whyItMatters: "An uncontrolled share preview often has no image and an inconsistent title/description, reducing click-through when shared on social platforms.",
        recommendation: "Add at minimum og:title, og:description and og:image to control how the page looks when shared.",
        weight: 3,
        penalty: 3,
        referenceUrl: null,
      })
    );
  }

  return {
    facts: { openGraph, twitterCard, sharePreview },
    findings,
  };
}
