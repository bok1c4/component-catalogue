import { defineConfig } from "@playwright/test";

// A production build on its own port, against its own freshly seeded database.
const at = (login: string) => `postgres://${login}:${login}@127.0.0.1:5440/catalogue_e2e`;

// E2E_BASE_URL runs the same tests against an app that is already running, for
// example several copies behind a load balancer. Its database must be freshly seeded.
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: { baseURL: external ?? "http://localhost:3101", channel: "chrome", trace: "retain-on-failure" },
  webServer: external ? undefined : {
    command: "npx tsx scripts/reset-db.ts && npx tsx scripts/demo-setup.ts && npx next build && npx next start -p 3101",
    url: "http://localhost:3101/sign-in",
    timeout: 90_000,
    env: {
      ADMIN_DATABASE_URL: at("postgres"),
      APP_DATABASE_URL: at("app_user"),
      AUTH_DATABASE_URL: at("auth_service"),
      BETTER_AUTH_URL: "http://localhost:3101",
      DEMO_MODE: "1",
      BETTER_AUTH_SECRET: "only-for-local-browser-tests-0123456789",
    },
  },
});
