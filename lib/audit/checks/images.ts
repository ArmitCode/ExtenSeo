// lib/audit/checks/images.ts
// Images module: total, missing alt, empty alt, alt over 120 chars, missing
// width/height.

import type { CheerioAPI } from "cheerio";
import type { Finding, ImageRow } from "../types";

const ALT_MAX_LENGTH = 120;

export interface ImagesOutput {
  images: ImageRow[];
  findings: Finding[];
}

function f(partial: Omit<Finding, "module">): Finding {
  return { module: "images", ...partial };
}

function noEvidence(): Finding["evidence"] {
  return { snippet: null, selectorOrPath: null, matchedValue: null, position: null };
}

export function runImages($: CheerioAPI): ImagesOutput {
  const imgEls = $("img").toArray();
  const images: ImageRow[] = imgEls.map((el) => {
    const $el = $(el);
    const src = $el.attr("src") ?? $el.attr("data-src") ?? null;
    const altAttr = $el.attr("alt");
    const hasAlt = altAttr !== undefined;
    const alt = hasAlt ? altAttr! : null;
    const isAltEmpty = hasAlt && alt!.trim().length === 0;
    const isAltTooLong = hasAlt && alt!.length > ALT_MAX_LENGTH;
    const hasWidth = $el.attr("width") !== undefined;
    const hasHeight = $el.attr("height") !== undefined;
    return { src, alt, hasAlt, isAltEmpty, isAltTooLong, hasWidth, hasHeight };
  });

  const findings: Finding[] = [];
  const total = images.length;

  if (total === 0) {
    findings.push(
      f({
        id: "images/none",
        severity: "info",
        title: "No images found",
        whatWeChecked: "Whether the page contains <img> elements.",
        expected: "N/A",
        actual: "No images on the page.",
        evidence: noEvidence(),
        whyItMatters: "Images are optional, but when present their alt text contributes to accessibility and image search.",
        recommendation: "No action needed.",
        weight: 0,
        penalty: 0,
        referenceUrl: null,
      })
    );
    return { images, findings };
  }

  const missingAlt = images.filter((i) => !i.hasAlt);
  const emptyAlt = images.filter((i) => i.hasAlt && i.isAltEmpty);
  const tooLongAlt = images.filter((i) => i.isAltTooLong);
  const missingDims = images.filter((i) => !i.hasWidth || !i.hasHeight);

  findings.push(
    missingAlt.length > 0
      ? f({
          id: "images/missing-alt",
          severity: "critical",
          title: "Images missing an alt attribute",
          whatWeChecked: "Whether every <img> has an alt attribute at all.",
          expected: "Every image has an alt attribute.",
          actual: `${missingAlt.length} of ${total} image(s) have no alt attribute, e.g. src="${missingAlt[0]!.src ?? "(none)"}".`,
          evidence: { snippet: missingAlt[0]!.src, selectorOrPath: "img", matchedValue: missingAlt[0]!.src, position: null },
          whyItMatters:
            "Images without any alt attribute are invisible to screen readers and provide no signal to image search.",
          recommendation: 'Add a descriptive alt attribute to every meaningful image; use alt="" only for purely decorative images.',
          weight: 5,
          penalty: Math.min(10, missingAlt.length),
          referenceUrl: "https://developers.google.com/search/docs/appearance/google-images",
        })
      : f({
          id: "images/missing-alt",
          severity: "ok",
          title: "All images have an alt attribute",
          whatWeChecked: "Whether every <img> has an alt attribute at all.",
          expected: "Every image has an alt attribute.",
          actual: `All ${total} image(s) have an alt attribute.`,
          evidence: noEvidence(),
          whyItMatters: "Alt attributes support accessibility and image search.",
          recommendation: "No action needed.",
          weight: 5,
          penalty: 0,
          referenceUrl: null,
        })
  );

  if (emptyAlt.length > 0) {
    findings.push(
      f({
        id: "images/empty-alt",
        severity: "info",
        title: "Images with empty alt text",
        whatWeChecked: "Whether an alt attribute is present but blank.",
        expected: "Empty alt is used only for decorative images.",
        actual: `${emptyAlt.length} of ${total} image(s) have alt="".`,
        evidence: { snippet: emptyAlt[0]!.src, selectorOrPath: "img", matchedValue: "", position: null },
        whyItMatters:
          "Empty alt is valid for decorative images, but if these are meaningful content images, they are losing an accessibility and SEO signal.",
        recommendation: "Verify each image with empty alt is purely decorative; otherwise add descriptive text.",
        weight: 1,
        penalty: 0,
        referenceUrl: null,
      })
    );
  }

  if (tooLongAlt.length > 0) {
    findings.push(
      f({
        id: "images/alt-too-long",
        severity: "warning",
        title: "Alt text longer than 120 characters",
        whatWeChecked: `Whether any alt attribute exceeds ${ALT_MAX_LENGTH} characters.`,
        expected: `Alt text at or under ${ALT_MAX_LENGTH} characters.`,
        actual: `${tooLongAlt.length} image(s) exceed the limit, e.g. ${tooLongAlt[0]!.alt!.length} characters.`,
        evidence: { snippet: tooLongAlt[0]!.alt, selectorOrPath: "img", matchedValue: tooLongAlt[0]!.alt, position: null },
        whyItMatters: "Overly long alt text is often a sign of keyword stuffing and is truncated by assistive technology.",
        recommendation: "Shorten alt text to a concise, accurate description of the image.",
        weight: 2,
        penalty: Math.min(4, tooLongAlt.length),
        referenceUrl: null,
      })
    );
  }

  findings.push(
    missingDims.length > 0
      ? f({
          id: "images/missing-dimensions",
          severity: "warning",
          title: "Images missing width/height attributes",
          whatWeChecked: "Whether every <img> declares both width and height attributes.",
          expected: "Every image declares width and height.",
          actual: `${missingDims.length} of ${total} image(s) are missing width and/or height.`,
          evidence: { snippet: missingDims[0]!.src, selectorOrPath: "img", matchedValue: null, position: null },
          whyItMatters:
            "Missing dimensions prevent the browser from reserving space for the image, causing layout shift (a Core Web Vitals factor) as it loads.",
          recommendation: "Add explicit width and height attributes to every <img> so the browser can reserve layout space.",
          weight: 2,
          penalty: Math.min(4, Math.ceil(missingDims.length / 2)),
          referenceUrl: "https://web.dev/articles/optimize-cls",
        })
      : f({
          id: "images/missing-dimensions",
          severity: "ok",
          title: "All images declare width and height",
          whatWeChecked: "Whether every <img> declares both width and height attributes.",
          expected: "Every image declares width and height.",
          actual: `All ${total} image(s) declare width and height.`,
          evidence: noEvidence(),
          whyItMatters: "Declared dimensions prevent layout shift as images load.",
          recommendation: "No action needed.",
          weight: 2,
          penalty: 0,
          referenceUrl: null,
        })
  );

  return { images, findings };
}
