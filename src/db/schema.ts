import { sql } from "drizzle-orm";
import { index, integer, numeric, pgEnum, pgPolicy, pgRole, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const componentCategory = pgEnum("component_category", ["sensor", "converter", "connector", "microcontroller"]);
export const componentStatus = pgEnum("component_status", ["draft", "published"]);

// Created in db/init/roles.sql, so Drizzle must not try to create it.
const appUser = pgRole("app_user").existing();

// `(select …)` makes PostgreSQL look the role up once per query, not per row.
const role = sql`(select app.current_user_role())`;
const isEditor = sql`${role} = 'editor'`;

export const component = pgTable(
  "component",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partNumber: text("part_number").notNull().unique(),
    name: text("name").notNull(),
    category: componentCategory("category").notNull(),
    description: text("description").notNull().default(""),
    supplyVoltage: numeric("supply_voltage", { precision: 6, scale: 2, mode: "number" }).notNull(),
    maxCurrentMa: integer("max_current_ma").notNull(),
    status: componentStatus("status").notNull().default("draft"),
    createdBy: text("created_by").notNull().references(() => user.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    // For app.search_component_ids. They help from three characters up.
    index("component_part_number_trgm").using("gin", t.partNumber.op("gin_trgm_ops")),
    index("component_name_trgm").using("gin", t.name.op("gin_trgm_ops")),
    index("component_description_trgm").using("gin", t.description.op("gin_trgm_ops")),

    // Any policy also turns Row Level Security on for the table. From then on,
    // whatever no policy allows is refused.
    pgPolicy("viewers read published components", { for: "select", to: appUser, using: sql`status = 'published' and ${role} = 'viewer'` }),
    pgPolicy("editors read all components", { for: "select", to: appUser, using: isEditor }),
    pgPolicy("editors add components in their own name", { for: "insert", to: appUser, withCheck: sql`${isEditor} and created_by = app.current_user_id()` }),
    pgPolicy("editors change components", { for: "update", to: appUser, using: isEditor, withCheck: isEditor }),
    pgPolicy("editors delete drafts", { for: "delete", to: appUser, using: sql`${isEditor} and status = 'draft'` }),
  ],
);

export type Component = typeof component.$inferSelect;
