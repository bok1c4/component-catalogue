# Component catalogue

A small catalogue of technical components with two roles, built to answer one question: what does it take to let **PostgreSQL decide who sees and changes what**, and to keep that working as the data, the users and the number of servers grow?

Viewers see published components. Editors also see drafts, and can add, change and publish. The queries in `src/lib/` do not mention roles. If someone forgets a check in the application, a viewer still cannot get a draft.

**Live demo:** https://component-catalogue.vercel.app. Two buttons, no password. The data is invented and returns to its starting state every 30 minutes.

![The catalogue as an editor sees it](docs/catalogue.png)

Next.js 16 (App Router, Server Components, Server Actions) · React 19 · TypeScript · PostgreSQL 17 with Row Level Security · Drizzle ORM · Better Auth · Zod · Tailwind CSS 4 · Vitest · Playwright · Docker

**What this is:** a worked example with invented data. It has never served real users and has not been deployed to a cluster. The public demo runs on Vercel and Neon; [how it was built](docs/how-it-was-built.md) describes that, and the order the work was done in. To keep that visible, every claim below is marked:

- **Measured**: I ran it; the command is next to the number.
- **In the repo**: the code or configuration exists and is tested as described.
- **Design**: how I would do it, not yet done here.

## The finding that surprised me

Row Level Security silently switched off the search index.

| Search in 100,000 components | Time | Plan |
| --- | ---: | --- |
| `ILIKE` with a trigram index, no Row Level Security | 0.6 ms | uses the index |
| The same query and index, with Row Level Security | 72.2 ms | reads the whole table |
| Through a small function (this repo), with Row Level Security | 1.0 ms | uses the index |

**Measured** with `npm run benchmark` on one developer machine; times are medians of 30 runs and move a little from run to run.

The cause: PostgreSQL must apply the policies before it runs anything that could reveal a hidden row, for example through an error message. `ILIKE` is not marked as safe for that ("leakproof"), so the planner may not use its index first. Nothing warns you; the query is correct and only gets slower as the table grows.

