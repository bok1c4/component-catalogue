import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

type Db = NodePgDatabase<Record<string, unknown>>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Runs catalogue queries as one signed-in user.
 *
 * The user's ID is set for this transaction only (the third argument, `true`).
 * That matters with a connection pool: the next request may get the same
 * connection, and must not inherit this user.
 */
export function asUserOn<T>(db: Db, userId: string, run: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return run(tx);
  });
}
