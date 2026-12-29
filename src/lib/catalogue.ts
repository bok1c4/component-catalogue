import "server-only";
import { asc, inArray } from "drizzle-orm";
import { z } from "zod";
import { asUser } from "@/db/client";
import { component } from "@/db/schema";
import { findPage, type Filters } from "./find-page";

// These queries do not mention roles. The database returns only the rows the
// user may see, so a forgotten check here cannot show a draft to a viewer.

export const listComponents = (userId: string, filters: Filters) => asUser(userId, (tx) => findPage(tx, filters));

const ids = z.array(z.uuid()).min(1).max(20);

export async function getComponents(userId: string, wanted: string[]) {
  const parsed = ids.safeParse(wanted);
  if (!parsed.success) return [];
  return asUser(userId, (tx) => tx.select().from(component).where(inArray(component.id, parsed.data)).orderBy(asc(component.partNumber)));
}