The fix is in `db/migrations/0003_search.sql`: a function that runs as the table owner, uses the index and returns IDs only. The outer query still reads the rows as the restricted login, so the policies still remove drafts. A test checks exactly that. It has a cost and a limit, both under [Limits](#limits).

## Run it

You need Node.js 20.9 or newer, Docker, and Google Chrome for the browser tests.

```bash
npm install
cp .env.example .env     # then set BETTER_AUTH_SECRET
npm run db:up            # PostgreSQL in Docker, on port 5440
npm run db:reset         # migrations and demo data
npm run dev              # http://localhost:3100
```

The demo accounts and their password are in `scripts/seed-data.ts`. `DEMO_MODE=1` adds the public demo's sign-in buttons; it needs `scripts/demo-setup.ts` to have run once on the database.

```bash
npm test                 # the policies and the paging, against a real database
npm run e2e              # the whole app, in Chrome
npm run typecheck
npm run benchmark        # the numbers in this file, on 100,000 generated components
docker build -t component-catalogue .
```

## How it works

Three database logins, each with the least it needs:

```mermaid
flowchart LR
  browser([Browser])
  subgraph app["Next.js app, any number of copies"]
    auth["Better Auth<br/>who is this?"]
    pages["Pages and Server Actions<br/>check the input"]
  end
  subgraph db["PostgreSQL"]
    authschema[("auth schema<br/>users, sessions, passwords")]
    component[("component table<br/>Row Level Security")]
  end
  migrate["Migration job<br/>runs once per release"]

  browser -- "session cookie" --> auth
  browser -- "search, forms" --> pages
  auth -- "login: auth_service" --> authschema
  pages -- "login: app_user<br/>+ user ID per transaction" --> component
  component -. "policies read the role" .-> authschema
  migrate -- "login: owner of the tables" --> component
```

| Login | Used by | Can do |
| --- | --- | --- |
| owner | the migration job only | everything; Row Level Security does not apply to it |
| `app_user` | pages and Server Actions | read and write `component`, as far as the policies allow |
| `auth_service` | Better Auth | read and write the `auth` schema; cannot see components |

One request, step by step:

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant N as Next.js (any copy)
  participant A as Better Auth
  participant P as PostgreSQL
  B->>N: GET /?q=sensor, with the session cookie
  N->>A: who is this?
  A->>P: look up the session (as auth_service)
  P-->>A: user ID
  N->>P: BEGIN (as app_user)
  N->>P: set_config('app.user_id', ID, true)
  N->>P: SELECT … FROM component WHERE …
  Note over P: The policies look up this user's role<br/>and drop the rows it may not see.
  P-->>N: visible rows only
  N->>P: COMMIT
  Note over P: The user ID is gone. The connection<br/>goes back to the pool with no identity.
  N-->>B: HTML
```

What the policies in `src/db/schema.ts` allow:

| | Viewer | Editor | No user |
| --- | --- | --- | --- |
| Read published components | yes | yes | no |
| Read drafts | no | yes | no |
| Add a component | no | in their own name | no |
| Change a component | no | yes, except its author | no |
| Delete a component | no | drafts only | no |

**In the repo:** 16 tests in `tests/rls.test.ts` check this table through the app's own login, with no application code in between. Before the policies existed, 8 of the first 13 failed.

### Decisions

- **The app does not own its tables.** PostgreSQL does not apply Row Level Security to a table's owner or to a superuser by default. So the app logs in as `app_user`, and only migrations use the owner.
- **The user is set per transaction, not per connection.** Connections are reused. A setting that outlived its transaction would give the next request someone else's rights. A test with a single connection checks this.
- **The role comes from the database, not from the app.** `app.current_user_role()` reads it for each query, so a changed role applies at once, without a new sign-in.
- **Policies choose rows, grants choose columns.** `app_user` has no right to update `created_by`, so nobody can rewrite who added a component.
- **A refused update is not an error.** PostgreSQL raises an error for a refused insert, but a refused update or delete changes no rows. The Server Actions check for both.

## What breaks first

In the order I would expect to meet the problems as the catalogue grows.

### 1. A list without pages

**Measured:** before pages were added (commit `fa19e7f`), the catalogue page with 100,000 components was 137 MB of HTML and took 4.6 s.

**In the repo:** pages of 50 that continue after the last part number, instead of skipping rows with `OFFSET` (`src/lib/find-page.ts`).

| Page at 90% of 100,000 components | Time |
| --- | ---: |
| With `OFFSET` | 40.9 ms |
| Continuing after the last part number | 1.3 ms |

The first page takes 1.7 ms. A late page costs the same as the first one, and a component added while someone is reading does not shift their pages.

### 2. Search

See the table at the top. With 10,000 components the same effect is already there: 8.0 ms against 0.8 ms.

### 3. Database connections

Each copy of the app can open up to 20 connections: two logins × `DB_POOL_MAX` (default 10). This PostgreSQL allows 100 in total and keeps 3 for administrators (**measured**: `show max_connections`).

| Copies of the app | Connections at most | Fits in 97? |
| ---: | ---: | --- |
| 2 | 40 | yes |
| 4 | 80 | yes |
| 5 | 100 | no |

A rolling update runs one extra copy for a moment, so four copies is already the edge. **In the repo:** `DB_POOL_MAX` makes the pool size a setting.

Beyond that, PgBouncer in transaction mode between the app and PostgreSQL. Many setups with Row Level Security cannot use it, because they set the user with `SET` on the connection, and in transaction mode the next query may run on another connection. This app sets the user inside each transaction, so the two belong together.

**Measured**, on the public demo, whose database is reached through Neon's PgBouncer: 40 client connections were served by 11 database connections, and each client was moved between them. Through that pooler, 600 transactions, 20 at a time, ran as a viewer, an editor and an unknown user. Each saw exactly its own rows (5, 7 and 0), and a query outside a transaction saw 0 (`npx tsx scripts/check-pooling.ts`). Running PgBouncer myself, in the cluster, is still a design.

### 4. More than one copy of the app

A copy keeps nothing in memory that another copy needs: sessions are in PostgreSQL.

**Measured:** two containers of the same image behind a round-robin proxy, file system read-only, not running as root. The 10 browser tests the suite had then passed through the proxy, which split the requests evenly between the two copies. Each copy used about 100 MiB of memory afterwards.

One thing is not shared by default: Better Auth counts sign-in attempts in memory, so with *n* copies the limit is *n* times looser. **In the repo:** the counter is in the database. The sign-in form goes through the counted path too. At first it did not: a Server Action that calls Better Auth directly skips the limit, and the hosted demo accepted six wrong passwords in a row. A browser test now checks that the fourth attempt within ten seconds is refused.

### 5. More reads than one database can serve

**Design:** send catalogue reads to a standby. The policies work there too, because they are part of the schema. The price is the replication delay: an editor whose role was just removed could read drafts on the standby for that long. For a parts catalogue I would accept it for reads and keep all writes, and the role lookup of anything sensitive, on the primary.

## Hosting

```mermaid
flowchart TB
  user([Users]) --> ingress["Ingress, TLS"]
  subgraph cluster["Kubernetes"]
    ingress --> service["Service"]
    service --> a1["App copy 1"]
    service --> a2["App copy 2"]
    secret[/"Secret: two database logins,<br/>auth secret"/] -.-> a1
    secret -.-> a2
    job["Migration job"]
    adminsecret[/"Secret: owner login"/] -.-> job
  end
  subgraph data["PostgreSQL, managed or run by an operator"]
    pooler["PgBouncer, transaction mode<br/>(when copies outgrow the connection limit)"]
    primary[("Primary")]
    standby[("Standby")]
    backup[["Backups + WAL archive"]]
    pooler --> primary
    primary -- "replication" --> standby
    primary --> backup
  end
  a1 --> pooler
  a2 --> pooler
  job --> primary
```

**In the repo:**

- **One image, two commands** (`Dockerfile`): `node server.js` is the app, `node migrate.cjs` applies the migrations and exits. The app and its migrations therefore always come from the same commit. The image is 419 MB, most of it the Node.js base image; the app itself is 66 MB.
- **Health checks** (`src/app/api/health/route.ts`): `/api/health` says the process is up; `/api/health?ready` also asks the database. Kubernetes restarts a copy when the first fails, and only stops sending it traffic when the second fails. A database outage should not restart every copy.
- **Kubernetes files** in `deploy/`: two copies, one at a time replaced, never both taken away for maintenance, read-only file system, no root, memory limits. They follow the conventions of [my k3s cluster](https://github.com/bok1c4/portfolio-workspace/tree/main/platform/cluster), but they **have not been applied to a cluster**; they are checked only for valid YAML.
- **CI** (`.github/workflows/ci.yml`): type check, both test suites against a real PostgreSQL, and the image build, on every pull request. The token is read-only and no job holds a secret.

**Measured:** the migration command creates the schema in an empty database, does nothing when run a second time, and fails when given the app's login instead of the owner's.

**Design:**

- **PostgreSQL is not in `deploy/`.** I would use a managed database, or an operator such as CloudNativePG on Kubernetes, with a standby and continuous backup (base backups plus the write-ahead log), and I would rehearse a restore before relying on it. A backup is taken as the owner, so it contains the rows of every user: it needs the same protection as the database.
- **The three logins** are created once by whoever runs the database, with generated passwords. `db/init/roles.sql` is for the local database only. The owner's login goes to the migration job and nowhere else.

## A new version without downtime

```mermaid
flowchart TB
  pr["Pull request"] --> ci{"CI<br/>types, policy tests,<br/>browser tests, image build"}
  ci -- "fails" --> pr
  ci -- "passes, merged" --> image["Image tagged with the commit,<br/>its tag written to deploy/"]
  image --> migrate["1. Argo CD runs the migration job<br/>the new schema works with<br/>the old and the new app"]
  migrate -- "fails" --> stop(["Stop: the old app<br/>keeps running"])
  migrate -- "succeeds" --> roll["2. Rolling update<br/>a new copy becomes ready,<br/>then an old one stops"]
  roll --> done(["3. Browsers still on the<br/>old version reload"])
```

While a new version rolls out, a browser still shows a page from the old one. What happens when its form arrives at a new copy?

| A form opened on version 1 is submitted to | Result |
| --- | --- |
| another copy of version 1 | saved |
| version 2, built with the same key | saved |
| version 2, built with a different key | HTTP 409, "This page couldn't load", the input is lost |

**Measured** with three builds of this app behind the proxy. The log of the last case: `Failed to find Server Action … This request might be from an older or newer deployment.`

Next.js encrypts what a Server Action carries to the browser and back, here the ID of the component being edited, with a key that is new in every build unless you give it one. **In the repo:** the `Dockerfile` takes `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` as a build secret, and sets `DEPLOYMENT_VERSION`, which according to the Next.js documentation makes browsers on the old version reload on their next navigation. I measured the key, not the reload.

**Design**, the rules a migration has to follow for this to work:

- The migration runs first, while the old app is still serving. So every migration must work with the previous version of the app. Renaming a column takes two releases: add the new one and write to both, then remove the old one.
- A policy is part of the schema. A changed policy applies at once, also to the old copies. Tightening one is safe to ship ahead of the code. Loosening one that new code depends on has to ship before that code.
- If the migration fails, nothing else happens: the old version keeps running on the old schema.

## Bringing Row Level Security into an existing project

**Design:** the order I would follow, one table at a time.

1. **Find out who connects as what.** If the app connects as the owner of its tables or as a superuser, policies do nothing. Separate the logins first; that change alone is worth shipping.
2. **Write the tests before the policies.** For each table and role, a test through the app's login that describes what the application allows today. They fail until the policies exist, as they did here.
3. **Turn it on for one table, with policies that match the application's checks.** Keep the application's checks at first. For a while there are two layers, and the tests show where they disagree.
4. **Look for the ways around it.** Functions marked `SECURITY DEFINER`, views (they run with their owner's rights unless created with `security_invoker`, PostgreSQL 15 and newer), background jobs that have no user, and reports that read as the owner.
5. **Measure.** Compare `EXPLAIN` for the main queries before and after, with realistic row counts. The search above is the example of what to look for.
6. **Then remove the application's checks** where the database now enforces the rule, so there is one place to read it.

## Limits

- **Not deployed to a cluster.** The Kubernetes files, a PgBouncer of my own, the standby and the backups are designs. The image, two copies, the migration command and the version change are measured, on one machine. The public demo is a different route: Vercel runs the app and Neon the database.
- **The benchmark runs one query at a time.** It shows what each query costs, not how many users the app serves. I have not run a load test.
- **Search by fewer than three characters cannot use the index**, and a search that matches most of the catalogue is slower than no index at all: 247 ms when all 100,000 match, because the function returns every ID first.
- **The search function sees every row.** SQL running as `app_user` could use it to learn that some hidden component matches a text, though not what is in it. The app passes it only the user's search text.
- **Row Level Security does not protect against the server itself.** The app is trusted to pass the right user ID. Someone who controls the server or has its database password is past this line of defence.
- **Pages go forward only**, and there is no password reset and no history of changes.

## Where things are

```text
db/init/roles.sql          the three logins, for the local database
db/migrations/             tables, grants, policies, search function, indexes
src/db/schema.ts           tables and policies (Drizzle)
src/db/as-user.ts          one transaction as one user
src/lib/find-page.ts       search, filters and pages
src/app/actions.ts         Server Actions: session, input check, then the database decides
tests/                     policies and paging against a real PostgreSQL
e2e/                       both roles in a browser, with accessibility checks
scripts/benchmark.ts       the measurements in this file
scripts/check-pooling.ts   do identities stay apart on shared connections?
scripts/demo-setup.ts      what only the public demo has: the reset and the 200-component limit
docs/how-it-was-built.md   the order of work, and how the demo is hosted
deploy/                    Kubernetes files (design)
```

Built with the help of Claude Code. Every number above can be reproduced with the commands shown.
