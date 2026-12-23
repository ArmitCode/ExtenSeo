// tests/golden/golden.test.ts
// Regression anchors for the audit engine. Two fixtures, constructed so the
// expected outcome can be verified by hand (not just "whatever the engine
// currently outputs"):
//
// - golden-good.html: every single check's "ok" branch is hit by
//   construction, so the total penalty MUST be exactly 0 -> score 100.
//   Any future change that introduces a spurious penalty on a clean page
//   fails this test immediately.
//
// - golden-bad.html: a deliberately small, enumerable set of problems whose
//   penalties are summed in the comment below from the values in
//   lib/audit/checks/*.ts, so the expected score (30) is an auditable
//   calculation, not a guess baked in by running the engine once and
//   copying its output.
//
//   overview: title-missing(10) + description-missing(6) + canonical-missing(6)
//             + robots-noindex(15) + html-lang-missing(2) + viewport-missing(4)
//             + word-count-low(3)                                   = 46
//   headings: h1-missing(8)                                          =  8
//   images:   missing-alt(min(10,1)=1) + missing-dimensions(min(4,1)=1) =  2
//   links:    links/none(3)                                          =  3
//   density:  0 (40 unique single-occurrence tokens, well under 3%)   =  0
//   schema:   0 (no JSON-LD, no hreflang -> only the zero-penalty "info"
//              jsonld-none finding)                                  =  0
//   social:   og-title(3) + og-description(2) + og-image(3)
//             + share-preview-fallback(3)                            = 11
//   TOTAL = 46 + 8 + 2 + 3 + 0 + 0 + 11 = 70  ->  score = 100 - 70 = 30

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import { runAudit } from "../../lib/audit/index";

let server: http.Server;
let baseUrl: string;
let currentFixture: string;

function loadFixture(name: string): string {
  return fs.readFileSync(new URL(`./${name}`, import.meta.url), "utf-8");
}

beforeAll(async () => {
  server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(currentFixture);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(() => {
  server.close();
});

describe("golden snapshot: golden-good.html", () => {
  it("scores exactly 100 with zero penalty rows", async () => {
    currentFixture = loadFixture("golden-good.html");
    const result = await runAudit({ url: `${baseUrl}/`, userAgent: "ScopeSEO-Golden/1.0", renderMode: "static" });

    expect(result.status).toBe("success");
    expect(result.scoreBreakdown!.rows).toHaveLength(0);
    expect(result.scoreBreakdown!.totalPenalty).toBe(0);
    expect(result.score).toBe(100);

    const criticalOrWarning = result.findings.filter((f) => f.severity === "critical" || f.severity === "warning");
    expect(criticalOrWarning).toHaveLength(0);
  });
});

describe("golden snapshot: golden-bad.html", () => {
  it("scores exactly 30, matching the hand-computed penalty total", async () => {
    currentFixture = loadFixture("golden-bad.html");
    const result = await runAudit({ url: `${baseUrl}/`, userAgent: "ScopeSEO-Golden/1.0", renderMode: "static" });

    expect(result.status).toBe("success");
    expect(result.scoreBreakdown!.totalPenalty).toBe(70);
    expect(result.score).toBe(30);

    const penaltyById = Object.fromEntries(result.scoreBreakdown!.rows.map((r) => [r.findingId, r.penalty]));
    expect(penaltyById["overview/title-missing"]).toBe(10);
    expect(penaltyById["overview/description-missing"]).toBe(6);
    expect(penaltyById["overview/canonical-missing"]).toBe(6);
    expect(penaltyById["overview/robots-noindex"]).toBe(15);
    expect(penaltyById["overview/html-lang-missing"]).toBe(2);
    expect(penaltyById["overview/viewport-missing"]).toBe(4);
    expect(penaltyById["overview/word-count-low"]).toBe(3);
    expect(penaltyById["headings/h1-missing"]).toBe(8);
    expect(penaltyById["images/missing-alt"]).toBe(1);
    expect(penaltyById["images/missing-dimensions"]).toBe(1);
    expect(penaltyById["links/none"]).toBe(3);
    expect(penaltyById["social/og-title"]).toBe(3);
    expect(penaltyById["social/og-description"]).toBe(2);
    expect(penaltyById["social/og-image"]).toBe(3);
    expect(penaltyById["social/share-preview-fallback"]).toBe(3);

    // Exactly these 15 rows — catches both missing AND unexpected extra penalties.
    expect(Object.keys(penaltyById).sort()).toEqual(
      [
        "overview/title-missing",
        "overview/description-missing",
        "overview/canonical-missing",
        "overview/robots-noindex",
        "overview/html-lang-missing",
        "overview/viewport-missing",
        "overview/word-count-low",
        "headings/h1-missing",
        "images/missing-alt",
        "images/missing-dimensions",
        "links/none",
        "social/og-title",
        "social/og-description",
        "social/og-image",
        "social/share-preview-fallback",
      ].sort()
    );
  });
});
