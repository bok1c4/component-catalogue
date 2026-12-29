import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { authDb } from "@/db/client";

export const auth = betterAuth({
  database: drizzleAdapter(authDb, { provider: "pg" }),
  emailAndPassword: { enabled: true, disableSignUp: true },
  // The app has no account pages, so the endpoints behind them are off. On a
  // public demo, where everyone knows the password, they would let one visitor
  // rename the shared account, lock the others out or see their sessions.
  disabledPaths: [
    "/update-user", "/change-password", "/change-email", "/delete-user", "/delete-user/callback",
    "/request-password-reset", "/reset-password", "/send-verification-email", "/link-social", "/unlink-account",
    "/list-sessions", "/revoke-session", "/revoke-sessions", "/revoke-other-sessions", "/update-session",
  ],
  // Kept in the database, so the limit holds across every copy of the app.
  rateLimit: { storage: "database" },
  // The app does not use a visitor's address or browser, so it does not keep them.
  databaseHooks: { session: { create: { before: async (session) => ({ data: { ...session, ipAddress: null, userAgent: null } }) } } },
  user: {
    additionalFields: {
      // input: false: nobody can set their own role through the auth API.
      role: { type: ["viewer", "editor"], required: true, defaultValue: "viewer", input: false },
    },
  },
  plugins: [nextCookies()], // must stay last
});

/** The signed-in user, or a redirect to the sign-in page. Looked up once per request. */
/**
 * Signs in from a server action, through the same door as a request from
 * outside. A direct call to auth.api would skip the limit on attempts.
 */
export async function signInCounted(email: string, password: string): Promise<"ok" | "refused" | "too many"> {
  const url = new URL("/api/auth/sign-in/email", process.env.BETTER_AUTH_URL);
  const address = (await headers()).get("x-forwarded-for");
  const response = await auth.handler(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", origin: url.origin, ...(address ? { "x-forwarded-for": address } : {}) },
      body: JSON.stringify({ email, password }),
    }),
  );
  if (response.status === 429) return "too many";
  if (!response.ok) return "refused";
  const jar = await cookies();
  parseSetCookieHeader(response.headers.get("set-cookie") ?? "").forEach((cookie, name) => jar.set(name, cookie.value, toCookieOptions(cookie)));
  return "ok";
}

export const requireUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  return session.user;
});
