// lib/audit/checks/schema.ts
// Schema module: JSON-LD blocks (invalid JSON reported with the offending
// snippet), Microdata items, Hreflang (lang code validity + self-reference).
// Required-but-missing fields for Article, Product, Organization,
// BreadcrumbList, FAQPage and LocalBusiness.
//
// Pure: no network. The "reciprocal hreflang link" check (does the linked
// page link back?) requires fetching other URLs and lives separately in
// schemaReciprocal.ts as an opt-in network check, same pattern as
// linksBroken.ts.

import type { CheerioAPI } from "cheerio";
import type {
  Finding,
  HreflangEntry,
  JsonLdBlock,
  MicrodataItem,
  RequiredFieldsResult,
  SchemaFacts,
} from "../types";
import { truncateSnippet } from "../htmlUtils";

// Required-field sets are a practical minimum for each type, not the full
// schema.org spec: enough to catch an incomplete, low-value structured-data
// block without false-positiving on every legitimate variant.
const REQUIRED_FIELDS: Record<string, string[]> = {
  Article: ["headline", "image", "datePublished", "author"],
  NewsArticle: ["headline", "image", "datePublished", "author"],
  BlogPosting: ["headline", "image", "datePublished", "author"],
  Product: ["name", "image"],
  Organization: ["name", "url", "logo"],
  BreadcrumbList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  LocalBusiness: ["name", "address", "telephone"],
};

const LANG_CODE_RE = /^(x-default|[a-z]{2,3}(-[A-Za-z0-9]{2,8})?)$/i;

export interface SchemaOutput {
  facts: SchemaFacts;
  findings: Finding[];
}

function f(partial: Omit<Finding, "module">): Finding {
  return { module: "schema", ...partial };
}

function noEvidence(): Finding["evidence"] {
  return { snippet: null, selectorOrPath: null, matchedValue: null, position: null };
}

function typeNamesOf(node: unknown): string[] {
  if (!node || typeof node !== "object") return [];
  const t = (node as Record<string, unknown>)["@type"];
  if (!t) return [];
  const arr = Array.isArray(t) ? t : [t];
  return arr.map((x) => String(x).split(/[/#]/).pop() || String(x));
}

function collectAllTypes(data: unknown): string[] {
  const names = new Set<string>();
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    for (const t of typeNamesOf(node)) names.add(t);
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const graph = (node as Record<string, unknown>)["@graph"];
    if (Array.isArray(graph)) {
      for (const item of graph) visit(item);
    }
  };
  visit(data);
  return Array.from(names);
}

function collectCandidateNodes(data: unknown): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  const arr = Array.isArray(data) ? data : [data];
  for (const item of arr) {
    if (item && typeof item === "object") {
      nodes.push(item as Record<string, unknown>);
      const graph = (item as Record<string, unknown>)["@graph"];
      if (Array.isArray(graph)) {
        for (const g of graph) {
          if (g && typeof g === "object") nodes.push(g as Record<string, unknown>);
        }
      }
    }
  }
  return nodes;
}

function isPresent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function runJsonLd($: CheerioAPI): { blocks: JsonLdBlock[]; requiredFieldsResults: RequiredFieldsResult[] } {
  const scripts = $('script[type="application/ld+json"]').toArray();
  const blocks: JsonLdBlock[] = [];
  const requiredFieldsResults: RequiredFieldsResult[] = [];
  let nodeCounter = 0;

  scripts.forEach((el, index) => {
    const raw = $(el).contents().text();
    let data: unknown = null;
    let valid = true;
    let parseError: string | null = null;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      valid = false;
      parseError = err instanceof Error ? err.message : "Invalid JSON.";
    }

    const types = valid ? collectAllTypes(data) : [];
    blocks.push({ index, raw, valid, parseError, data, types });

    if (valid) {
      for (const node of collectCandidateNodes(data)) {
        for (const typeName of typeNamesOf(node)) {
          const required = REQUIRED_FIELDS[typeName];
          if (!required) continue;
          const missingFields = required.filter((field) => !isPresent(node[field]));
          if (missingFields.length > 0) {
            requiredFieldsResults.push({ typeName, nodeIndex: nodeCounter, missingFields });
          }
          nodeCounter += 1;
        }
      }
    }
  });

  return { blocks, requiredFieldsResults };
}

