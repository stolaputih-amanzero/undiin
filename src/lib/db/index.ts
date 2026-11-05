import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "../env";

const globalForDatabase = globalThis as typeof globalThis & {
  databasePool?: Pool;
};

const pool =
  globalForDatabase.databasePool ??
  new Pool({
    connectionString: getEnv().DATABASE_URL,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDatabase.databasePool = pool;
}

export const db = drizzle(pool);
