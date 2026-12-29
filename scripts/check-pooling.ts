import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { asUserOn } from "../src/db/as-user";

// Does a user's identity ever leak from one transaction into another when the
// connections are shared, for example behind PgBouncer in transaction mode?
// Runs many transactions at once as different users and checks what each saw.
//   APP_DATABASE_URL=… npx tsx scripts/check-pooling.ts
const TOTAL = 600;
const pool = new pg.Pool({ connectionString: process.env.APP_DATABASE_URL, max: 20 });
const db = drizzle(pool);
const users = ["viewer-1", "editor-1", "nobody"] as const;
const seen: Record<string, Set<number>> = { "viewer-1": new Set(), "editor-1": new Set(), nobody: new Set(), "no transaction": new Set() };
const backends = new Set<number>();
let mismatched = 0;

await Promise.all(
  Array.from({ length: TOTAL }, async (_, i) => {
    const user = users[i % users.length]!;
    const row = await asUserOn(db, user, async (tx) => {
      const result = await tx.execute(sql`select (select count(*)::int from component) as visible, app.current_user_id() as who, pg_backend_pid() as backend`);
      return result.rows[0] as { visible: number; who: string; backend: number };
    });
    if (row.who !== user) mismatched++;
    seen[user]!.add(row.visible);
    backends.add(row.backend);
    // Outside a transaction no user may be left over from an earlier one.
    const bare = (await db.execute(sql`select count(*)::int as visible from component`)).rows[0] as { visible: number };
    seen["no transaction"]!.add(bare.visible);
  }),
);
await pool.end();

const one = (name: string) => [...seen[name]!];
const ok = mismatched === 0 && Object.values(seen).every((s) => s.size === 1) && one("nobody")[0] === 0 && one("no transaction")[0] === 0 && one("viewer-1")[0]! < one("editor-1")[0]!;
console.log(`${TOTAL} transactions, 20 at a time, on ${backends.size} database connections`);
console.log(`viewer saw ${one("viewer-1")}, editor saw ${one("editor-1")}, unknown user saw ${one("nobody")}, outside a transaction: ${one("no transaction")}`);
console.log(ok ? "OK: every transaction saw exactly what its own user may see." : "FAILED: identities were mixed.");
process.exit(ok ? 0 : 1);
