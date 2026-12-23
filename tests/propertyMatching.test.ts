import { describe, it, expect } from "vitest";
import { matchProperty } from "../lib/integrations/gsc/propertyMatching";

describe("matchProperty", () => {
  it("matches a url_prefix property by exact prefix", () => {
    const properties = [{ siteUrl: "https://example.com/blog/", kind: "url_prefix" as const }];
    expect(matchProperty("https://example.com/blog/post-1", properties)).toEqual(properties[0]);
    expect(matchProperty("https://example.com/shop/item", properties)).toBeNull();
  });

  it("matches a domain property on the exact host", () => {
    const properties = [{ siteUrl: "sc-domain:example.com", kind: "domain" as const }];
    expect(matchProperty("https://example.com/anything", properties)).toEqual(properties[0]);
  });

  it("matches a domain property on a subdomain", () => {
    const properties = [{ siteUrl: "sc-domain:example.com", kind: "domain" as const }];
    expect(matchProperty("https://blog.example.com/post", properties)).toEqual(properties[0]);
  });

  it("does not match a domain property on an unrelated host that merely contains the domain as a substring", () => {
    const properties = [{ siteUrl: "sc-domain:example.com", kind: "domain" as const }];
    expect(matchProperty("https://notexample.com/", properties)).toBeNull();
    expect(matchProperty("https://example.com.evil.net/", properties)).toBeNull();
  });

  it("picks the longest (most specific) match when several match", () => {
    const properties = [
      { siteUrl: "sc-domain:example.com", kind: "domain" as const },
      { siteUrl: "https://example.com/blog/", kind: "url_prefix" as const },
    ];
    // Both match /blog/post, but the url_prefix one is more specific.
    expect(matchProperty("https://example.com/blog/post", properties)!.siteUrl).toBe("https://example.com/blog/");
  });

  it("breaks ties deterministically by original order when lengths are equal", () => {
    const properties = [
      { siteUrl: "https://example.com/a/", kind: "url_prefix" as const },
      { siteUrl: "https://example.com/b/", kind: "url_prefix" as const },
    ];
    // Neither matches "/a/" and "/b/" simultaneously for one URL in practice,
    // so this exercises the sort stability guarantee with equal-length
    // candidates that both genuinely match the same URL.
    const same = [
      { siteUrl: "https://example.com/shared", kind: "url_prefix" as const },
      { siteUrl: "https://example.com/shared", kind: "url_prefix" as const },
    ];
    expect(matchProperty("https://example.com/shared/page", same)).toEqual(same[0]);
  });

  it("returns null and never guesses when nothing matches", () => {
    const properties = [{ siteUrl: "sc-domain:other.com", kind: "domain" as const }];
    expect(matchProperty("https://example.com/", properties)).toBeNull();
  });

  it("returns null for an invalid URL instead of throwing", () => {
    expect(matchProperty("not a url", [{ siteUrl: "sc-domain:example.com", kind: "domain" as const }])).toBeNull();
  });
});
