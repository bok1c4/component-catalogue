"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { asUser, demoResetIfDue } from "@/db/client";
import { component, componentCategory, componentStatus } from "@/db/schema";
import { auth, requireUser, signInCounted } from "@/lib/auth";
import { DEMO } from "@/lib/demo";
import { demoPassword } from "../../scripts/seed-data";

export type FormState = { message?: string; fields?: Record<string, string[] | undefined> };

// A Server Action can be called by anyone with any arguments. So each action
// takes the user from the session, checks the input, and lets the database
// decide whether this user may do it.

const signInSchema = z.object({ email: z.email(), password: z.string().min(1) });

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const input = signInSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Enter your email address and password." };
  const result = await signInCounted(input.data.email, input.data.password);
  if (result === "too many") return { message: TOO_MANY };
  if (result === "refused") return { message: "The email address or password is not correct." };
  redirect("/");
}

/** Demo only: enters as one of the two demo accounts, without a password. */
export async function signInDemo(role: "viewer" | "editor") {
  if (!DEMO) return;
  const result = await signInCounted(role === "editor" ? "editor@example.com" : "viewer@example.com", demoPassword);
  if (result !== "ok") redirect("/sign-in?wait=1");
  await demoResetIfDue();
  redirect("/");
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

const componentSchema = z.object({
  partNumber: z.string().trim().regex(/^[A-Z]{3}-\d{4}$/, "Use three capital letters, a dash and four digits, for example SEN-1004."),
  name: z.string().trim().min(1, "Enter a name.").max(120),
  category: z.enum(componentCategory.enumValues),
  description: z.string().trim().max(2000),
  supplyVoltage: z.coerce.number("Enter a number.").positive("Enter a voltage above 0.").max(9999),
  maxCurrentMa: z.coerce.number("Enter a number.").int("Enter a whole number.").positive("Enter a current above 0.").max(1_000_000),
  status: z.enum(componentStatus.enumValues),
});

const postgresCode = (error: unknown) => (error as { cause?: { code?: string } }).cause?.code;
const TOO_MANY = "Too many attempts. Wait a few seconds and try again.";
const NOT_ALLOWED = "Your account is not allowed to do this." + (DEMO ? " The demo also takes at most 200 components." : "");

/** Adds a component, or changes the one whose ID is bound to the form. */
export async function saveComponent(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const input = componentSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Check the marked fields.", fields: z.flattenError(input.error).fieldErrors };
  if (id !== null && !z.uuid().safeParse(id).success) return { message: NOT_ALLOWED };
  try {
    const saved = await asUser(user.id, (tx) =>
      id === null
        ? tx.insert(component).values({ ...input.data, createdBy: user.id }).returning({ id: component.id })
        : tx.update(component).set(input.data).where(eq(component.id, id)).returning({ id: component.id }),
    );
    // An update the policies refuse is not an error: it changes no rows.
    if (saved.length === 0) return { message: NOT_ALLOWED };
  } catch (error) {
    if (postgresCode(error) === "42501") return { message: NOT_ALLOWED };
    if (postgresCode(error) === "23505") return { message: "Check the marked fields.", fields: { partNumber: ["This part number is already in the catalogue."] } };
    throw error;
  }
  revalidatePath("/");
  redirect("/");
}

export async function deleteDraft(id: string, _: FormState): Promise<FormState> {
  const user = await requireUser();
  if (!z.uuid().safeParse(id).success) return { message: NOT_ALLOWED };
  const deleted = await asUser(user.id, (tx) => tx.delete(component).where(eq(component.id, id)).returning({ id: component.id }));
  if (deleted.length === 0) return { message: "Only drafts can be deleted, and only by editors." };
  revalidatePath("/");
  redirect("/");
}
