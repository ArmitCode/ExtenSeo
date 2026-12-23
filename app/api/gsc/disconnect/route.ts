// app/api/gsc/disconnect/route.ts
// POST — revokes the token at Google (best-effort), marks the connection
// revoked, and keeps the historical synced rows (gsc_daily_totals etc.)
// for whatever reports already reference them.

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { gscConnections } from "@/lib/db/schema";
import { decryptToken } from "@/lib/crypto/tokenCrypto";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor/visitorId";

const bodySchema = z.object({ connectionId: z.string().uuid() });

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const visitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  if (!visitorId) {
    return NextResponse.json({ error: { code: "not_found", message: "Connection not found." } }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: { code: "invalid_body", message: "Request body must be JSON." } }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: parsed.error.issues[0]?.message ?? "Invalid request." } },
      { status: 400 }
    );
  }

  const [connection] = await db
    .select()
    .from(gscConnections)
    .where(and(eq(gscConnections.id, parsed.data.connectionId), eq(gscConnections.visitorId, visitorId)))
    .limit(1);

  if (!connection) {
    return NextResponse.json({ error: { code: "not_found", message: "Connection not found." } }, { status: 404 });
  }

  const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (encryptionKey) {
    try {
      const refreshToken = decryptToken(connection.refreshTokenEnc, encryptionKey);
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
      });
    } catch {
      // Best-effort: if the token is already invalid or the revoke call
      // fails, we still mark the connection revoked locally — it can no
      // longer be used by this app either way.
    }
  }

  await db
    .update(gscConnections)
    .set({ status: "revoked", refreshTokenEnc: "", accessTokenEnc: null, refreshLeaseUntil: null })
    .where(eq(gscConnections.id, connection.id));

  return NextResponse.json({ ok: true });
}