function runMicrodata($: CheerioAPI): MicrodataItem[] {
  const items: MicrodataItem[] = [];
  const scopeEls = $("[itemscope]").toArray();

  for (const el of scopeEls) {
    const $el = $(el);
    const itemType = $el.attr("itemtype") ?? null;
    const properties: Record<string, string[]> = {};

    $el.find("[itemprop]").each((_, propEl) => {
      const $propEl = $(propEl);
      const owningScope = $propEl.closest("[itemscope]").get(0);
      if (owningScope !== el) return; // belongs to a nested itemscope, skip here

      const name = $propEl.attr("itemprop")!;
      let value: string;
      if ($propEl.attr("content") !== undefined) {
        value = $propEl.attr("content")!;
      } else if ($propEl.is("img, audio, video, source, embed, iframe")) {
        value = $propEl.attr("src") ?? "";
      } else if ($propEl.is("a, link")) {
        value = $propEl.attr("href") ?? "";
      } else if ($propEl.is("time")) {
        value = $propEl.attr("datetime") ?? $propEl.text().trim();
      } else if ($propEl.is("meta")) {
        value = $propEl.attr("content") ?? "";
      } else {
        value = $propEl.text().trim();
      }
      (properties[name] ??= []).push(value);
    });

    items.push({ itemType, properties });
  }

  return items;
}

function runHreflang($: CheerioAPI, finalUrl: string): HreflangEntry[] {
  const els = $('link[rel="alternate"][hreflang]').toArray();
  return els.map((el) => {
    const $el = $(el);
    const lang = ($el.attr("hreflang") ?? "").trim();
    const href = $el.attr("href") ?? "";
    let resolvedHref = href;
    try {
      resolvedHref = new URL(href, finalUrl).toString();
    } catch {
      /* leave as-is if unresolvable */
    }
    return { lang, href, resolvedHref, isValidLangCode: LANG_CODE_RE.test(lang) };
  });
}

function normalizeUrlForCompare(u: string): string {
  try {
    const parsed = new URL(u);
    parsed.hash = "";
    return parsed.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return u.toLowerCase();
  }
}

