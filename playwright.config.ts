import { defineConfig } from "@playwright/test";

// A production build on its own port, against its own freshly seeded database.
const at = (login: string) => `postgres://${login}:${login}@127.0.0.1:5440/catalogue_e2e`;

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  use: { baseURL: "http://localhost:3101", channel: "chrome", trace: "retain-on-failure" },
  webServer: {
    command: "npx tsx scripts/reset-db.ts && npx next build && npx next start -p 3101",
    url: "http://localhost:3101/sign-in",
    timeout: 90_000,
    env: {
      ADMIN_DATABASE_URL: at("postgres"),
      APP_DATABASE_URL: at("app_user"),
      AUTH_DATABASE_URL: at("auth_service"),
      BETTER_AUTH_URL: "http://localhost:3101",
      BETTER_AUTH_SECRET: "only-for-local-browser-tests-0123456789",
    },
  },
});
