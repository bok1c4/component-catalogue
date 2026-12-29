import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { resetDatabase } from "../scripts/reset-db";
import { asUserOn } from "../src/db/as-user";
import { component } from "../src/db/schema";
import { filterSchema, findPage, PAGE_SIZE } from "../src/lib/find-page";

const at = (login: string) => `postgres://${login}:${login}@127.0.0.1:5440/catalogue_pages`;
let pool: pg.Pool;
let app: ReturnType<typeof drizzle>;
const page = (userId: string, query: Record<string, string>) => asUserOn(app, userId, (tx) => findPage(tx, filterSchema.parse(query)));

beforeAll(async () => {
  await resetDatabase(at("postgres"));
  const owner = new pg.Pool({ connectionString: at("postgres") });
  // 120 extra parts, every tenth one a draft: 108 published.
  await drizzle(owner).insert(component).values(
    Array.from({ length: 120 }, (_, i) => ({
      partNumber: `GEN-${String(i).padStart(4, "0")}`, name: `Generated ${i}`, category: "sensor" as const, supplyVoltage: 5, maxCurrentMa: 1,
      status: i % 10 === 0 ? ("draft" as const) : ("published" as const), createdBy: "editor-1",
    })),
  );
  await owner.end();
  pool = new pg.Pool({ connectionString: at("app_user") });
  app = drizzle(pool);
}, 30_000);
afterAll(() => pool?.end());

it("walks through every visible component once, in order, and then stops", async () => {
  const seen: string[] = [];
  let after: string | undefined;
  let pages = 0;
  do {
    const result = await page("viewer-1", after ? { after } : {});
    expect(result.rows.length).toBeLessThanOrEqual(PAGE_SIZE);
    seen.push(...result.rows.map((r) => r.partNumber));
    after = result.next;
    pages++;
  } while (after);
  expect(pages).toBe(3);
  expect(seen).toHaveLength(108 + 5);
  expect(seen).toEqual([...new Set(seen)].sort());
});

it("combines search, filters and pages", async () => {
  const first = await page("editor-1", { q: "generated", category: "sensor" });
  expect(first.rows).toHaveLength(PAGE_SIZE);
  const second = await page("editor-1", { q: "generated", category: "sensor", after: first.next! });
  expect(second.rows[0]!.partNumber > first.rows.at(-1)!.partNumber).toBe(true);
  expect((await page("viewer-1", { q: "generated", status: "draft" })).rows).toEqual([]);
});

it("treats % and _ in a search as ordinary characters", async () => {
  expect((await page("viewer-1", { q: "%" })).rows).toEqual([]);
  expect((await page("viewer-1", { q: "GEN_00" })).rows).toEqual([]);
});
