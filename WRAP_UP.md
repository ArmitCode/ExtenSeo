# ScopeSEO — wrap-up / definition of done

Four slices, built and handed over one at a time so each stayed small
enough to reason about carefully. This file is the single map across all
of them.

## Slice 1 + 2 — the audit engine (`lib/audit/`)
Pure, framework-free, fixture-tested. No network except `fetcher.ts`.

| Area | File | Status |
|---|---|---|
| Fetch (timeout/redirects/body cap/error codes) | `fetcher.ts` | done |
| Overview (title/description/canonical/robots/lang/viewport/word count) | `checks/overview.ts` | done |
| Headings (H1 rules, empty, skipped levels, length) | `checks/headings.ts` | done |
| Images (alt, dimensions) | `checks/images.ts` | done |
| Links (internal/external, rel, empty anchors) + optional broken-link check | `checks/links.ts`, `checks/linksBroken.ts` | done |
| Density (n-grams, stop words, main-content toggle) | `checks/density.ts` | done |
| Schema (JSON-LD, Microdata, hreflang) + optional reciprocal check | `checks/schema.ts`, `checks/schemaReciprocal.ts` | done |
| Social (OG, Twitter Card, share preview) | `checks/social.ts` | done |
| Scoring (100 − penalties, clamped) | `scoring.ts` | done |
| Orchestrator | `index.ts` | done |
| **Not built**: Technologies, User-Agent diff, Scan History | — | next time, if wanted |

Tests: `overview/headings/images/links/density/schema/social/scoring.test.ts`
+ `index.test.ts` (real local-HTTP-server end-to-end test, not just
fixture-based unit tests).

## Slice 3 — the app (DB, API, report rendering, golden tests)

| Deliverable | File(s) | Status |
|---|---|---|
| Drizzle schema (Phase 1 core + GSC/SE Ranking scaffold) | `lib/db/schema.ts` | done |
| DB client | `lib/db/client.ts` | done |
| Token encryption (AES-256-GCM) | `lib/crypto/tokenCrypto.ts` | done, **ran with plain Node, verified** |
| Rate limiting (pure logic + DB wrapper) | `lib/rateLimit/*.ts` | done, **ran with plain Node, verified** |
| Request validation | `lib/validation/auditRequest.ts` | done |
| `POST /api/audit` | `app/api/audit/route.ts` | done |
| `POST /api/report`, `GET /api/report/[id]` | `app/api/report/**` | done |
| Report view model (pure) | `lib/report/buildReportView.ts` | done, tested |
| Report template | `components/ReportDocument.tsx` | done |
| Owner report page | `app/reports/[id]/page.tsx` | done |
| Public share page (noindex, token-scoped) | `app/share/[token]/page.tsx` | done |
| PDF export | `app/api/report/[id]/pdf/route.ts` | written, **not run here — no network for puppeteer/chromium** |
| Home page + audit form | `app/page.tsx`, `components/AuditForm.tsx` | done |
| Golden regression tests (score 100 / score 30, hand-verified) | `tests/golden/*` | done, **hand-traced against the actual check code** |

## Slice 4 (this one) — GSC OAuth + SE Ranking client

| Deliverable | File(s) | Status |
|---|---|---|
| OAuth state (signed, timing-safe) | `lib/integrations/gsc/oauthState.ts` | done, **ran with plain Node, verified** |
| `GET /api/gsc/connect` | `app/api/gsc/connect/route.ts` | done |
| `GET /api/gsc/callback` | `app/api/gsc/callback/route.ts` | done |
| `POST /api/gsc/disconnect` | `app/api/gsc/disconnect/route.ts` | done |
| Property matching (url_prefix vs domain, subdomains, ties) | `lib/integrations/gsc/propertyMatching.ts` | done, **ran with plain Node, verified** |
| Token refresh, single-flight, needs_reauth handling | `lib/integrations/gsc/tokenRefresh.ts` | done (lease-column approach — see note below) |
| searchAnalytics client | `lib/integrations/gsc/searchAnalytics.ts` | done |
| Totals sync (rolling 7-day window) | `lib/integrations/gsc/syncTotals.ts` | done |
| Top-queries-for-a-page cache (24h TTL, on demand) | `lib/integrations/gsc/queryPageCache.ts` | done |
| GSC sync cron (retry/backoff, never crashes on one property) | `app/api/cron/gsc-sync/route.ts` | done |
| SE Ranking client (projects, keyword positions) | `lib/integrations/seranking/client.ts` | written — **endpoints/response shape unverified, see file header** |
| `POST /api/seranking/connect` / `/disconnect` | `app/api/seranking/**` | done |
| Positions sync + cron | `lib/integrations/seranking/syncPositions.ts`, `app/api/cron/seranking-sync/route.ts` | done |
| Settings UI (both connection cards) | `app/settings/page.tsx`, `components/ConnectionForms.tsx` | done |
| `vercel.json` (both daily crons) | `vercel.json` | done |

### One deliberate architecture deviation, explained
The original brief's token-refresh single-flight uses `SELECT ... FOR
UPDATE`. This app's DB client (`lib/db/client.ts`) uses Neon's **stateless
HTTP driver**, which does not support multi-statement transactions or row
locks. `tokenRefresh.ts` gets the same "only one concurrent caller wins"
guarantee from a single atomic conditional `UPDATE` on a lease column
instead — one round trip, same effect, documented in the file itself.

### What was verified here, and how (no network in this sandbox)
- **Actually run with plain Node** (no dependencies needed): the AES-256-GCM
  crypto round-trip + tamper/wrong-key rejection, the rate-limiter window
  logic, the signed-state create/verify logic, and the property-matching
  logic. All confirmed correct.
- **Hand-traced against the real check code**: both golden fixtures' exact
  expected scores (100 and 30), line by line, documented in
  `tests/golden/golden.test.ts`.
- **Written but not executable here**: anything needing `npm install`
  (Next.js, Drizzle against a real Postgres, Puppeteer/Chromium) or a real
  external API (Google's OAuth endpoints, SE Ranking's API). These need a
  real `DATABASE_URL`, real Google OAuth credentials, and — before going
  live — a side-by-side check of `lib/integrations/seranking/client.ts`
  against SE Ranking's current API reference.

## Before this goes live
1. `npm install && npm test` — get the real pass/fail signal this sandbox
   couldn't give you.
2. Provision `DATABASE_URL`, run `npm run db:generate && npm run db:migrate`.
3. Create the Google Cloud OAuth client (Web application), redirect URI
   `${APP_URL}/api/gsc/callback`, scope
   `https://www.googleapis.com/auth/webmasters.readonly`.
4. **Verify `lib/integrations/seranking/client.ts`** against SE Ranking's
   current API docs — base URL, auth header, endpoint paths and response
   field names are all placeholders pending that check.
5. Deploy, confirm `vercel.json`'s two crons are registered, hit
   `/api/cron/gsc-sync` and `/api/cron/seranking-sync` manually once with
   the right `Authorization: Bearer $CRON_SECRET` header before trusting
   the schedule.
6. Test the PDF route against a real Chromium binary / `@sparticuz/chromium`
   on the actual deployment target.

## Deliberately out of scope (per our conversation)
Owner auth (single-user sign-in, Auth.js, session gating of every route),
an AI assistant / MCP-based connector, any UI beyond the minimal
form+report+settings pages, and the engine's Technologies/User-Agent-diff/
Scan-History modules. All are natural next slices if wanted, each
independent of the others.
