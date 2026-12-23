// lib/integrations/gsc/tokenRefresh.ts
// Returns a valid GSC access token, refreshing it first when fewer than 60s
// remain. Single-flight via an atomic lease-column UPDATE rather than
// SELECT ... FOR UPDATE, because the app's Neon client uses the stateless
// HTTP driver (lib/db/client.ts), which does not support multi-statement
// transactions or row locks. A conditional UPDATE achieves the same
// "only one caller wins" guarantee in a single round trip.

import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "../../db/client";
import { gscConnections } from "../../db/schema";
import { encryptToken, decryptToken } from "../../crypto/tokenCrypto";

const LEASE_MS = 30_000;
const REFRESH_MARGIN_MS = 60_000;
const POLL_INTERVAL_MS = 300;
const POLL_ATTEMPTS = 10;

export class GscTokenError extends Error {
  code: "needs_reauth" | "refresh_failed" | "not_connected";
  constructor(code: "needs_reauth" | "refresh_failed" | "not_connected", message: string) {
    super(message);
    this.code = code;
    this.name = "GscTokenError";
  }
}

export async function getValidAccessToken(connectionId: string, encryptionKey: string): Promise<string> {
  const [connection] = await db.select().from(gscConnections).where(eq(gscConnections.id, connectionId)).limit(1);
  if (!connection) throw new GscTokenError("not_connected", "No such GSC connection.");
  if (connection.status === "revoked" || connection.status === "needs_reauth") {
    throw new GscTokenError("needs_reauth", "This connection needs to be reconnected.");
  }

  const expiresAtMs = connection.tokenExpiresAt ? new Date(connection.tokenExpiresAt).getTime() : 0;
  const needsRefresh = expiresAtMs - Date.now() < REFRESH_MARGIN_MS;

  if (!needsRefresh && connection.accessTokenEnc) {
    return decryptToken(connection.accessTokenEnc, encryptionKey);
  }

  const now = new Date();
  const leaseUntil = new Date(now.getTime() + LEASE_MS);

  // Atomically claim the lease. Only the caller whose UPDATE actually
  // matches a row (lease empty or expired) gets a result back.
  const [leased] = await db
    .update(gscConnections)
    .set({ refreshLeaseUntil: leaseUntil })
    .where(
      and(
        eq(gscConnections.id, connectionId),
        or(isNull(gscConnections.refreshLeaseUntil), lt(gscConnections.refreshLeaseUntil, now))
      )
    )
    .returning();

  if (!leased) {
    // Someone else is refreshing right now — poll briefly for them to
    // finish rather than starting a second concurrent refresh.
    for (let i = 0; i < POLL_ATTEMPTS; i++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      const [row] = await db.select().from(gscConnections).where(eq(gscConnections.id, connectionId)).limit(1);
      if (row?.tokenExpiresAt && new Date(row.tokenExpiresAt).getTime() - Date.now() >= REFRESH_MARGIN_MS && row.accessTokenEnc) {
        return decryptToken(row.accessTokenEnc, encryptionKey);
      }
    }
    throw new GscTokenError("refresh_failed", "Timed out waiting for a concurrent token refresh to finish.");
  }

  const refreshToken = decryptToken(leased.refreshTokenEnc, encryptionKey);
  const clientId = process.env.AUTH_GOOGLE_ID;
  const clientSecret = process.env.AUTH_GOOGLE_SECRET;
  if (!clientId || !clientSecret) {
    throw new GscTokenError("refresh_failed", "AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET are not configured.");
  }

  let tokenJson: { access_token?: string; expires_in?: number; error?: string };
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
      }),
    });
    tokenJson = await res.json();

    if (!res.ok) {
      if (tokenJson.error === "invalid_grant") {
        await db
          .update(gscConnections)
          .set({ status: "needs_reauth", lastError: "invalid_grant", refreshLeaseUntil: null })
          .where(eq(gscConnections.id, connectionId));
        throw new GscTokenError("needs_reauth", "Refresh token was revoked or expired; reconnect required.");
      }
      await db
        .update(gscConnections)
        .set({ status: "error", lastError: tokenJson.error ?? String(res.status), refreshLeaseUntil: null })
        .where(eq(gscConnections.id, connectionId));
      throw new GscTokenError("refresh_failed", `Token refresh failed: ${tokenJson.error ?? res.status}`);
    }
  } catch (err) {
    if (err instanceof GscTokenError) throw err;
    await db
      .update(gscConnections)
      .set({ status: "error", lastError: err instanceof Error ? err.message : "Unknown error.", refreshLeaseUntil: null })
      .where(eq(gscConnections.id, connectionId));
    throw new GscTokenError("refresh_failed", "Network error refreshing the token.");
  }

  const newAccessToken = tokenJson.access_token!;
  const newExpiresAt = new Date(Date.now() + (tokenJson.expires_in ?? 0) * 1000);

  await db
    .update(gscConnections)
    .set({
      accessTokenEnc: encryptToken(newAccessToken, encryptionKey),
      tokenExpiresAt: newExpiresAt,
      lastRefreshAt: new Date(),
      status: "connected",
      lastError: null,
      refreshLeaseUntil: null,
    })
    .where(eq(gscConnections.id, connectionId));

  return newAccessToken;
}
