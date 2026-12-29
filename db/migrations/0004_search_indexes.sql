CREATE INDEX "component_part_number_trgm" ON "component" USING gin ("part_number" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "component_name_trgm" ON "component" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "component_description_trgm" ON "component" USING gin ("description" gin_trgm_ops);