# Component catalogue

A small example of Row Level Security in PostgreSQL with Drizzle ORM and Next.js. It is a catalogue of technical components with two roles. Viewers see published components. Editors also see drafts, and can add, change and publish components.

The point of the example: **the database decides who sees and changes what.** The queries in `src/lib/catalogue.ts` do not mention roles. If someone forgets a check in the application, a viewer still cannot get a draft.

All data is invented. This is an example, not a product in use.

Next.js 16 (App Router, Server Components, Server Actions) · React 19 · TypeScript · PostgreSQL 17 · Drizzle ORM · Better Auth · Zod · Tailwind CSS 4 · Vitest · Playwright

## Run it

You need Node.js 20.9 or newer, Docker, and Google Chrome for the browser tests.

```bash
npm install
cp .env.example .env     # then set BETTER_AUTH_SECRET
npm run db:up            # PostgreSQL in Docker, on port 5440
npm run db:reset         # migrations and demo data
npm run dev              # http://localhost:3100
```

The demo accounts and their password are in `scripts/seed-data.ts`.

```bash
npm test                 # the policies, against a real database
npm run e2e              # the whole app, in Chrome
npm run typecheck
```

## How it works

1. Better Auth checks the session cookie and gives the user's ID.
2. `asUser` (`src/db/as-user.ts`) opens a transaction and sets `app.user_id` for that transaction only.
3. The policies in `src/db/schema.ts` read the ID, look up the role and filter the rows.

| | Viewer | Editor | No user |
| --- | --- | --- | --- |
| Read published components | yes | yes | no |
| Read drafts | no | yes | no |
| Add a component | no | in their own name | no |
| Change a component | no | yes, except its author | no |
| Delete a component | no | drafts only | no |

## Decisions

- **The app does not own its tables.** PostgreSQL does not apply Row Level Security to a table's owner or to a superuser by default. So the app logs in as `app_user`, and only migrations use the owner.
- **The user is set per transaction, not per connection.** Connections are reused. A setting that outlived its transaction would give the next request someone else's rights. A test with a single connection checks this.
- **The role comes from the database, not from the app.** `app.current_user_role()` reads it for each query, so a changed role applies at once, without a new sign-in.
- **Better Auth has its own login and schema.** Catalogue code cannot read sessions or password hashes.
- **Policies choose rows, grants choose columns.** `app_user` has no right to update `created_by`, so nobody can rewrite who added a component.
- **A refused update is not an error.** PostgreSQL raises an error for a refused insert, but a refused update or delete changes no rows. The Server Actions check for both.

## Limits

- The app is trusted to pass the right user ID. Row Level Security protects against forgotten checks and wrong queries, not against someone who controls the server or has its database password.
- The passwords in `db/init/roles.sql` are for a local database only.
- There is no pagination, no password reset and no history of changes.
