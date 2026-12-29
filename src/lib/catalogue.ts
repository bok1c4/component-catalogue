import "server-only";
import { and, asc, eq, ilike, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { asUser } from "@/db/client";
import { component, componentCategory, componentStatus } from "@/db/schema";

// These queries do not mention roles. The database returns only the rows the
// user may see, so a forgotten check here cannot show a draft to a viewer.

const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);
export const filterSchema = z.object({
  q: z.preprocess(first, z.string().trim().max(100)).catch(""),
  category: z.preprocess(first, z.enum(componentCategory.enumValues)).optional().catch(undefined),
  status: z.preprocess(first, z.enum(componentStatus.enumValues)).optional().catch(undefined),
});
export type Filters = z.infer<typeof filterSchema>;

export function listComponents(userId: string, { q, category, status }: Filters) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return asUser(userId, (tx) =>
    tx
      .select()
      .from(component)
      .where(
        and(
          q ? or(ilike(component.name, pattern), ilike(component.partNumber, pattern), ilike(component.description, pattern)) : undefined,
          category ? eq(component.category, category) : undefined,
          status ? eq(component.status, status) : undefined,
        ),
      )
      .orderBy(asc(component.partNumber)),
  );
}

const ids = z.array(z.uuid());

export async function getComponents(userId: string, wanted: string[]) {
  const parsed = ids.safeParse(wanted);
  if (!parsed.success || parsed.data.length === 0) return [];
  return asUser(userId, (tx) => tx.select().from(component).where(inArray(component.id, parsed.data)).orderBy(asc(component.partNumber)));
}
