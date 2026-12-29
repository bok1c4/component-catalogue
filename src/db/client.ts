import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { asUserOn, type Tx } from "./as-user";
import * as authTables from "./auth-schema";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; copy .env.example to .env`);
  return value;
}

// The development server reloads modules; keep one pool per login across reloads.
const kept = globalThis as unknown as { pools?: { app: pg.Pool; auth: pg.Pool } };
const pools = (kept.pools ??= {
  app: new pg.Pool({ connectionString: required("APP_DATABASE_URL") }),
  auth: new pg.Pool({ connectionString: required("AUTH_DATABASE_URL") }),
});

/** For Better Auth only. */
export const authDb = drizzle(pools.auth, { schema: authTables });

// Not exported: catalogue data is only reachable through asUser.
const appDb = drizzle(pools.app);
export const asUser = <T>(userId: string, run: (tx: Tx) => Promise<T>) => asUserOn(appDb, userId, run);
