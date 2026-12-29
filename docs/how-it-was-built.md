# How this prototype was built

This is the order the work was done in, what each step showed, and how the public demo is hosted. The numbers and decisions themselves are in the [README](../README.md); this file is the path to them.

The code was written with Claude Code, an AI coding agent. The method below is what kept the result checkable: a test before each rule, a measurement before each claim, and a label on everything that was only designed.

## The order of work

| Step | What was done | What it showed |
| --- | --- | --- |
| 1 | Tests for the access rules, through the app's own database login, before any policy existed | 8 of 13 failed. Each failure was a rule the database did not yet enforce. |
| 2 | Policies in the Drizzle schema, column grants, one transaction per user | 13 of 13 passed. The queries in `src/lib/` never mention a role. |
| 3 | The app: list, search, compare, add, edit, publish, delete a draft. Browser tests for both roles, with accessibility checks | A viewer who opens a draft by its address, or submits the editor's form, is refused by the database. |
| 4 | 100,000 generated components and `EXPLAIN` on every query | Row Level Security had switched off the search index: 0.5 ms became 71 ms. |
| 5 | A search function that returns IDs, with the policies still applied to the outer query | Under 1 ms again. Three tests pin that it cannot show a hidden row. |
| 6 | Pages by "after the last part number" instead of the whole list | The first version sent 137 MB for 100,000 components. A page now takes about 1 ms at any depth. |
| 7 | One image for the app and its migrations; two copies behind a round-robin proxy | All browser tests passed across two copies. A form opened on the old version saved on the new one only when both shared the encryption key. |
| 8 | The public demo on Vercel and Neon | Three things that only a real host shows. They are listed below. |

Steps 1 to 3 are the example. Steps 4 to 7 came from asking what breaks first when the data and the number of servers grow. Step 8 came from wanting a link that someone can open without installing anything.

## The public demo

https://component-catalogue.vercel.app

```mermaid
flowchart LR
  visitor["Visitor"] --> app["Next.js on Vercel<br/>Frankfurt"]
  app -- "app_user<br/>no rights to bypass policies" --> pooler["Neon pooler<br/>PgBouncer, transaction mode"]
  app -- "auth_service<br/>accounts and sessions only" --> pooler
  pooler --> db[("PostgreSQL 18 on Neon<br/>Frankfurt")]
  owner["Owner login<br/>migrations, from a developer's machine"] -. "direct, never in production" .-> db
```

### What a public demo needed that the local example did not

Everyone knows the demo's password, and anyone can be an editor. So the demo is the example plus a lock:

- **Two buttons** on the sign-in page, one per role. They are shown only when `DEMO_MODE=1`.
- **No account pages, so no account endpoints.** Better Auth serves endpoints to change a name, a password or an email address, and to end other people's sessions. With a shared account, one visitor could have locked out all the others. They are switched off (`disabledPaths` in `src/lib/auth.ts`), and a browser test checks seven of them.
- **The catalogue returns to its starting state.** When a visitor enters and the last reset is older than 30 minutes, a database function puts the seven components back. The app's login may call the function but cannot choose when a reset is due.
- **At most 200 components.** A restrictive policy, so the limit is the database's, like every other rule here.
- **No visitor data is kept.** Sessions are stored without the address and browser of the visitor.
- **The reset and the limit are not migrations.** They are installed by `scripts/demo-setup.ts`, so a real installation never contains a function that deletes the catalogue.

### What only a real host showed

**The login a hosted database gives you bypasses Row Level Security.** The connection string that the Neon integration adds to a project belongs to the database owner, and that role has `BYPASSRLS`. An app that used it would pass every test in a browser and enforce nothing. Here the owner's connection string exists only in the project's development settings. Production holds two other logins, created by `scripts/create-logins.ts`, and neither can bypass a policy.

**Connection pooling and Row Level Security work together here.** This was a design claim until the demo. Measured through Neon's pooled address: 40 client connections were served by 11 database connections, and each client was moved between them. Through that pooler, `scripts/check-pooling.ts` ran 600 transactions, 20 at a time, as a viewer, an editor and an unknown user. Every one saw exactly its own rows: 5, 7 and 0. A query outside a transaction saw 0. It works because the user is set inside each transaction and is gone when the transaction ends.

**The sign-in form skipped the limit on attempts.** Better Auth counts sign-in attempts on its HTTP endpoint. The form called its server-side function directly, which is not counted. On the hosted demo, the endpoint stopped answering after three attempts within ten seconds, and the form accepted six wrong passwords in a row. The form now goes through the same door as a request from outside (`signInCounted` in `src/lib/auth.ts`), and a browser test checks that the fourth attempt within ten seconds is refused. The counter is in the database, so it holds across copies of the app.

### Setting it up again

```bash
vercel link
vercel install neon --name component-catalogue-demo --billing-plan free_v3 --meta region=fra1 -e development
vercel env pull .env.neon --environment development    # the owner's connection string; keep it out of production

# With ADMIN_DATABASE_URL set to the owner's direct (not pooled) connection string:
APP_DB_PASSWORD=… AUTH_DB_PASSWORD=… npx tsx scripts/create-logins.ts
npm run db:migrate
npm run db:seed
npx tsx scripts/demo-setup.ts

# With APP_DATABASE_URL set to app_user on the pooled address:
npx tsx scripts/check-pooling.ts

# Production settings: APP_DATABASE_URL and AUTH_DATABASE_URL (pooled), BETTER_AUTH_SECRET,
# BETTER_AUTH_URL (the public address), DEMO_MODE=1, DB_POOL_MAX=5
vercel deploy --prod
E2E_BASE_URL=https://component-catalogue.vercel.app npx playwright test --workers=1
```

`BETTER_AUTH_URL` must be the address visitors use. While it was not set, Better Auth refused every sign-in from a browser as coming from an unknown origin.

The browser tests change the catalogue. After a run against the hosted demo, the next reset puts it back.

## What the demo is not

- **Not the scaling setup from the README.** It is one small database and a host that scales the app by itself. The two-copy measurements, the image and the Kubernetes files are a different route to the same app.
- **Not load-tested.** Neon suspends an idle free database, so the first request after a quiet period is slower.
- **Not PostgreSQL 17.** The local database and CI use 17; Neon runs 18. The same migrations apply to both, and the browser tests pass against both.
- **Not a place for real data.** Anyone can read and change everything in it.
- **Sessions of visitors stay until they expire**, seven days after sign-in. A reset removes the expired ones.
