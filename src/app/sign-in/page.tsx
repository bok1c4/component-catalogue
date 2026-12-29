import type { Metadata } from "next";
import { DEMO } from "@/lib/demo";
import { signInDemo } from "../actions";
import { SignInForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ wait?: string }> }) {
  const { wait } = await searchParams;
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-2xl font-semibold">Sign in</h1>
      {DEMO && (
        <div className="mb-8 space-y-3 rounded border border-line bg-white p-4">
          <p>Try the demo. A viewer sees published components. An editor also sees drafts and can add and change components.</p>
          <div className="flex flex-wrap gap-3">
            <form action={signInDemo.bind(null, "viewer")}><button className="button-main">Enter as a viewer</button></form>
            <form action={signInDemo.bind(null, "editor")}><button className="button">Enter as an editor</button></form>
          </div>
          {wait && <p role="alert" className="text-red-800">Too many attempts. Wait a few seconds and try again.</p>}
        </div>
      )}
      <SignInForm />
    </div>
  );
}
