import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "../scripts/reset-db";
import { asUserOn } from "../src/db/as-user";
import { user } from "../src/db/auth-schema";
import { component } from "../src/db/schema";

// These tests use the same login as the app and no application checks: only
// PostgreSQL stands between the user and the data.
const at = (login: string) => `postgres://${login}:${login}@127.0.0.1:5440/catalogue_test`;
// One connection, so a user left behind by one test would be seen by the next.
let appPool: pg.Pool, adminPool: pg.Pool;
let app: ReturnType<typeof drizzle>, admin: ReturnType<typeof drizzle>;

const draft = { partNumber: "NEW-1", name: "New part", category: "sensor", supplyVoltage: 5, maxCurrentMa: 1 } as const;
const code = (e: unknown) => ((e as { cause?: { code?: string } }).cause ?? (e as { code?: string })).code;
const PERMISSION_DENIED = "42501";

beforeAll(async () => {
  await resetDatabase(at("postgres"));
  appPool = new pg.Pool({ connectionString: at("app_user"), max: 1 });
  adminPool = new pg.Pool({ connectionString: at("postgres") });
  app = drizzle(appPool);
  admin = drizzle(adminPool);
}, 30_000);
afterAll(async () => {
  await appPool?.end();
  await adminPool?.end();
});
beforeEach(async () => {
  await admin.delete(component).where(sql`part_number like 'NEW-%'`);
});

const list = (id: string) => asUserOn(app, id, (tx) => tx.select().from(component));

describe("reading", () => {
  it("shows a viewer published components only", async () => {
    const rows = await list("viewer-1");
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["published"]));
  });
  it("shows an editor drafts too", async () => {
    expect(await list("editor-1")).toHaveLength(7);
  });
  it("shows nothing when no user is set", async () => {
    expect(await app.select().from(component)).toEqual([]);
  });
  it("shows nothing to an unknown user", async () => {
    expect(await list("nobody")).toEqual([]);
  });
  it("forgets the user when the transaction ends", async () => {
    await list("editor-1");
    expect(await app.select().from(component)).toEqual([]);
  });
});

describe("writing", () => {
  it("stops a viewer from adding a component", async () => {
    const error = await asUserOn(app, "viewer-1", (tx) => tx.insert(component).values({ ...draft, createdBy: "viewer-1" })).catch((e) => e);
    expect(code(error)).toBe(PERMISSION_DENIED);
  });
  it("stops a viewer from changing or deleting a component they can see", async () => {
    const changed = await asUserOn(app, "viewer-1", (tx) => tx.update(component).set({ name: "Changed" }).where(eq(component.partNumber, "SEN-1001")).returning());
    const deleted = await asUserOn(app, "viewer-1", (tx) => tx.delete(component).where(eq(component.partNumber, "SEN-1001")).returning());
    expect([changed, deleted]).toEqual([[], []]);
  });
  it("lets an editor add, change and publish a component", async () => {
    await asUserOn(app, "editor-1", (tx) => tx.insert(component).values({ ...draft, createdBy: "editor-1" }));
    const [row] = await asUserOn(app, "editor-2", (tx) => tx.update(component).set({ status: "published" }).where(eq(component.partNumber, "NEW-1")).returning());
    expect(row).toMatchObject({ status: "published", createdBy: "editor-1" });
  });
  it("stops an editor from adding a component in someone else's name", async () => {
    const error = await asUserOn(app, "editor-1", (tx) => tx.insert(component).values({ ...draft, createdBy: "editor-2" })).catch((e) => e);
    expect(code(error)).toBe(PERMISSION_DENIED);
  });
  it("stops an editor from rewriting who created a component", async () => {
    const error = await asUserOn(app, "editor-2", (tx) => tx.update(component).set({ createdBy: "editor-2" }).where(eq(component.partNumber, "SEN-1001"))).catch((e) => e);
    expect(code(error)).toBe(PERMISSION_DENIED);
  });
  it("lets an editor delete drafts, but not published components", async () => {
    await asUserOn(app, "editor-1", (tx) => tx.insert(component).values({ ...draft, createdBy: "editor-1" }));
    const deleted = await asUserOn(app, "editor-1", (tx) => tx.delete(component).where(sql`part_number in ('NEW-1', 'SEN-1001')`).returning({ part: component.partNumber }));
    expect(deleted).toEqual([{ part: "NEW-1" }]);
  });
});

describe("roles", () => {
  it("applies a changed role at once", async () => {
    await admin.update(user).set({ role: "viewer" }).where(eq(user.id, "editor-2"));
    try {
      expect(await list("editor-2")).toHaveLength(5);
    } finally {
      await admin.update(user).set({ role: "editor" }).where(eq(user.id, "editor-2"));
    }
  });
  it("keeps users, sessions and passwords out of the app's reach", async () => {
    const error = await asUserOn(app, "editor-1", (tx) => tx.select().from(user)).catch((e) => e);
    expect(code(error)).toBe(PERMISSION_DENIED);
  });
});

describe("search", () => {
  const search = (id: string, pattern: string) =>
    asUserOn(app, id, (tx) => tx.select().from(component).where(sql`${component.id} in (select app.search_component_ids(${pattern}))`));

  it("finds parts of the part number, name and description in any case", async () => {
    for (const pattern of ["%sen-1001%", "%TEMPERATURE%", "%−40 to 125%"]) {
      expect((await search("viewer-1", pattern)).map((c) => c.partNumber)).toEqual(["SEN-1001"]);
    }
  });
  it("still hides drafts from a viewer, although the function itself sees every row", async () => {
    expect(await search("viewer-1", "%Light sensor%")).toEqual([]);
    expect(await search("editor-1", "%Light sensor%")).toHaveLength(1);
  });
  it("finds nothing when no user is set", async () => {
    expect(await app.select().from(component).where(sql`id in (select app.search_component_ids('%sensor%'))`)).toEqual([]);
  });
});
