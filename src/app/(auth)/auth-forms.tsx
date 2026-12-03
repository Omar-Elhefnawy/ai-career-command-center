"use client";
import { useActionState } from "react";
import { login, setup } from "./actions";
import { Button, Field, Input } from "@/components/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
      <Field label="Password"><Input name="password" type="password" required autoComplete="current-password" /></Field>
      {state?.error && <p className="text-sm text-rose-600">{state.error}</p>}
      <Button className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}

export function SetupForm() {
  const [state, action, pending] = useActionState(setup, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="Your name"><Input name="name" required /></Field>
      <Field label="Email"><Input name="email" type="email" required /></Field>
      <Field label="Password" hint="min. 10 characters"><Input name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="importChat" defaultChecked className="mt-1" /> <span>Import records from earlier conversations (NTI, BEDO, CURT, vending machine, STM32 curriculum, EPFL E3) — <em>as unverified</em></span></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="samples" defaultChecked className="mt-1" /> <span>Add sample data (clearly labelled [SAMPLE], removable in Settings)</span></label>
      {state?.error && <p className="text-sm text-rose-600">{state.error}</p>}
      <Button className="w-full" disabled={pending}>{pending ? "Setting up…" : "Create account & load my profile"}</Button>
    </form>
  );
}
