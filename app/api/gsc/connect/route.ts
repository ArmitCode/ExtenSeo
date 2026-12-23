// app/api/gsc/connect/route.ts
// GET — starts the manual Google OAuth flow for a read-only Search Console
// grant. Deliberately NOT routed through Auth.js: this is a separate,
// independently revocable grant from any future sign-in flow.

import { NextRequest, NextResponse } from "next/server";
import { createSignedState } from "@/lib/integrations/gsc/oauthState";

const GSC_STATE_COOKIE = "gsc_oauth_state";
const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const STATE_COOKIE_MAX_AGE_SECONDS = 600; // 10 minutes

export async function GET(_req: NextRequest) {
  const clientId = process.env.AUTH_GOOGLE_ID;
  const appUrl = process.env.APP_URL;
  // Reusing TOKEN_ENCRYPTION_KEY to sign the OAuth state is a deliberate
  // simplification (one fewer secret to provision) — the two uses (AES-GCM
  // encryption vs. HMAC signing) don't weaken each other, but a dedicated
  // OAUTH_STATE_SECRET would be cleaner in a production hardening pass.
  const stateSecret = process.env.TOKEN_ENCRYPTION_KEY;

  if (!clientId || !appUrl || !stateSecret) {
    return NextResponse.json(
      { error: { code: "misconfigured", message: "Google OAuth is not configured (AUTH_GOOGLE_ID / APP_URL / TOKEN_ENCRYPTION_KEY)." } },
      { status: 500 }
    );
  }

  const { state, cookieValue } = createSignedState(stateSecret);
  const redirectUri = `${appUrl}/api/gsc/callback`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", GSC_SCOPE);
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("include_granted_scopes", "true");
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(GSC_STATE_COOKIE, cookieValue, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: STATE_COOKIE_MAX_AGE_SECONDS,
    path: "/api/gsc",
  });
  return response;
}
