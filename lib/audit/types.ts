// lib/audit/types.ts
// Zero framework imports. Shared types for the ScopeSEO audit engine.
// All checks and the orchestrator depend only on these shapes.

export type Severity = "critical" | "warning" | "ok" | "info";

export interface Evidence {
  snippet: string | null;
  selectorOrPath: string | null;
  matchedValue: string | null;
  position: number | null;
}

export type ModuleName =
  | "overview"
  | "headings"
  | "links"
  | "images"
  | "schema"
  | "social"
  | "density"
  | "technologies"
  | "user-agent"
  | "history";

export interface Finding {
  id: string;
  module: ModuleName;
  severity: Severity;
  title: string;
  whatWeChecked: string;
  expected: string;
  actual: string;
  evidence: Evidence;
  whyItMatters: string;
  recommendation: string;
  weight: number;
  penalty: number;
  referenceUrl: string | null;
}

export type RenderMode = "static";

export interface AuditInput {
  url: string;
  userAgent: string;
  renderMode: RenderMode;
}

export interface RedirectHop {
  url: string;
  status: number;
}

export interface FetchResult {
  requestedUrl: string;
  finalUrl: string;
  httpStatus: number;
  redirectChain: RedirectHop[];
  responseTimeMs: number;
  htmlBytes: number;
  htmlHash: string;
  contentType: string | null;
  headers: Record<string, string>;
  html: string;
  truncated: boolean;
}

export type AuditStatus = "success" | "failed";

export type AuditErrorCode =
  | "dns_failure"
  | "timeout"
  | "http_error"
  | "non_html_content"
  | "body_too_large"
  | "too_many_redirects"
  | "network_error"
  | "invalid_url";

export interface AuditError {
  code: AuditErrorCode;
  message: string;
}

export interface HeadingNode {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  index: number;
  isEmpty: boolean;
  charCount: number;
}

export interface LinkRow {
  url: string;
  resolvedUrl: string;
  anchorText: string;
  isInternal: boolean;
  isExternal: boolean;
  rel: string[];
  isNofollow: boolean;
  isSponsored: boolean;
  isUgc: boolean;
  hasEmptyAnchor: boolean;
}

export interface ImageRow {
  src: string | null;
  alt: string | null;
  hasAlt: boolean;
  isAltEmpty: boolean;
  isAltTooLong: boolean;
  hasWidth: boolean;
  hasHeight: boolean;
}

export interface NGramRow {
  ngram: string;
  n: number;
  count: number;
  density: number;
}

export interface HeadingCounts {
  h1: number;
  h2: number;
  h3: number;
  h4: number;
  h5: number;
  h6: number;
}

export interface RawFacts {
  rawFactsVersion: string;
  requestedUrl: string;
  finalUrl: string;
  httpStatus: number;
  redirectChain: RedirectHop[];
  responseTimeMs: number;
  htmlBytes: number;
  htmlHash: string;
  userAgent: string;
  renderMode: RenderMode;
  title: string | null;
  metaDescription: string | null;
  canonical: string | null;
  robotsMeta: string | null;
  xRobotsTag: string | null;
  htmlLang: string | null;
  viewport: string | null;
  wordCount: number;
  headingCounts: HeadingCounts;
  headings: HeadingNode[];
  imageCount: number;
  images: ImageRow[];
  linkCount: number;
  links: LinkRow[];
  ngrams: NGramRow[];
  schema: SchemaFacts;
  social: SocialFacts;
}

// ---- Schema module ----

export interface JsonLdBlock {
  index: number;
  raw: string;
  valid: boolean;
  parseError: string | null;
  data: unknown | null;
  types: string[];
}

export interface MicrodataItem {
  itemType: string | null;
  properties: Record<string, string[]>;
}

export interface HreflangEntry {
  lang: string;
  href: string;
  resolvedHref: string;
  isValidLangCode: boolean;
}

export interface RequiredFieldsResult {
  typeName: string;
  nodeIndex: number;
  missingFields: string[];
}

export interface SchemaFacts {
  jsonLdBlocks: JsonLdBlock[];
  microdataItems: MicrodataItem[];
  hreflangEntries: HreflangEntry[];
  requiredFieldsResults: RequiredFieldsResult[];
}

// ---- Social module ----

export interface OpenGraphFacts {
  title: string | null;
  description: string | null;
  image: string | null;
  type: string | null;
  url: string | null;
  siteName: string | null;
}

export interface TwitterCardFacts {
  card: string | null;
  title: string | null;
  description: string | null;
  image: string | null;
  site: string | null;
}

export interface SharePreview {
  title: string | null;
  description: string | null;
  image: string | null;
  source: "og" | "twitter" | "fallback";
}

export interface SocialFacts {
  openGraph: OpenGraphFacts;
  twitterCard: TwitterCardFacts;
  sharePreview: SharePreview;
}

export interface ScoreBreakdownRow {
  findingId: string;
  module: ModuleName;
  title: string;
  weight: number;
  penalty: number;
  severity: Severity;
}

export interface ScoreBreakdown {
  startingScore: 100;
  rows: ScoreBreakdownRow[];
  totalPenalty: number;
  finalScore: number;
}

export interface AuditResult {
  status: AuditStatus;
  error: AuditError | null;
  score: number | null;
  scoreBreakdown: ScoreBreakdown | null;
  rawFacts: RawFacts | null;
  findings: Finding[];
}
