import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { asUserOn, type Tx } from "./as-user";
import * as authTables from "./auth-schema";

function required(name: string): string {
  const value = process.env[name];
  // `next build` loads this file to inspect the routes, without a database.
  if (!value && process.env.NEXT_PHASE === "phase-production-build") return "";
  if (!value) throw new Error(`${name} is not set; copy .env.example to .env`);
  return value;
}

// The development server reloads modules; keep one pool per login across reloads.
const kept = globalThis as unknown as { pools?: { app: pg.Pool; auth: pg.Pool } };
// Every copy of the app opens up to 2 × DB_POOL_MAX connections, and PostgreSQL
// has a fixed limit for all of them together (README, "What breaks first").
const max = Number(process.env.DB_POOL_MAX ?? 10);
const pools = (kept.pools ??= {
  app: new pg.Pool({ connectionString: required("APP_DATABASE_URL"), max }),
  auth: new pg.Pool({ connectionString: required("AUTH_DATABASE_URL"), max }),
});
// On Vercel: closes idle connections before a paused instance loses them.
// Does nothing elsewhere.
attachDatabasePool(pools.app);
attachDatabasePool(pools.auth);

/** For Better Auth only. */
export const authDb = drizzle(pools.auth, { schema: authTables });

// Not exported: catalogue data is only reachable through asUser.
const appDb = drizzle(pools.app);

/** For the readiness check: can this copy of the app reach the database? */
export const databaseAnswers = () => pools.app.query("select 1").then(() => true, () => false);

/** Demo only: puts the catalogue back if the last reset is older than 30 minutes. */
export const demoResetIfDue = () => pools.app.query("select demo.reset_if_due()");

export const asUser = <T>(userId: string, run: (tx: Tx) => Promise<T>) => asUserOn(appDb, userId, run);
