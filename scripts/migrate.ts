import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// Applies the migrations that are not yet in this database. Runs as the owner
// of the tables, once, before a new version of the app starts. The image holds
// it as one bundled file, migrate.cjs, next to the app.
async function main() {
  const pool = new pg.Pool({ connectionString: process.env.ADMIN_DATABASE_URL, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: "db/migrations" });
  await pool.end();
  console.log("Migrations applied.");
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
