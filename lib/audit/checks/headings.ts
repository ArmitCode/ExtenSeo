// lib/audit/checks/headings.ts
// Headings module: ordered H1-H6 tree, skipped levels, empty headings,
// multiple H1s, headings over 70 characters.

import type { CheerioAPI } from "cheerio";
import type { Finding, HeadingNode } from "../types";
import { normalizeWhitespace } from "../htmlUtils";

const MAX_HEADING_LENGTH = 70;

export interface HeadingsOutput {
  headings: HeadingNode[];
  findings: Finding[];
}

function f(partial: Omit<Finding, "module">): Finding {
  return { module: "headings", ...partial };
}

function noEvidence(): Finding["evidence"] {
  return { snippet: null, selectorOrPath: null, matchedValue: null, position: null };
}

export function runHeadings($: CheerioAPI): HeadingsOutput {
  const findings: Finding[] = [];
  const headingEls = $("h1, h2, h3, h4, h5, h6").toArray();

  const headings: HeadingNode[] = headingEls.map((el, index) => {
    const tagName = ($(el).prop("tagName") as string | undefined) ?? "H1";
    const level = Number(tagName.toLowerCase().replace("h", "")) as 1 | 2 | 3 | 4 | 5 | 6;
    const text = normalizeWhitespace($(el).text());
    return { level, text, index, isEmpty: text.length === 0, charCount: text.length };
  });

  // ---- Exactly one H1 ----
  const h1s = headings.filter((h) => h.level === 1);
  if (h1s.length === 0) {
    findings.push(
      f({
        id: "headings/h1-missing",
        severity: "critical",
        title: "Missing H1",
        whatWeChecked: "Whether the page has exactly one H1 heading.",
        expected: "Exactly one H1.",
        actual: "No H1 found.",
        evidence: noEvidence(),
        whyItMatters: "The H1 is the primary heading signal for both users and search engines about the page's topic.",
        recommendation: "Add a single, descriptive H1 that summarizes the page's main topic.",
        weight: 8,
        penalty: 8,
        referenceUrl: null,
      })
    );
  } else if (h1s.length > 1) {
    findings.push(
      f({
        id: "headings/h1-multiple",
        severity: "warning",
        title: "Multiple H1 headings",
        whatWeChecked: "Whether the page has exactly one H1 heading.",
        expected: "Exactly one H1.",
        actual: `${h1s.length} H1 elements found.`,
        evidence: { snippet: h1s.map((h) => h.text).join(" | "), selectorOrPath: "h1", matchedValue: String(h1s.length), position: null },
        whyItMatters: "Multiple H1s dilute the page's topical signal and can confuse which heading is the true page title.",
        recommendation: "Keep a single H1 and demote the others to H2 or lower as appropriate.",
        weight: 4,
        penalty: 4,
        referenceUrl: null,
      })
    );
  } else {
    findings.push(
      f({
        id: "headings/h1-multiple",
        severity: "ok",
        title: "Exactly one H1 found",
        whatWeChecked: "Whether the page has exactly one H1 heading.",
        expected: "Exactly one H1.",
        actual: "1 H1 element found.",
        evidence: { snippet: h1s[0]!.text, selectorOrPath: "h1", matchedValue: h1s[0]!.text, position: 0 },
        whyItMatters: "A single H1 gives a clear topical signal.",
        recommendation: "No action needed.",
        weight: 4,
        penalty: 0,
        referenceUrl: null,
      })
    );
  }

  // ---- Empty headings ----
  const emptyHeadings = headings.filter((h) => h.isEmpty);
  if (emptyHeadings.length > 0) {
    findings.push(
      f({
        id: "headings/empty",
        severity: "warning",
        title: "Empty heading elements",
        whatWeChecked: "Whether any heading element (H1-H6) has no text content.",
        expected: "Every heading contains text.",
        actual: `${emptyHeadings.length} empty heading(s), e.g. at position ${emptyHeadings[0]!.index}.`,
        evidence: { snippet: null, selectorOrPath: `h${emptyHeadings[0]!.level}`, matchedValue: null, position: emptyHeadings[0]!.index },
        whyItMatters:
          "Empty headings provide no information to users or search engines and often indicate markup used purely for styling.",
        recommendation: "Remove empty heading tags or fill them with meaningful text.",
        weight: 2,
        penalty: Math.min(6, emptyHeadings.length * 2),
        referenceUrl: null,
      })
    );
  } else {
    findings.push(
      f({
        id: "headings/empty",
        severity: "ok",
        title: "No empty headings",
        whatWeChecked: "Whether any heading element (H1-H6) has no text content.",
        expected: "Every heading contains text.",
        actual: "All headings contain text.",
        evidence: noEvidence(),
        whyItMatters: "Non-empty headings carry a clear topical signal.",
        recommendation: "No action needed.",
        weight: 2,
        penalty: 0,
        referenceUrl: null,
      })
    );
  }

  // ---- Skipped levels ----
  const skips: { from: number; to: number; index: number }[] = [];
  let lastLevel = 0;
  for (const h of headings) {
    if (lastLevel > 0 && h.level > lastLevel + 1) {
      skips.push({ from: lastLevel, to: h.level, index: h.index });
    }
    lastLevel = h.level;
  }
  if (skips.length > 0) {
    findings.push(
      f({
        id: "headings/skipped-level",
        severity: "warning",
        title: "Skipped heading levels",
        whatWeChecked: "Whether the heading order skips levels (e.g. H2 straight to H4).",
        expected: "Heading levels increase by at most one step at a time.",
        actual: `${skips.length} skip(s), e.g. H${skips[0]!.from} followed by H${skips[0]!.to} at position ${skips[0]!.index}.`,
        evidence: {
          snippet: null,
          selectorOrPath: `h${skips[0]!.to}`,
          matchedValue: `H${skips[0]!.from}->H${skips[0]!.to}`,
          position: skips[0]!.index,
        },
        whyItMatters:
          "Skipped heading levels break the document outline, which hurts accessibility and makes the content structure harder for search engines to parse.",
        recommendation: "Restructure headings so each level increases by one step at a time.",
        weight: 2,
        penalty: Math.min(6, skips.length * 2),
        referenceUrl: null,
      })
    );
  } else if (headings.length > 0) {
    findings.push(
      f({
        id: "headings/skipped-level",
        severity: "ok",
        title: "No skipped heading levels",
        whatWeChecked: "Whether the heading order skips levels (e.g. H2 straight to H4).",
        expected: "Heading levels increase by at most one step at a time.",
        actual: "Heading order is sequential.",
        evidence: noEvidence(),
        whyItMatters: "A sequential outline is easier to parse for both users and crawlers.",
        recommendation: "No action needed.",
        weight: 2,
        penalty: 0,
        referenceUrl: null,
      })
    );
  }

  // ---- Over-length headings ----
  const longHeadings = headings.filter((h) => h.charCount > MAX_HEADING_LENGTH);
  if (longHeadings.length > 0) {
    findings.push(
      f({
        id: "headings/too-long",
        severity: "info",
        title: "Headings longer than 70 characters",
        whatWeChecked: `Whether any heading exceeds ${MAX_HEADING_LENGTH} characters.`,
        expected: `Headings at or under ${MAX_HEADING_LENGTH} characters.`,
        actual: `${longHeadings.length} heading(s) over the limit, e.g. "${longHeadings[0]!.text.slice(0, 80)}" (${
          longHeadings[0]!.charCount
        } chars).`,
        evidence: {
          snippet: longHeadings[0]!.text,
          selectorOrPath: `h${longHeadings[0]!.level}`,
          matchedValue: String(longHeadings[0]!.charCount),
          position: longHeadings[0]!.index,
        },
        whyItMatters: "Very long headings are harder to scan and may indicate the heading is doing the job of a paragraph.",
        recommendation: "Shorten long headings to a concise phrase; move supporting detail into body text.",
        weight: 1,
        penalty: 0,
        referenceUrl: null,
      })
    );
  }

  return { headings, findings };
}
