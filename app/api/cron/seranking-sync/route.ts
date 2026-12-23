// app/api/cron/seranking-sync/route.ts
// Daily cron (see vercel.json): re-syncs the last 7 days of keyword
// positions for every connected, non-revoked SE Ranking project. Mirrors
// the GSC sync cron's shape — retry-with-backoff, never let one project's
// failure stop the rest.

import { NextRequest, NextResponse } from "next/server";
import { eq, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { serankingConnections, serankingProjects } from "@/lib/db/schema";
import { decryptToken } from "@/lib/crypto/tokenCrypto";
import { syncProjectPositions } from "@/lib/integrations/seranking/syncPositions";
import { SeRankingApiError } from "@/lib/integrations/seranking/client";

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
      const status = err instanceof SeRankingApiError ? err.status : null;
      const retryable = status === 429 || (typeof status === "number" && status >= 500);
      if (!retryable || attempt === MAX_ATTEMPTS) break;
      await sleep(500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250));
    }
  }
  throw lastErr;
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: { code: "misconfigured", message: "CRON_SECRET is not set." } }, { status: 500 });
  }
  if (req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: { code: "unauthorized", message: "Missing or invalid Authorization header." } }, { status: 401 });
  }

  const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (!encryptionKey) {
    return NextResponse.json({ error: { code: "misconfigured", message: "TOKEN_ENCRYPTION_KEY is not set." } }, { status: 500 });
  }

  const connections = await db.select().from(serankingConnections).where(ne(serankingConnections.status, "revoked"));
  const results: { projectId: string; domain: string; ok: boolean; rowsSynced?: number; error?: string }[] = [];

  for (const connection of connections) {
    let apiKey: string;
    try {
      apiKey = decryptToken(connection.apiKeyEnc, encryptionKey);
    } catch {
      await db.update(serankingConnections).set({ status: "error", lastError: "Stored API key could not be decrypted." }).where(eq(serankingConnections.id, connection.id));
      continue;
    }

    const projects = await db.select().from(serankingProjects).where(eq(serankingProjects.connectionId, connection.id));

    for (const project of projects) {
      try {
        const rowsSynced = await withRetry(() => syncProjectPositions(project.id, project.serankingSiteId, apiKey));
        await db.update(serankingProjects).set({ lastSyncedAt: new Date(), lastSyncError: null }).where(eq(serankingProjects.id, project.id));
        results.push({ projectId: project.id, domain: project.domain, ok: true, rowsSynced });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown sync error.";
        await db.update(serankingProjects).set({ lastSyncError: message }).where(eq(serankingProjects.id, project.id));
        results.push({ projectId: project.id, domain: project.domain, ok: false, error: message });
      }
    }

    await db.update(serankingConnections).set({ lastSyncAt: new Date() }).where(eq(serankingConnections.id, connection.id));
  }

  return NextResponse.json({
    syncedAt: new Date().toISOString(),
    connectionsProcessed: connections.length,
    projectsProcessed: results.length,
    results,
  });
}