export function runSchema($: CheerioAPI, finalUrl: string): SchemaOutput {
  const findings: Finding[] = [];

  const { blocks, requiredFieldsResults } = runJsonLd($);
  const microdataItems = runMicrodata($);
  const hreflangEntries = runHreflang($, finalUrl);

  // ---- JSON-LD presence / validity ----
  if (blocks.length === 0) {
    findings.push(
      f({
        id: "schema/jsonld-none",
        severity: "info",
        title: "No JSON-LD structured data found",
        whatWeChecked: 'Whether the page contains any <script type="application/ld+json"> block.',
        expected: "N/A — structured data is optional but recommended for rich results.",
        actual: "No JSON-LD blocks found.",
        evidence: noEvidence(),
        whyItMatters: "Structured data enables eligibility for rich results (review stars, FAQ accordions, breadcrumbs, etc.) in search.",
        recommendation: "Consider adding JSON-LD structured data relevant to this page's content type.",
        weight: 0,
        penalty: 0,
        referenceUrl: "https://developers.google.com/search/docs/appearance/structured-data/intro-structured-data",
      })
    );
  } else {
    const invalid = blocks.filter((b) => !b.valid);
    findings.push(
      invalid.length > 0
        ? f({
            id: "schema/jsonld-parse-error",
            severity: "critical",
            title: "Invalid JSON-LD",
            whatWeChecked: "Whether every JSON-LD block parses as valid JSON.",
            expected: "Every JSON-LD block is valid JSON.",
            actual: `${invalid.length} of ${blocks.length} block(s) failed to parse. First error: ${invalid[0]!.parseError}`,
            evidence: {
              snippet: truncateSnippet(invalid[0]!.raw, 200),
              selectorOrPath: `script[type="application/ld+json"]:nth-of-type(${invalid[0]!.index + 1})`,
              matchedValue: invalid[0]!.parseError,
              position: invalid[0]!.index,
            },
            whyItMatters: "Invalid JSON-LD is silently ignored by search engines, so the page gets none of the intended rich-result eligibility.",
            recommendation: "Fix the JSON syntax error (often a trailing comma or an unescaped quote) and re-validate.",
            weight: 6,
            penalty: Math.min(10, invalid.length * 5),
            referenceUrl: "https://search.google.com/test/rich-results",
          })
        : f({
            id: "schema/jsonld-parse-error",
            severity: "ok",
            title: "All JSON-LD blocks are valid JSON",
            whatWeChecked: "Whether every JSON-LD block parses as valid JSON.",
            expected: "Every JSON-LD block is valid JSON.",
            actual: `All ${blocks.length} block(s) parsed successfully.`,
            evidence: noEvidence(),
            whyItMatters: "Valid JSON-LD is a prerequisite for any rich-result eligibility.",
            recommendation: "No action needed.",
            weight: 6,
            penalty: 0,
            referenceUrl: null,
          })
    );
  }

  // ---- Required fields per recognized type ----
  if (requiredFieldsResults.length > 0) {
    for (const r of requiredFieldsResults) {
      findings.push(
        f({
          id: `schema/required-missing-${r.typeName}-${r.nodeIndex}`,
          severity: "warning",
          title: `${r.typeName} is missing required fields`,
          whatWeChecked: `Whether a ${r.typeName} JSON-LD node declares the fields search engines expect: ${REQUIRED_FIELDS[r.typeName]!.join(", ")}.`,
          expected: `All of: ${REQUIRED_FIELDS[r.typeName]!.join(", ")}.`,
          actual: `Missing: ${r.missingFields.join(", ")}.`,
          evidence: { snippet: null, selectorOrPath: `${r.typeName} node #${r.nodeIndex}`, matchedValue: r.missingFields.join(","), position: r.nodeIndex },
          whyItMatters: `Google documents these fields as required or recommended for ${r.typeName} rich results; without them the block may be ignored for that feature.`,
          recommendation: `Add ${r.missingFields.join(", ")} to the ${r.typeName} structured data block.`,
          weight: 2,
          penalty: Math.min(4, r.missingFields.length),
          referenceUrl: "https://developers.google.com/search/docs/appearance/structured-data/search-gallery",
        })
      );
    }
  }

  // ---- Hreflang ----
  if (hreflangEntries.length > 0) {
    const invalidLang = hreflangEntries.filter((h) => !h.isValidLangCode);
    if (invalidLang.length > 0) {
      findings.push(
        f({
          id: "schema/hreflang-invalid-lang",
          severity: "warning",
          title: "Invalid hreflang language code",
          whatWeChecked: "Whether every hreflang value is a valid ISO language(-region) code or x-default.",
          expected: 'A valid code, e.g. "en", "en-US", or "x-default".',
          actual: `${invalidLang.length} invalid value(s), e.g. "${invalidLang[0]!.lang}".`,
          evidence: { snippet: invalidLang[0]!.lang, selectorOrPath: 'link[rel="alternate"][hreflang]', matchedValue: invalidLang[0]!.lang, position: null },
          whyItMatters: "An invalid hreflang value is ignored by search engines, silently breaking international targeting for that entry.",
          recommendation: "Use valid ISO 639-1 language codes, optionally with an ISO 3166-1 region, or x-default.",
          weight: 2,
          penalty: Math.min(4, invalidLang.length * 2),
          referenceUrl: null,
        })
      );
    }

    const normalizedFinal = normalizeUrlForCompare(finalUrl);
    const hasSelfReference = hreflangEntries.some((h) => normalizeUrlForCompare(h.resolvedHref) === normalizedFinal);
    findings.push(
      hasSelfReference
        ? f({
            id: "schema/hreflang-self-reference",
            severity: "ok",
            title: "Hreflang set includes a self-reference",
            whatWeChecked: "Whether the hreflang set includes an entry pointing back at this exact page.",
            expected: "This page's own URL appears among its hreflang alternates.",
            actual: "Found a self-referencing hreflang entry.",
            evidence: noEvidence(),
            whyItMatters: "Google requires each page in a hreflang set to reference itself; omitting it can cause the whole cluster to be ignored.",
            recommendation: "No action needed.",
            weight: 2,
            penalty: 0,
            referenceUrl: "https://developers.google.com/search/docs/specialty/international/localized-versions",
          })
        : f({
            id: "schema/hreflang-self-reference",
            severity: "warning",
            title: "Hreflang set is missing a self-reference",
            whatWeChecked: "Whether the hreflang set includes an entry pointing back at this exact page.",
            expected: "This page's own URL appears among its hreflang alternates.",
            actual: "No hreflang entry points back at this page's own final URL.",
            evidence: noEvidence(),
            whyItMatters: "Google requires each page in a hreflang set to reference itself; omitting it can cause the whole cluster to be ignored.",
            recommendation: "Add a hreflang <link> entry for this page's own language pointing at its own URL.",
            weight: 2,
            penalty: 2,
            referenceUrl: "https://developers.google.com/search/docs/specialty/international/localized-versions",
          })
    );
  }

  return {
    facts: { jsonLdBlocks: blocks, microdataItems, hreflangEntries, requiredFieldsResults },
    findings,
  };
}
