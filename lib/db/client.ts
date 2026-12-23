// lib/db/client.ts
// Single Drizzle client for the whole app, using Neon's serverless driver
// (works over fetch/WebSocket, which is what Vercel's edge/serverless
// functions need — no long-lived TCP pool to manage).

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  return url;
}

const sql = neon(getDatabaseUrl());

export const db = drizzle(sql, { schema });
export type Database = typeof db;
