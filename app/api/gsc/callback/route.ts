// app/api/gsc/callback/route.ts
// GET — verifies state, exchanges the code, fetches the account email and
// the list of Search Console properties, and stores the connection.
// This route is one of the Public exceptions in middleware (it has its own
// signed-state check in place of a session check).

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySignedState } from "@/lib/integrations/gsc/oauthState";
import { encryptToken } from "@/lib/crypto/tokenCrypto";
import { db } from "@/lib/db/client";
import { gscConnections, gscProperties } from "@/lib/db/schema";
import { VISITOR_COOKIE_NAME, generateVisitorId, VISITOR_COOKIE_MAX_AGE_SECONDS } from "@/lib/visitor/visitorId";

const GSC_STATE_COOKIE = "gsc_oauth_state";

function redirectWithError(appUrl: string, code: string) {
  const res = NextResponse.redirect(`${appUrl}/settings?gsc=error&code=${code}`);
  res.cookies.delete(GSC_STATE_COOKIE);
  return res;
}

export async function GET(req: NextRequest) {
  const appUrl = process.env.APP_URL;
  const clientId = process.env.AUTH_GOOGLE_ID;
  const clientSecret = process.env.AUTH_GOOGLE_SECRET;
  const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY;

  if (!appUrl || !clientId || !clientSecret || !encryptionKey) {
    // Can't build a proper redirect without appUrl; fail loudly instead.
    if (!appUrl) {
      return NextResponse.json({ error: { code: "misconfigured", message: "APP_URL is not set." } }, { status: 500 });
    }
    return redirectWithError(appUrl, "misconfigured");
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  const cookieStore = await cookies();
  const stateCookie = cookieStore.get(GSC_STATE_COOKIE)?.value;

  if (oauthError) return redirectWithError(appUrl, "user_denied");
  if (!code || !returnedState || !stateCookie) return redirectWithError(appUrl, "missing_params");
  if (!verifySignedState(stateCookie, returnedState, encryptionKey)) {
    return redirectWithError(appUrl, "invalid_state");
  }

  // ---- Exchange the authorization code for tokens ----
  let tokenJson: { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string };
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${appUrl}/api/gsc/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return redirectWithError(appUrl, "token_exchange_failed");
    tokenJson = await tokenRes.json();
  } catch {
    return redirectWithError(appUrl, "token_exchange_failed");
  }

  const { access_token, refresh_token, expires_in, scope } = tokenJson;
  if (!access_token || !refresh_token || !expires_in) {
    // No refresh_token typically means Google already granted consent for
    // this account before and didn't re-issue one. prompt=consent on
    // /connect is meant to prevent this; guard anyway rather than storing
    // an unusable connection.
    return redirectWithError(appUrl, "no_refresh_token");
  }

  // ---- Who is this? ----
  let email: string;
  try {
    const userinfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { authorization: `Bearer ${access_token}` },
    });
    if (!userinfoRes.ok) return redirectWithError(appUrl, "userinfo_failed");
    const userinfo = await userinfoRes.json();
    if (!userinfo.email) return redirectWithError(appUrl, "userinfo_failed");
    email = userinfo.email as string;
  } catch {
    return redirectWithError(appUrl, "userinfo_failed");
  }

  // ---- List their Search Console properties ----
  let sites: { siteUrl: string; permissionLevel: string }[];
  try {
    const sitesRes = await fetch("https://www.googleapis.com/webmasters/v3/sites", {
      headers: { authorization: `Bearer ${access_token}` },
    });
    if (!sitesRes.ok) return redirectWithError(appUrl, "sites_list_failed");
    const sitesJson = await sitesRes.json();
    sites = sitesJson.siteEntry ?? [];
  } catch {
    return redirectWithError(appUrl, "sites_list_failed");
  }

  // ---- Persist ----
  const cookieStoreForVisitor = await cookies();
  let visitorId = cookieStoreForVisitor.get(VISITOR_COOKIE_NAME)?.value;
  const isNewVisitor = !visitorId;
  if (!visitorId) visitorId = generateVisitorId();

  const [connection] = await db
    .insert(gscConnections)
    .values({
      visitorId,
      googleAccountEmail: email,
      refreshTokenEnc: encryptToken(refresh_token, encryptionKey),
      accessTokenEnc: encryptToken(access_token, encryptionKey),
      tokenExpiresAt: new Date(Date.now() + expires_in * 1000),
      scope: scope ?? "",
      status: "connected",
      lastRefreshAt: new Date(),
    })
    .returning();

  if (!connection) return redirectWithError(appUrl, "db_error");

  for (const site of sites) {
    const kind = site.siteUrl.startsWith("sc-domain:") ? "domain" : "url_prefix";
    await db
      .insert(gscProperties)
      .values({
        connectionId: connection.id,
        siteUrl: site.siteUrl,
        permissionLevel: site.permissionLevel,
        kind,
        isDefault: false,
      })
      .onConflictDoNothing({ target: [gscProperties.connectionId, gscProperties.siteUrl] });
  }

  const response = NextResponse.redirect(`${appUrl}/settings?gsc=connected`);
  response.cookies.delete(GSC_STATE_COOKIE);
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

