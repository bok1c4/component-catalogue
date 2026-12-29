"use client";

import { useActionState } from "react";
import { signIn } from "../actions";

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="space-y-4">
      <label className="block space-y-1"><span>Email</span><input className="field" name="email" type="email" autoComplete="username" required /></label>
      <label className="block space-y-1"><span>Password</span><input className="field" name="password" type="password" autoComplete="current-password" required /></label>
      <p role="alert" className="text-red-800">{state.message}</p>
      <button className="button-main" disabled={pending}>Sign in</button>
    </form>
  );
}
