// lib/integrations/gsc/oauthState.ts
// Signed CSRF state for the GSC OAuth flow, pure Node crypto (no network).
// The random state travels to Google and back; the signature travels only
// in our own httpOnly cookie, so a callback can't be forged by guessing or
// replaying a state value from somewhere else.

import crypto from "node:crypto";

export function createSignedState(secret: string): { state: string; cookieValue: string } {
  const state = crypto.randomBytes(32).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(state).digest("base64url");
  return { state, cookieValue: `${state}.${signature}` };
}

/** Verifies that cookieValue was produced by createSignedState for exactly
 *  this providedState, using a timing-safe comparison on the signature. */
export function verifySignedState(cookieValue: string, providedState: string, secret: string): boolean {
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return false;
  const [state, signature] = parts as [string, string];
  if (state !== providedState) return false;

  const expectedSignature = crypto.createHmac("sha256", secret).update(state).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expectedSignature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
