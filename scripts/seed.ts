import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { user } from "../src/db/auth-schema";
import { seed } from "./reset-db";

// Adds the demo accounts and components to a hosted database that has just been
// migrated. Locally, `npm run db:reset` does all of it.
//   ADMIN_DATABASE_URL=… npm run db:seed
const pool = new pg.Pool({ connectionString: process.env.ADMIN_DATABASE_URL, max: 1 });
const db = drizzle(pool);
if ((await db.select().from(user).limit(1)).length > 0) throw new Error("This database already has users; refusing to seed it.");
await seed(db);
await pool.end();
console.log("Demo data added.");
