import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { authDb } from "@/db/client";

export const auth = betterAuth({
  database: drizzleAdapter(authDb, { provider: "pg" }),
  emailAndPassword: { enabled: true, disableSignUp: true },
  user: {
    additionalFields: {
      // input: false: nobody can set their own role through the auth API.
      role: { type: ["viewer", "editor"], required: true, defaultValue: "viewer", input: false },
    },
  },
  plugins: [nextCookies()], // must stay last
});

/** The signed-in user, or a redirect to the sign-in page. Looked up once per request. */
export const requireUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in");
  return session.user;
});
