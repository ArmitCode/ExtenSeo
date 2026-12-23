// lib/db/schema.ts
// Drizzle schema. Phase 1 core (audits/reports/report_views/rate_limit_hits)
// is anonymous-cookie scoped via visitorId, per the original Phase 1 design.
// The gsc_* and seranking_* tables are scaffolded here so the app, the API
// routes and the report snapshot shape are all stable before the OAuth flow
// and the SE Ranking client are wired up in the next slice.
//
// NOTE: when owner auth (Phase 2 "single owner" auth) is added later, add a
// nullable owner_id column to every table below and backfill it, exactly as
// originally planned — visitorId stays untouched for backward compatibility
// with rows created before that migration, per the "never break Phase 1"
// rule.

import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  boolean,
  jsonb,
  timestamp,
  date,
  uniqueIndex,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// ---------------------------------------------------------------------------
// Phase 1 core
// ---------------------------------------------------------------------------

export const audits = pgTable(
  "audits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    visitorId: text("visitor_id").notNull(),
    requestedUrl: text("requested_url").notNull(),
    finalUrl: text("final_url"),
    userAgent: text("user_agent").notNull(),
    renderMode: text("render_mode").notNull().default("static"),
    status: text("status").notNull(), // "success" | "failed"
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    score: integer("score"),
    scoreBreakdown: jsonb("score_breakdown"),
    rawFacts: jsonb("raw_facts"),
    findings: jsonb("findings"),
    engineVersion: text("engine_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    visitorCreatedIdx: index("audits_visitor_created_idx").on(table.visitorId, table.createdAt),
    requestedUrlIdx: index("audits_requested_url_idx").on(table.requestedUrl),
  })
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    auditId: uuid("audit_id")
      .notNull()
      .references(() => audits.id, { onDelete: "restrict" }),
    visitorId: text("visitor_id").notNull(),
    shareToken: text("share_token").notNull(),
    // Immutable snapshot: the full AuditResult plus report-only metadata
    // (methodology notes, generatedAt, the engine version that produced it).
    // Viewing/exporting a report must only ever read from this column —
    // never re-run the engine or re-fetch any live data.
    snapshot: jsonb("snapshot").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    shareTokenIdx: uniqueIndex("reports_share_token_idx").on(table.shareToken),
    visitorCreatedIdx: index("reports_visitor_created_idx").on(table.visitorId, table.createdAt),
  })
);

export const reportViews = pgTable(
  "report_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    viaShareLink: boolean("via_share_link").notNull().default(false),
    viewerIpHash: text("viewer_ip_hash"), // hashed, never store raw IPs
    userAgent: text("user_agent"),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    reportIdx: index("report_views_report_idx").on(table.reportId),
  })
);

export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rateLimitKey: text("rate_limit_key").notNull(), // e.g. "audit:<visitorId>"
    bucket: text("bucket").notNull(), // e.g. "minute" | "hour"
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(1),
  },
  (table) => ({
    keyBucketWindowIdx: uniqueIndex("rate_limit_key_bucket_window_idx").on(
      table.rateLimitKey,
      table.bucket,
      table.windowStart
    ),
  })
);

export const auditsRelations = relations(audits, ({ many }) => ({
  reports: many(reports),
}));

export const reportsRelations = relations(reports, ({ one, many }) => ({
  audit: one(audits, { fields: [reports.auditId], references: [audits.id] }),
  views: many(reportViews),
}));

export const reportViewsRelations = relations(reportViews, ({ one }) => ({
  report: one(reports, { fields: [reportViews.reportId], references: [reports.id] }),
}));

// ---------------------------------------------------------------------------
// Google Search Console (table scaffold only in this slice — the OAuth flow,
// token refresh and sync cron that populate these tables are the next slice)
// ---------------------------------------------------------------------------

export const gscConnections = pgTable("gsc_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  visitorId: text("visitor_id").notNull(), // becomes owner_id once auth exists
  googleAccountEmail: text("google_account_email").notNull(),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  accessTokenEnc: text("access_token_enc"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  scope: text("scope").notNull(),
  status: text("status").notNull().default("connected"), // connected|needs_reauth|revoked|error
  lastRefreshAt: timestamp("last_refresh_at", { withTimezone: true }),
  lastError: text("last_error"),
  // Single-flight lease for token refresh: an atomic conditional UPDATE on
  // this column stands in for SELECT ... FOR UPDATE, which Neon's stateless
  // HTTP driver doesn't support. See lib/integrations/gsc/tokenRefresh.ts.
  refreshLeaseUntil: timestamp("refresh_lease_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const gscProperties = pgTable(
  "gsc_properties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => gscConnections.id, { onDelete: "cascade" }),
    siteUrl: text("site_url").notNull(),
    permissionLevel: text("permission_level").notNull(),
    kind: text("kind").notNull(), // "url_prefix" | "domain"
    isDefault: boolean("is_default").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastSyncError: text("last_sync_error"),
  },
  (table) => ({
    connectionSiteIdx: uniqueIndex("gsc_properties_connection_site_idx").on(table.connectionId, table.siteUrl),
  })
);

export const gscDailyTotals = pgTable(
  "gsc_daily_totals",
  {
    propertyId: uuid("property_id")
      .notNull()
      .references(() => gscProperties.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    clicks: integer("clicks").notNull().default(0),
    impressions: integer("impressions").notNull().default(0),
    ctr: numeric("ctr", { precision: 7, scale: 4 }).notNull().default("0"),
    position: numeric("position", { precision: 7, scale: 2 }).notNull().default("0"),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.propertyId, table.date] }),
  })
);

export const gscQueryPageCache = pgTable(
  "gsc_query_page_cache",
  {
    propertyId: uuid("property_id")
      .notNull()
      .references(() => gscProperties.id, { onDelete: "cascade" }),
    page: text("page").notNull(),
    rangeStart: date("range_start").notNull(),
    rangeEnd: date("range_end").notNull(),
    payload: jsonb("payload").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.propertyId, table.page, table.rangeStart, table.rangeEnd] }),
  })
);

// ---------------------------------------------------------------------------
// SE Ranking (table scaffold only in this slice, same pattern as GSC above —
// the API client and sync cron are the next slice)
// ---------------------------------------------------------------------------

export const serankingConnections = pgTable("seranking_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  visitorId: text("visitor_id").notNull(),
  apiKeyEnc: text("api_key_enc").notNull(),
  status: text("status").notNull().default("connected"), // connected|invalid_key|error
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serankingProjects = pgTable(
  "seranking_projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => serankingConnections.id, { onDelete: "cascade" }),
    serankingSiteId: text("seranking_site_id").notNull(),
    domain: text("domain").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastSyncError: text("last_sync_error"),
  },
  (table) => ({
    connectionSiteIdx: uniqueIndex("seranking_projects_connection_site_idx").on(
      table.connectionId,
      table.serankingSiteId
    ),
  })
);

export const serankingKeywordPositions = pgTable(
  "seranking_keyword_positions",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => serankingProjects.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    keyword: text("keyword").notNull(),
    searchEngine: text("search_engine").notNull(), // e.g. "google"
    device: text("device").notNull(), // "desktop" | "mobile"
    position: integer("position"), // null when not ranking in the tracked top-N
    url: text("url"),
    searchVolume: integer("search_volume"),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.projectId, table.date, table.keyword, table.searchEngine, table.device] }),
  })
);
