// app/api/audit/route.ts
// POST /api/audit — runs the engine against a user-supplied URL and stores
// the result. Anonymous-cookie scoped (visitorId), rate-limited, validated.

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { runAudit } from "@/lib/audit";
import { USER_AGENT_PRESETS, DEFAULT_USER_AGENT_PRESET } from "@/lib/audit/userAgentPresets";
import { auditRequestSchema } from "@/lib/validation/auditRequest";
import { checkAndRecordRateLimit } from "@/lib/rateLimit/checkAndRecord";
import { insertAudit } from "@/lib/db/audits";
import { generateVisitorId, VISITOR_COOKIE_NAME, VISITOR_COOKIE_MAX_AGE_SECONDS } from "@/lib/visitor/visitorId";

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const existingVisitorId = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
  const visitorId = existingVisitorId ?? generateVisitorId();
  const isNewVisitor = !existingVisitorId;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_body", message: "Request body must be valid JSON." } },
      { status: 400 }
    );
  }

  const parsed = auditRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: parsed.error.issues[0]?.message ?? "Invalid request." } },
      { status: 400 }
    );
  }

  const rateLimitDecision = await checkAndRecordRateLimit(visitorId, "audit");
  if (!rateLimitDecision.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rateLimitDecision.retryAfterMs ?? 1000) / 1000));
    return NextResponse.json(
      {
        error: {
          code: "rate_limited",
          message: `Too many audits (${rateLimitDecision.exceededBucket} limit reached). Try again in ${retryAfterSeconds}s.`,
        },
      },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
    );
  }

  const userAgent = USER_AGENT_PRESETS[parsed.data.userAgentPreset ?? DEFAULT_USER_AGENT_PRESET];
  const result = await runAudit({ url: parsed.data.url, userAgent, renderMode: "static" });

  const row = await insertAudit({
    visitorId,
    requestedUrl: parsed.data.url,
    userAgent,
    renderMode: "static",
    result,
  });

  const response = NextResponse.json(
    {
      auditId: row.id,
      status: result.status,
      score: result.score,
      error: result.error,
    },
    { status: result.status === "success" ? 201 : 422 }
  );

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
