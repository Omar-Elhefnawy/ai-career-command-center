import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

declare global {
  var __pgPool: Pool | undefined;
}

function makePool() {
  // No connection is opened until the first query, so builds work without a database.
  return new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX ?? 10) });
}

// Reuse the pool across hot reloads in dev.
export const pool: Pool = globalThis.__pgPool ?? makePool();
if (process.env.NODE_ENV !== "production") globalThis.__pgPool = pool;

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export type DB = typeof db;
export { schema };
