// lib/audit/checks/density.ts
// Density module: n-grams 1..6, total word count, optional stop-word filter,
// "main content only" toggle, top 50 n-grams, over-optimization flag (1-gram > 3%).

import type { CheerioAPI } from "cheerio";
import type { Finding, NGramRow } from "../types";
import { normalizeWhitespace } from "../htmlUtils";

const OVER_OPTIMIZATION_THRESHOLD = 3; // percent, 1-grams only
const TOP_N = 50;

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "else", "of", "to", "in", "on", "for",
  "with", "is", "are", "was", "were", "be", "been", "being", "this", "that", "these", "those",
  "it", "its", "as", "at", "by", "from", "into", "about", "than", "so", "such", "not", "no",
  "do", "does", "did", "have", "has", "had", "will", "would", "can", "could", "should", "may",
  "might", "we", "you", "your", "i", "he", "she", "they", "them", "his", "her", "their", "our",
  "us", "which", "what", "who", "whom", "there", "here", "up", "down", "out", "over", "under",
  "again", "further", "once", "also", "just",
]);

function tokenize(text: string): string[] {
  const normalized = normalizeWhitespace(text).toLowerCase();
  const matches = normalized.match(/[a-z0-9\u00C0-\u024F\u0600-\u06FF']+/g);
  return matches ?? [];
}

export interface DensityOptions {
  mainContentOnly: boolean;
  filterStopWords: boolean;
}

export interface DensityOutput {
  ngrams: NGramRow[];
  totalWordCount: number;
  findings: Finding[];
}

function f(partial: Omit<Finding, "module">): Finding {
  return { module: "density", ...partial };
}

export function runDensity($: CheerioAPI, options: DensityOptions): DensityOutput {
  const scope = $("body").clone();
  if (options.mainContentOnly) {
    scope.find("nav, header, footer, aside, script, style, noscript").remove();
  } else {
    scope.find("script, style, noscript").remove();
  }

  const allTokens = tokenize(scope.text());
  const totalWordCount = allTokens.length;
  const tokens = options.filterStopWords ? allTokens.filter((t) => !STOP_WORDS.has(t)) : allTokens;

  const counts = new Map<string, number>();
  for (let n = 1; n <= 6; n++) {
    for (let i = 0; i + n <= tokens.length; i++) {
      const gram = tokens.slice(i, i + n).join(" ");
      const key = `${n}:${gram}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  const rows: NGramRow[] = Array.from(counts.entries())
    .map(([key, count]) => {
      const sep = key.indexOf(":");
      const n = Number(key.slice(0, sep));
      const ngram = key.slice(sep + 1);
      const density = totalWordCount > 0 ? (count / totalWordCount) * 100 : 0;
      return { ngram, n, count, density };
    })
    .filter((r) => r.n === 1 || r.count > 1)
    .sort((a, b) => b.count - a.count || a.ngram.localeCompare(b.ngram))
    .slice(0, TOP_N);

  const findings: Finding[] = [];
  const overOptimized = rows.filter((r) => r.n === 1 && r.density > OVER_OPTIMIZATION_THRESHOLD);

  findings.push(
    overOptimized.length > 0
      ? f({
          id: "density/over-optimized",
          severity: "warning",
          title: "Possible keyword over-optimization",
          whatWeChecked: `Whether any single word exceeds ${OVER_OPTIMIZATION_THRESHOLD}% density of total words.`,
          expected: `No single word above ${OVER_OPTIMIZATION_THRESHOLD}% density.`,
          actual: `"${overOptimized[0]!.ngram}" appears at ${overOptimized[0]!.density.toFixed(2)}% density (${
            overOptimized[0]!.count
          } occurrences).`,
          evidence: { snippet: overOptimized[0]!.ngram, selectorOrPath: null, matchedValue: overOptimized[0]!.density.toFixed(2), position: null },
          whyItMatters:
            "Unnaturally high repetition of a single term can look like keyword stuffing and may trigger spam-related quality signals.",
          recommendation: "Vary word choice with synonyms and related terms rather than repeating one word excessively.",
          weight: 3,
          penalty: Math.min(6, overOptimized.length * 3),
          referenceUrl: null,
        })
      : f({
          id: "density/over-optimized",
          severity: "ok",
          title: "No keyword over-optimization detected",
          whatWeChecked: `Whether any single word exceeds ${OVER_OPTIMIZATION_THRESHOLD}% density of total words.`,
          expected: `No single word above ${OVER_OPTIMIZATION_THRESHOLD}% density.`,
          actual: `No single word exceeds ${OVER_OPTIMIZATION_THRESHOLD}% density.`,
          evidence: { snippet: null, selectorOrPath: null, matchedValue: null, position: null },
          whyItMatters: "Natural word distribution reads well and avoids spam signals.",
          recommendation: "No action needed.",
          weight: 3,
          penalty: 0,
          referenceUrl: null,
        })
  );

  return { ngrams: rows, totalWordCount, findings };
}
