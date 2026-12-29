import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { asUserOn } from "../src/db/as-user";
import { findPage } from "../src/lib/find-page";
import { resetDatabase } from "./reset-db";

// Measures the catalogue's queries on a separate, generated database.
// Usage: npm run benchmark -- 100000
const count = Number(process.argv[2] ?? 100_000);
if (!Number.isInteger(count) || count < 1000 || count > 1_000_000) throw new Error("Give a number of components from 1000 to 1000000.");

const at = (login: string) => `postgres://${login}:${login}@127.0.0.1:5440/catalogue_bench`;
await resetDatabase(at("postgres"));
const ownerPool = new pg.Pool({ connectionString: at("postgres") });
const appPool = new pg.Pool({ connectionString: at("app_user") });
const owner = drizzle(ownerPool);
const app = drizzle(appPool);

await owner.execute(sql`
  insert into component (part_number, name, category, description, supply_voltage, max_current_ma, status, created_by)
  select 'GEN-' || lpad(g::text, 7, '0'), 'Part ' || md5(g::text), (enum_range(null::component_category))[1 + g % 4],
         'Generated component ' || g, 1 + g % 48, 1 + g % 3000, (case when g % 10 = 0 then 'draft' else 'published' end)::component_status, 'editor-1'
  from generate_series(1, ${sql.raw(String(count))}) g`);
await owner.execute(sql`vacuum analyze component`);

const RUNS = 30;
/** The median time in milliseconds, as the application sees it, after a few runs to warm up. */
async function median(run: () => Promise<unknown>) {
  const times: number[] = [];
  for (let i = 0; i < RUNS + 5; i++) {
    const start = performance.now();
    await run();
    if (i >= 5) times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[RUNS / 2]!;
}

const needle = "abc12";
const plain = sql`select * from component where part_number ilike ${`%${needle}%`} or name ilike ${`%${needle}%`} or description ilike ${`%${needle}%`} order by part_number limit 51`;
const late = `GEN-${String(Math.floor(count * 0.9)).padStart(7, "0")}`;
const none = { q: "", category: undefined, status: undefined, after: undefined };
const viewer = <T,>(run: Parameters<typeof asUserOn<T>>[2]) => asUserOn(app, "viewer-1", run);

const cases: [string, () => Promise<unknown>][] = [
  ["Search with ILIKE and an index, as the table owner (no RLS)", () => asUserOn(owner, "viewer-1", (tx) => tx.execute(plain))],
  ["The same search as a viewer (RLS)", () => viewer((tx) => tx.execute(plain))],
  ["Search through `app.search_component_ids` as a viewer (RLS)", () => viewer((tx) => findPage(tx, { ...none, q: needle }))],
  ["The same, when the text matches every component", () => viewer((tx) => findPage(tx, { ...none, q: "generated" }))],
  ["First page of the list", () => viewer((tx) => findPage(tx, none))],
  ["Page at 90% of the list, with OFFSET", () => viewer((tx) => tx.execute(sql`select * from component order by part_number limit 51 offset ${Math.floor(count * 0.8)}`))],
  ["Page at 90% of the list, continuing after the last part number", () => viewer((tx) => findPage(tx, { ...none, after: late }))],
];

console.log(`${count.toLocaleString("en")} components, median of ${RUNS} runs\n\n| Query | Time |\n| --- | ---: |`);
for (const [name, run] of cases) console.log(`| ${name} | ${(await median(run)).toFixed(1)} ms |`);

const plan = async (db: typeof app) => {
  const result = await asUserOn(db, "viewer-1", (tx) => tx.execute(sql`explain (costs off) ${plain}`));
  return result.rows.map((r) => String(r["QUERY PLAN"])).find((l) => l.includes("Scan"))!.replace("->", "").trim();
};
console.log(`\nPlan of the ILIKE search without RLS: ${await plan(owner)}\nPlan of the ILIKE search with RLS: ${await plan(app)}`);

await appPool.end();
await ownerPool.end();
const server = new pg.Client({ connectionString: at("postgres").replace("catalogue_bench", "postgres") });
await server.connect();
await server.query("drop database catalogue_bench with (force)");
await server.end();
