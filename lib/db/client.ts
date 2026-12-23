// lib/db/client.ts
// Single Drizzle client for the whole app, using the standard `postgres` driver
// (works over TCP, compatible with Prisma Postgres / any PostgreSQL provider).

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  return url;
}

const queryClient = postgres(getDatabaseUrl(), {
  max: 1,
  prepare: false,
});

export const db = drizzle(queryClient, { schema });
export type Database = typeof db;
