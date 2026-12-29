import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { pathToFileURL } from "node:url";
import { account, user } from "../src/db/auth-schema";
import { component } from "../src/db/schema";
import { components, demoPassword, people } from "./seed-data";

/** Drops the database, creates it again, applies every migration and adds the demo data. */
export async function resetDatabase(adminUrl: string) {
  const url = new URL(adminUrl);
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error(`Refusing to reset a database on ${url.hostname}`);
  const name = url.pathname.slice(1);
  if (!/^catalogue(_[a-z0-9]+)?$/.test(name)) throw new Error(`Refusing to reset the database "${name}"`);

  const serverUrl = new URL(url);
  serverUrl.pathname = "/postgres";
  const server = new pg.Client({ connectionString: serverUrl.href });
  await server.connect();
  await server.query(`drop database if exists ${name} with (force)`);
  await server.query(`create database ${name}`);
  await server.end();

  const pool = new pg.Pool({ connectionString: adminUrl });
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder: "db/migrations" });
  await seed(db);
  await pool.end();
}

/** Adds the demo accounts and components to a migrated, empty database. */
export async function seed(db: ReturnType<typeof drizzle>) {
  const password = await hashPassword(demoPassword);
  await db.insert(user).values(people.map((p) => ({ ...p, emailVerified: true })));
  await db.insert(account).values(people.map((p) => ({ id: `account-${p.id}`, accountId: p.id, providerId: "credential", userId: p.id, password })));
  await db.insert(component).values(components.map((c) => ({ ...c, createdBy: "editor-1" })));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await resetDatabase(process.env.ADMIN_DATABASE_URL!);
  console.log("Database ready.");
}
