// app/api/seranking/disconnect/route.ts
// POST { connectionId } — there's no remote token to revoke for a plain API
// key (unlike GSC's OAuth revoke call), so this just marks the connection
// revoked and blanks the stored key.

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { serankingConnections } from "@/lib/db/schema";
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
    .from(serankingConnections)
    .where(and(eq(serankingConnections.id, parsed.data.connectionId), eq(serankingConnections.visitorId, visitorId)))
    .limit(1);

  if (!connection) {
    return NextResponse.json({ error: { code: "not_found", message: "Connection not found." } }, { status: 404 });
  }

  await db
    .update(serankingConnections)
    .set({ status: "revoked", apiKeyEnc: "" })
    .where(eq(serankingConnections.id, connection.id));

  return NextResponse.json({ ok: true });
}
