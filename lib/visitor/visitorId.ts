// lib/visitor/visitorId.ts
// The anonymous visitor cookie, unchanged from the Phase 1 design. Owner
// auth, when added, scopes reads by owner_id instead; this cookie and its
// helper stay for backward compatibility with rows created before that.

import { nanoid } from "nanoid";

export const VISITOR_COOKIE_NAME = "scopeseo_visitor_id";
export const VISITOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year

export function generateVisitorId(): string {
  return nanoid(21);
}
