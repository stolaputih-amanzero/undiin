import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "../env";

const globalForDatabase = globalThis as typeof globalThis & {
  databasePool?: Pool;
};

const rawConnectionString = getEnv().DATABASE_URL;
const isLocalDatabase =
  rawConnectionString.includes("localhost") ||
  rawConnectionString.includes("127.0.0.1");

// Supabase Session Pooler (:5432) caps concurrent clients at 15, which Vercel
// serverless lambdas quickly exhaust. Route runtime queries through Supabase
// Transaction Pooler (:6543) for high concurrency while keeping drizzle-kit on :5432.
const connectionString = rawConnectionString.includes(".pooler.supabase.com:5432/")
  ? rawConnectionString.replace(".pooler.supabase.com:5432/", ".pooler.supabase.com:6543/")
  : rawConnectionString;

const pool =
  globalForDatabase.databasePool ??
  new Pool({
    connectionString,
    max: process.env.NODE_ENV === "production" ? 2 : 3,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
    ssl: isLocalDatabase ? undefined : { rejectUnauthorized: false },
  });

if (process.env.NODE_ENV !== "production") {
  globalForDatabase.databasePool = pool;
}

export const db = drizzle(pool);
