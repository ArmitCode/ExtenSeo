// app/api/seranking/connect/route.ts
// POST { apiKey } — validates the key against SE Ranking (by listing
// projects), encrypts and stores it, and imports the project list. Unlike
// GSC this is a plain API-key integration: no OAuth dance, no redirect.

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { listProjects, SeRankingApiError } from "@/lib/integrations/seranking/client";
import { encryptToken } from "@/lib/crypto/tokenCrypto";
import { db } from "@/lib/db/client";
import { serankingConnections, serankingProjects } from "@/lib/db/schema";
import { VISITOR_COOKIE_NAME, generateVisitorId, VISITOR_COOKIE_MAX_AGE_SECONDS } from "@/lib/visitor/visitorId";

const bodySchema = z.object({ apiKey: z.string().trim().min(10, "That doesn't look like a valid API key.") });

export async function POST(req: NextRequest) {
  const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (!encryptionKey) {
    return NextResponse.json({ error: { code: "misconfigured", message: "TOKEN_ENCRYPTION_KEY is not set." } }, { status: 500 });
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

  let projects;
  try {
    projects = await listProjects(parsed.data.apiKey);
  } catch (err) {
    if (err instanceof SeRankingApiError && (err.status === 401 || err.status === 403)) {
      return NextResponse.json({ error: { code: "invalid_key", message: "SE Ranking rejected this API key." } }, { status: 422 });
    }
    return NextResponse.json(
      { error: { code: "upstream_error", message: "Could not reach SE Ranking. Try again shortly." } },
      { status: 502 }
    );
  }

  const cookieStore = await cookies();
  let visitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  const isNewVisitor = !visitorId;
  if (!visitorId) visitorId = generateVisitorId();

  const [connection] = await db
    .insert(serankingConnections)
    .values({ visitorId, apiKeyEnc: encryptToken(parsed.data.apiKey, encryptionKey), status: "connected" })
    .returning();

  if (!connection) {
    return NextResponse.json({ error: { code: "db_error", message: "Could not save the connection." } }, { status: 500 });
  }

  for (const project of projects) {
    await db
      .insert(serankingProjects)
      .values({ connectionId: connection.id, serankingSiteId: project.id, domain: project.domain, isDefault: false })
      .onConflictDoNothing({ target: [serankingProjects.connectionId, serankingProjects.serankingSiteId] });
  }

  const response = NextResponse.json({ connectionId: connection.id, projectCount: projects.length }, { status: 201 });
  if (isNewVisitor) {
    response.cookies.set(VISITOR_COOKIE_NAME, visitorId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: VISITOR_COOKIE_MAX_AGE_SECONDS,
      path: "/",
    });
  }
  return response;
}
