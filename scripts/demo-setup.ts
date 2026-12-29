import pg from "pg";
import { pathToFileURL } from "node:url";

// What a public demo adds to the database, on top of the migrations. It is kept
// out of the migrations on purpose: a real installation must not contain a
// function that deletes the catalogue.
//
// Run once as the owner, after the migrations and the demo data:
//   ADMIN_DATABASE_URL=… npx tsx scripts/demo-setup.ts
const sql = `
  DROP POLICY IF EXISTS "demo: at most 200 components" ON public.component;
  DROP SCHEMA IF EXISTS demo CASCADE;
  CREATE SCHEMA demo;
  GRANT USAGE ON SCHEMA demo TO app_user;

  -- The catalogue as it is now: what every reset returns to.
  CREATE TABLE demo.seed_component AS SELECT * FROM public.component;
  CREATE TABLE demo.state (only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row), reset_at timestamptz NOT NULL DEFAULT now());
  INSERT INTO demo.state DEFAULT VALUES;

  -- Called when a visitor enters the demo. The app's login may run it, but
  -- cannot choose when a reset is due: it has no rights on demo.state.
  CREATE FUNCTION demo.reset_if_due() RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
  BEGIN
    -- Two visitors at the same moment: one resets, the other skips.
    PERFORM 1 FROM demo.state WHERE reset_at < now() - interval '30 minutes' FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN false; END IF;
    DELETE FROM public.component;
    INSERT INTO public.component SELECT * FROM demo.seed_component;
    DELETE FROM auth.session WHERE expires_at < now();
    DELETE FROM auth.rate_limit;
    UPDATE demo.state SET reset_at = now();
    RETURN true;
  END $$;
  REVOKE EXECUTE ON FUNCTION demo.reset_if_due() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION demo.reset_if_due() TO app_user;

  -- A policy cannot count the rows of its own table, so a function does it.
  CREATE FUNCTION demo.component_count() RETURNS bigint
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT count(*) FROM public.component $$;
  REVOKE EXECUTE ON FUNCTION demo.component_count() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION demo.component_count() TO app_user;

  -- RESTRICTIVE: it narrows what the other policies allow, for everyone.
  CREATE POLICY "demo: at most 200 components" ON public.component AS RESTRICTIVE FOR INSERT TO app_user
    WITH CHECK ((SELECT demo.component_count()) < 200);
`;

export async function demoSetup(adminUrl: string) {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(`BEGIN; ${sql} COMMIT;`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await demoSetup(process.env.ADMIN_DATABASE_URL!);
  console.log("Demo reset and limit installed.");
}
