// app/api/cron/gsc-sync/route.ts
// Daily cron (see vercel.json): refreshes tokens as needed and re-syncs the
// rolling 7-day totals window for every connected, non-revoked property.
// Never lets one property's failure stop the rest — logs and continues.

import { NextRequest, NextResponse } from "next/server";
import { eq, and, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gscConnections, gscProperties } from "@/lib/db/schema";
import { getValidAccessToken, GscTokenError } from "@/lib/integrations/gsc/tokenRefresh";
import { syncPropertyTotals } from "@/lib/integrations/gsc/syncTotals";

const MAX_ATTEMPTS = 3;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number })?.status;
      const retryable = status === 429 || (typeof status === "number" && status >= 500);
      if (!retryable || attempt === MAX_ATTEMPTS) break;
      const backoffMs = 500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250);
      await sleep(backoffMs);
    }
  }
  throw lastErr;
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: { code: "misconfigured", message: "CRON_SECRET is not set." } }, { status: 500 });
  }
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: { code: "unauthorized", message: "Missing or invalid Authorization header." } }, { status: 401 });
  }

  const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (!encryptionKey) {
    return NextResponse.json({ error: { code: "misconfigured", message: "TOKEN_ENCRYPTION_KEY is not set." } }, { status: 500 });
  }

  const connections = await db
    .select()
    .from(gscConnections)
    .where(and(ne(gscConnections.status, "revoked")));

  const results: { propertyId: string; siteUrl: string; ok: boolean; rowsSynced?: number; error?: string }[] = [];

  for (const connection of connections) {
    let accessToken: string;
    try {
      accessToken = await getValidAccessToken(connection.id, encryptionKey);
    } catch (err) {
      // Token itself couldn't be obtained (needs_reauth, etc.) — skip every
      // property under this connection and move on to the next connection.
      const properties = await db.select().from(gscProperties).where(eq(gscProperties.connectionId, connection.id));
      for (const property of properties) {
        results.push({
          propertyId: property.id,
          siteUrl: property.siteUrl,
          ok: false,
          error: err instanceof GscTokenError ? err.code : "unknown_token_error",
        });
      }
      continue;
    }

    const properties = await db.select().from(gscProperties).where(eq(gscProperties.connectionId, connection.id));

    for (const property of properties) {
      try {
        const rowsSynced = await withRetry(() => syncPropertyTotals(property.id, property.siteUrl, accessToken));
        await db
          .update(gscProperties)
          .set({ lastSyncedAt: new Date(), lastSyncError: null })
          .where(eq(gscProperties.id, property.id));
        results.push({ propertyId: property.id, siteUrl: property.siteUrl, ok: true, rowsSynced });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown sync error.";
        await db.update(gscProperties).set({ lastSyncError: message }).where(eq(gscProperties.id, property.id));
        results.push({ propertyId: property.id, siteUrl: property.siteUrl, ok: false, error: message });
      }
    }
  }

  return NextResponse.json({
    syncedAt: new Date().toISOString(),
    connectionsProcessed: connections.length,
    propertiesProcessed: results.length,
    results,
  });
}
