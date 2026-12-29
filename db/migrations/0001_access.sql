-- What each login may touch at all. Row Level Security then decides which rows.
GRANT USAGE ON SCHEMA auth TO auth_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO auth_service;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON component TO app_user;--> statement-breakpoint
-- Only these columns can be changed: the ID and the author stay as they were.
GRANT UPDATE (part_number, name, category, description, supply_voltage, max_current_ma, status, updated_at) ON component TO app_user;--> statement-breakpoint

CREATE SCHEMA app;--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO app_user;--> statement-breakpoint

-- The signed-in user of this transaction, or NULL. After a transaction ends,
-- PostgreSQL leaves the setting as an empty string, which also means nobody.
CREATE FUNCTION app.current_user_id() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;--> statement-breakpoint

-- That user's role, read from the user table on every query, so a changed role
-- applies at once. app_user cannot read the table itself. SECURITY DEFINER lets
-- this one function do it, and the empty search_path stops anyone from placing
-- a table of the same name in its way.
CREATE FUNCTION app.current_user_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT role::text FROM auth."user" WHERE id = app.current_user_id() $$;--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION app.current_user_id(), app.current_user_role() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_user_id(), app.current_user_role() TO app_user;
