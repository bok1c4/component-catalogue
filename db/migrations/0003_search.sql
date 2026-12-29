CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint

-- Why this is a function and not a plain ILIKE in the query:
-- PostgreSQL must apply the policies before it runs anything that could reveal
-- a hidden row, for example through an error message. ILIKE is not marked as
-- safe ("leakproof"), so under Row Level Security a search cannot use the
-- trigram indexes and reads the whole table.
--
-- This function runs as the owner, so it can use the indexes. It returns IDs
-- only. The query around it reads the rows as app_user, and the policies remove
-- those the user may not see. The cost: SQL running as app_user could learn that
-- a hidden row matches, but not what is in it.
CREATE FUNCTION app.search_component_ids(pattern text) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT id FROM public.component
  WHERE part_number ILIKE pattern OR name ILIKE pattern OR description ILIKE pattern
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app.search_component_ids(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.search_component_ids(text) TO app_user;
