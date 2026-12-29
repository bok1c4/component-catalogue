import pg from "pg";

// Creates the app's two logins on a hosted database, or changes their passwords.
// Locally, db/init/roles.sql does this. Run as the owner:
//   ADMIN_DATABASE_URL=… APP_DB_PASSWORD=… AUTH_DB_PASSWORD=… npx tsx scripts/create-logins.ts
const logins = { app_user: process.env.APP_DB_PASSWORD, auth_service: process.env.AUTH_DB_PASSWORD };
const client = new pg.Client({ connectionString: process.env.ADMIN_DATABASE_URL });
await client.connect();
for (const [login, password] of Object.entries(logins)) {
  if (!password || password.length < 24) throw new Error(`Set a password of at least 24 characters for ${login}.`);
  const exists = (await client.query("select 1 from pg_roles where rolname = $1", [login])).rowCount;
  // A password cannot be a query parameter here, so PostgreSQL quotes it itself.
  const statement = await client.query("select format('%s ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE', $1::text, $2::text, $3::text) as text", [exists ? "ALTER" : "CREATE", login, password]);
  await client.query(statement.rows[0].text);
  console.log(`${login}: ${exists ? "password changed" : "created"}`);
}
await client.end();
