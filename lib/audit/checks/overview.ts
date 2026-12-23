// lib/audit/checks/overview.ts
// Overview / SEO Score module: title, meta description, canonical, robots
// directives, html lang, viewport, word count, heading/image/link counts.

import type { CheerioAPI } from "cheerio";
import type { Finding, FetchResult, HeadingCounts, RawFacts } from "../types";
import { normalizeWhitespace, countWords, truncateSnippet } from "../htmlUtils";

const TITLE_MIN = 15;
const TITLE_MAX = 60;
const DESC_MIN = 50;
const DESC_MAX = 160;
const MIN_WORD_COUNT = 300;

export interface OverviewOutput {
  facts: Pick<
    RawFacts,
    | "title"
    | "metaDescription"
    | "canonical"
    | "robotsMeta"
    | "xRobotsTag"
    | "htmlLang"
    | "viewport"
    | "wordCount"
    | "headingCounts"
    | "imageCount"
    | "linkCount"
  >;
  findings: Finding[];
}

function f(partial: Omit<Finding, "module">): Finding {
  return { module: "overview", ...partial };
}

function noEvidence(snippet: string | null = null): Finding["evidence"] {
  return { snippet, selectorOrPath: null, matchedValue: null, position: null };
}

export function runOverview($: CheerioAPI, fetchResult: FetchResult, finalUrl: string): OverviewOutput {
  const findings: Finding[] = [];

  // ---- Title ----
  const titleRaw = $("title").first().text();
  const title = titleRaw ? normalizeWhitespace(titleRaw) : null;

  if (!title) {
    findings.push(
      f({
        id: "overview/title-missing",
        severity: "critical",
        title: "Missing <title>",
        whatWeChecked: "Whether the page declares a <title> element with text.",
        expected: "A non-empty <title> element.",
        actual: "No <title> element or it is empty.",
        evidence: noEvidence(),
        whyItMatters:
          "The title tag is the strongest on-page relevance signal and is usually shown as the clickable headline in search results.",
        recommendation: "Add a unique, descriptive <title> between 15 and 60 characters.",
        weight: 10,
        penalty: 10,
        referenceUrl: "https://developers.google.com/search/docs/appearance/title-link",
      })
    );
  } else {
    const len = title.length;
    const inRange = len >= TITLE_MIN && len <= TITLE_MAX;
    findings.push(
      f({
        id: "overview/title-length",
        severity: inRange ? "ok" : "warning",
        title: inRange ? "Title length is within range" : len < TITLE_MIN ? "Title is too short" : "Title is too long",
        whatWeChecked: `Whether the <title> length falls within ${TITLE_MIN}-${TITLE_MAX} characters.`,
        expected: `${TITLE_MIN}-${TITLE_MAX} characters.`,
        actual: `${len} characters: "${truncateSnippet(title, 80)}"`,
        evidence: { snippet: title, selectorOrPath: "title", matchedValue: title, position: null },
        whyItMatters: inRange
          ? "A well-sized title displays fully in search results."
          : "Titles that are too short waste an opportunity to include relevant terms; titles that are too long are truncated in search results.",
        recommendation: inRange
          ? "No action needed."
          : len < TITLE_MIN
          ? "Expand the title to describe the page's content and primary topic."
          : "Shorten the title so the core message survives truncation around 60 characters.",
        weight: 5,
        penalty: inRange ? 0 : 5,
        referenceUrl: null,
      })
    );
  }

  // ---- Meta description ----
  const descRaw = $('meta[name="description"]').first().attr("content") ?? null;
  const description = descRaw ? normalizeWhitespace(descRaw) : null;

  if (!description) {
    findings.push(
      f({
        id: "overview/description-missing",
        severity: "warning",
        title: "Missing meta description",
        whatWeChecked: 'Whether a <meta name="description"> tag with content exists.',
        expected: "A non-empty meta description.",
        actual: "No meta description found.",
        evidence: noEvidence(),
        whyItMatters:
          "Without a meta description, search engines generate a snippet automatically, which you cannot control.",
        recommendation: "Add a unique meta description between 50 and 160 characters.",
        weight: 6,
        penalty: 6,
        referenceUrl: "https://developers.google.com/search/docs/appearance/snippet",
      })
    );
  } else {
    const len = description.length;
    const inRange = len >= DESC_MIN && len <= DESC_MAX;
    findings.push(
      f({
        id: "overview/description-length",
        severity: inRange ? "ok" : "warning",
        title: inRange
          ? "Meta description length is within range"
          : len < DESC_MIN
          ? "Meta description is too short"
          : "Meta description is too long",
        whatWeChecked: `Whether the meta description length falls within ${DESC_MIN}-${DESC_MAX} characters.`,
        expected: `${DESC_MIN}-${DESC_MAX} characters.`,
        actual: `${len} characters.`,
        evidence: { snippet: description, selectorOrPath: 'meta[name="description"]', matchedValue: description, position: null },
        whyItMatters: inRange
          ? "A well-sized description is more likely to display in full in search results."
          : "Descriptions outside this range are either uninformative or get truncated in search results.",
        recommendation: inRange
          ? "No action needed."
          : "Rewrite the description to fall within the recommended range while summarizing the page.",
        weight: 3,
        penalty: inRange ? 0 : 3,
        referenceUrl: null,
      })
    );
  }

  // ---- Canonical ----
  const canonicalHref = $('link[rel="canonical"]').first().attr("href") ?? null;
  let canonicalResolved: string | null = null;
  if (canonicalHref) {
    try {
      canonicalResolved = new URL(canonicalHref, finalUrl).toString();
    } catch {
      canonicalResolved = canonicalHref;
    }
  }

  if (!canonicalHref) {
    findings.push(
      f({
        id: "overview/canonical-missing",
        severity: "warning",
        title: "Missing canonical tag",
        whatWeChecked: 'Whether a <link rel="canonical"> tag is present.',
        expected: "A self-referencing or intentional canonical URL.",
        actual: "No canonical tag found.",
        evidence: noEvidence(),
        whyItMatters:
          "Without a canonical tag, search engines must guess which URL variant to index, risking duplicate-content dilution.",
        recommendation: 'Add a <link rel="canonical"> pointing to the preferred URL for this content.',
        weight: 6,
        penalty: 6,
        referenceUrl: "https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls",
      })
    );
  } else {
    let normalizedFinal: string;
    let normalizedCanonical: string;
    try {
      const a = new URL(finalUrl);
      a.hash = "";
      normalizedFinal = a.toString().replace(/\/$/, "");
      const b = new URL(canonicalResolved ?? canonicalHref);
      b.hash = "";
      normalizedCanonical = b.toString().replace(/\/$/, "");
    } catch {
      normalizedFinal = finalUrl;
      normalizedCanonical = canonicalResolved ?? canonicalHref;
    }
    const selfReferencing = normalizedFinal.toLowerCase() === normalizedCanonical.toLowerCase();
    findings.push(
      f({
        id: "overview/canonical-not-self",
        severity: selfReferencing ? "ok" : "warning",
        title: selfReferencing ? "Canonical is self-referencing" : "Canonical does not point to this URL",
        whatWeChecked: "Whether the canonical tag references the page's own final URL.",
        expected: `A canonical of ${normalizedFinal}.`,
        actual: selfReferencing ? "Canonical matches the final URL." : `Canonical points to ${normalizedCanonical}.`,
        evidence: { snippet: canonicalHref, selectorOrPath: 'link[rel="canonical"]', matchedValue: canonicalHref, position: null },
        whyItMatters: selfReferencing
          ? "A self-referencing canonical confirms this exact URL is the one meant to be indexed."
          : "A non-self-referencing canonical tells search engines this page is a duplicate of another URL, which can remove it from the index under its own address.",
        recommendation: selfReferencing
          ? "No action needed."
          : "Confirm this is intentional; if not, point the canonical tag at this page's own URL.",
        weight: 4,
        penalty: selfReferencing ? 0 : 4,
        referenceUrl: null,
      })
    );
  }

  // ---- Robots meta + X-Robots-Tag ----
  const robotsMeta = $('meta[name="robots"]').first().attr("content")?.trim() || null;
  const xRobotsTag = fetchResult.headers["x-robots-tag"] ?? null;
  const robotsCombined = [robotsMeta, xRobotsTag].filter(Boolean).join(", ").toLowerCase();
  const isBlocked = /\bnoindex\b/.test(robotsCombined);

  findings.push(
    f({
      id: "overview/robots-noindex",
      severity: isBlocked ? "critical" : "ok",
      title: isBlocked ? "Page is blocked from indexing" : "Page is not blocked from indexing",
      whatWeChecked: 'Whether robots meta tag or X-Robots-Tag header contains "noindex".',
      expected: "No noindex directive, unless intentionally excluded.",
      actual: isBlocked
        ? `Found noindex in: ${robotsMeta ? "meta robots" : ""}${robotsMeta && xRobotsTag ? " and " : ""}${xRobotsTag ? "X-Robots-Tag header" : ""}.`
        : "No noindex directive found.",
      evidence: isBlocked
        ? {
            snippet: robotsMeta ?? xRobotsTag,
            selectorOrPath: robotsMeta ? 'meta[name="robots"]' : "X-Robots-Tag header",
            matchedValue: robotsCombined,
            position: null,
          }
        : noEvidence(),
      whyItMatters: isBlocked
        ? "A noindex directive prevents this page from ever appearing in search results, regardless of other optimizations."
        : "The page is eligible to be indexed.",
      recommendation: isBlocked ? "Remove the noindex directive if this page should be indexed." : "No action needed.",
      weight: 15,
      penalty: isBlocked ? 15 : 0,
      referenceUrl: "https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag",
    })
  );

  // ---- html lang ----
  const htmlLang = $("html").attr("lang")?.trim() || null;
  findings.push(
    f({
      id: "overview/html-lang-missing",
      severity: htmlLang ? "ok" : "warning",
      title: htmlLang ? "html lang attribute present" : "Missing html lang attribute",
      whatWeChecked: "Whether <html> declares a lang attribute.",
      expected: 'A lang attribute, e.g. lang="en".',
      actual: htmlLang ? `lang="${htmlLang}"` : "No lang attribute on <html>.",
      evidence: htmlLang ? { snippet: htmlLang, selectorOrPath: "html", matchedValue: htmlLang, position: null } : noEvidence(),
      whyItMatters: htmlLang
        ? "Declaring language helps accessibility tools and search engines."
        : "The lang attribute helps search engines and screen readers determine the page's language.",
      recommendation: htmlLang ? "No action needed." : 'Add a lang attribute to the <html> element, e.g. <html lang="en">.',
      weight: 2,
      penalty: htmlLang ? 0 : 2,
      referenceUrl: null,
    })
  );

  // ---- viewport ----
  const viewport = $('meta[name="viewport"]').first().attr("content")?.trim() || null;
  findings.push(
    f({
      id: "overview/viewport-missing",
      severity: viewport ? "ok" : "warning",
      title: viewport ? "Viewport meta tag present" : "Missing viewport meta tag",
      whatWeChecked: 'Whether a <meta name="viewport"> tag is present.',
      expected: "A viewport tag, e.g. width=device-width, initial-scale=1.",
      actual: viewport ?? "No viewport meta tag found.",
      evidence: viewport
        ? { snippet: viewport, selectorOrPath: 'meta[name="viewport"]', matchedValue: viewport, position: null }
        : noEvidence(),
      whyItMatters: viewport
        ? "The page declares how to scale on mobile devices."
        : "Without a viewport tag, mobile browsers render the page at desktop width and scale it down, hurting mobile usability, a ranking factor.",
      recommendation: viewport ? "No action needed." : 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
      weight: 4,
      penalty: viewport ? 0 : 4,
      referenceUrl: null,
    })
  );

  // ---- word count (on a copy so we don't mutate $ for later modules) ----
  const bodyClone = $("body").clone();
  bodyClone.find("script, style, noscript").remove();
  const wordCount = countWords(bodyClone.text());
  const thinContent = wordCount < MIN_WORD_COUNT;
  findings.push(
    f({
      id: "overview/word-count-low",
      severity: thinContent ? "warning" : "ok",
      title: thinContent ? "Thin content" : "Content length looks adequate",
      whatWeChecked: "The number of visible words in the page body.",
      expected: `At least ${MIN_WORD_COUNT} words for content pages (not a hard rule for all page types).`,
      actual: `${wordCount} words.`,
      evidence: noEvidence(),
      whyItMatters: thinContent
        ? "Very thin pages often struggle to rank because they provide little unique value compared to competitors."
        : "Sufficient content gives search engines more to evaluate for relevance.",
      recommendation: thinContent
        ? "Expand the content with substantive, unique information relevant to the page's topic, if this is a content page."
        : "No action needed.",
      weight: 3,
      penalty: thinContent ? 3 : 0,
      referenceUrl: null,
    })
  );

  const headingCounts: HeadingCounts = {
    h1: $("h1").length,
    h2: $("h2").length,
    h3: $("h3").length,
    h4: $("h4").length,
    h5: $("h5").length,
    h6: $("h6").length,
  };
  const imageCount = $("img").length;
  const linkCount = $("a[href]").length;

  return {
    facts: {
      title,
      metaDescription: description,
      canonical: canonicalResolved,
      robotsMeta,
      xRobotsTag,
      htmlLang,
      viewport,
      wordCount,
      headingCounts,
      imageCount,
      linkCount,
    },
    findings,
  };
}
