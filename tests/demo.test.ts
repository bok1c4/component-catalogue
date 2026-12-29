import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { demoSetup } from "../scripts/demo-setup";
import { resetDatabase } from "../scripts/reset-db";
import { asUserOn } from "../src/db/as-user";
import { component } from "../src/db/schema";

// What a public demo adds on top of the schema: scripts/demo-setup.ts.
const at = (login: string) => `postgres://${login}:${login}@127.0.0.1:5440/catalogue_demo`;
let appPool: pg.Pool, ownerPool: pg.Pool;
let app: ReturnType<typeof drizzle>, owner: ReturnType<typeof drizzle>;

const resetIfDue = async () => (await app.execute(sql`select demo.reset_if_due() as done`)).rows[0]!.done;
const partNumbers = async () => (await asUserOn(app, "editor-1", (tx) => tx.select().from(component).orderBy(component.partNumber))).map((c) => `${c.partNumber} ${c.name} ${c.status}`);
const part = (n: number) => ({ partNumber: `DEM-${String(n).padStart(4, "0")}`, name: "Added by a visitor", category: "sensor", supplyVoltage: 5, maxCurrentMa: 1, createdBy: "editor-1" }) as const;

beforeAll(async () => {
  await resetDatabase(at("postgres"));
  await demoSetup(at("postgres"));
  appPool = new pg.Pool({ connectionString: at("app_user") });
  ownerPool = new pg.Pool({ connectionString: at("postgres") });
  app = drizzle(appPool);
  owner = drizzle(ownerPool);
}, 30_000);
afterAll(async () => {
  await appPool?.end();
  await ownerPool?.end();
});

it("puts the catalogue back when the last reset is older than 30 minutes, and not before", async () => {
  const start = await partNumbers();
  await asUserOn(app, "editor-1", async (tx) => {
    await tx.insert(component).values(part(1));
    await tx.update(component).set({ name: "Changed by a visitor", status: "draft" }).where(eq(component.partNumber, "SEN-1001"));
    await tx.delete(component).where(eq(component.partNumber, "SEN-1003"));
  });
  expect(await partNumbers()).not.toEqual(start);

  expect(await resetIfDue()).toBe(false);
  expect(await partNumbers()).not.toEqual(start);

  await owner.execute(sql`update demo.state set reset_at = now() - interval '31 minutes'`);
  expect(await resetIfDue()).toBe(true);
  expect(await partNumbers()).toEqual(start);
  expect(await resetIfDue()).toBe(false);
});

it("removes expired sessions at a reset and keeps the others", async () => {
  await owner.execute(sql`
    insert into auth.session (id, token, user_id, expires_at) values
      ('old', 'old', 'viewer-1', now() - interval '1 minute'), ('current', 'current', 'viewer-1', now() + interval '1 hour')`);
  await owner.execute(sql`update demo.state set reset_at = now() - interval '31 minutes'`);
  await resetIfDue();
  expect((await owner.execute(sql`select id from auth.session order by id`)).rows).toEqual([{ id: "current" }]);
});

it("refuses a component beyond the demo's limit of 200", async () => {
  const have = (await partNumbers()).length;
  await owner.insert(component).values(Array.from({ length: 199 - have }, (_, i) => part(100 + i)));
  await asUserOn(app, "editor-1", (tx) => tx.insert(component).values(part(2)));
  const error = await asUserOn(app, "editor-1", (tx) => tx.insert(component).values(part(3))).catch((e) => e);
  expect((error.cause ?? error).code).toBe("42501");
});

it("gives a visitor no way to choose when the reset happens", async () => {
  const error = await app.execute(sql`update demo.state set reset_at = now() - interval '1 day'`).catch((e) => e);
  expect((error.cause ?? error).code).toBe("42501");
});
