// lib/audit/index.ts
// Orchestrator. The only place that ties the impure fetcher to the pure
// checks. Same input -> same rawFacts, same score. No randomness, no AI.

import * as cheerio from "cheerio";
import { fetchForAudit, AuditFetchError } from "./fetcher";
import { runOverview } from "./checks/overview";
import { runHeadings } from "./checks/headings";
import { runImages } from "./checks/images";
import { runLinks } from "./checks/links";
import { runDensity } from "./checks/density";
import { runSchema } from "./checks/schema";
import { runSocial } from "./checks/social";
import { computeScore } from "./scoring";
import type { AuditInput, AuditResult, Finding, RawFacts } from "./types";

export const ENGINE_VERSION = "1.0.0";
const RAW_FACTS_VERSION = "1.0.0";

function sortFindings(findings: Finding[]): Finding[] {
  // Deterministic order regardless of module execution order, so reports
  // and tests can rely on a stable sequence for the same input.
  return [...findings].sort((a, b) => a.id.localeCompare(b.id));
}

export async function runAudit(input: AuditInput): Promise<AuditResult> {
  let fetchResult;
  try {
    fetchResult = await fetchForAudit(input.url, input.userAgent);
  } catch (err) {
    if (err instanceof AuditFetchError) {
      return {
        status: "failed",
        error: { code: err.code, message: err.message },
        score: null,
        scoreBreakdown: null,
        rawFacts: null,
        findings: [],
      };
    }
    return {
      status: "failed",
      error: { code: "network_error", message: err instanceof Error ? err.message : "Unknown error." },
      score: null,
      scoreBreakdown: null,
      rawFacts: null,
      findings: [],
    };
  }

  const $ = cheerio.load(fetchResult.html);

  const overview = runOverview($, fetchResult, fetchResult.finalUrl);
  const headings = runHeadings($);
  const images = runImages($);
  const links = runLinks($, fetchResult.finalUrl);
  const density = runDensity($, { mainContentOnly: false, filterStopWords: false });
  const schema = runSchema($, fetchResult.finalUrl);
  const social = runSocial($, overview.facts.title, overview.facts.metaDescription);

  const allFindings = sortFindings([
    ...overview.findings,
    ...headings.findings,
    ...images.findings,
    ...links.findings,
    ...density.findings,
    ...schema.findings,
    ...social.findings,
  ]);

  const rawFacts: RawFacts = {
    rawFactsVersion: RAW_FACTS_VERSION,
    requestedUrl: fetchResult.requestedUrl,
    finalUrl: fetchResult.finalUrl,
    httpStatus: fetchResult.httpStatus,
    redirectChain: fetchResult.redirectChain,
    responseTimeMs: fetchResult.responseTimeMs,
    htmlBytes: fetchResult.htmlBytes,
    htmlHash: fetchResult.htmlHash,
    userAgent: input.userAgent,
    renderMode: input.renderMode,
    title: overview.facts.title,
    metaDescription: overview.facts.metaDescription,
    canonical: overview.facts.canonical,
    robotsMeta: overview.facts.robotsMeta,
    xRobotsTag: overview.facts.xRobotsTag,
    htmlLang: overview.facts.htmlLang,
    viewport: overview.facts.viewport,
    wordCount: overview.facts.wordCount,
    headingCounts: overview.facts.headingCounts,
    headings: headings.headings,
    imageCount: overview.facts.imageCount,
    images: images.images,
    linkCount: overview.facts.linkCount,
    links: links.links,
    ngrams: density.ngrams,
    schema: schema.facts,
    social: social.facts,
  };

  const scoreBreakdown = computeScore(allFindings);

  return {
    status: "success",
    error: null,
    score: scoreBreakdown.finalScore,
    scoreBreakdown,
    rawFacts,
    findings: allFindings,
  };
}

export * from "./types";
