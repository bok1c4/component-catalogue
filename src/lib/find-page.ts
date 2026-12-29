import { and, asc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../db/as-user";
import { component, componentCategory, componentStatus } from "../db/schema";

export const PAGE_SIZE = 50;

const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);
const text = z.preprocess(first, z.string().trim().max(100));
export const filterSchema = z.object({
  q: text.catch(""),
  category: z.preprocess(first, z.enum(componentCategory.enumValues)).optional().catch(undefined),
  status: z.preprocess(first, z.enum(componentStatus.enumValues)).optional().catch(undefined),
  after: text.optional().catch(undefined),
});
export type Filters = z.infer<typeof filterSchema>;

/**
 * One page, ordered by part number. `next` is where the following page starts.
 *
 * It continues after the last part number instead of skipping rows with OFFSET,
 * so a late page costs the same as the first one, and a part added meanwhile
 * does not shift the pages.
 */
export async function findPage(tx: Tx, { q, category, status, after }: Filters) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await tx
    .select()
    .from(component)
    .where(
      and(
        q ? sql`${component.id} in (select app.search_component_ids(${pattern}))` : undefined,
        category ? eq(component.category, category) : undefined,
        status ? eq(component.status, status) : undefined,
        after ? gt(component.partNumber, after) : undefined,
      ),
    )
    .orderBy(asc(component.partNumber))
    .limit(PAGE_SIZE + 1); // one more, to know whether another page follows
  const page = rows.slice(0, PAGE_SIZE);
  return { rows: page, next: rows.length > PAGE_SIZE ? page.at(-1)!.partNumber : undefined };
}
