import { redirect } from "next/navigation";
import { hasAnyUser } from "@/lib/auth";
import { LoginForm } from "../auth-forms";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (!(await hasAnyUser())) redirect("/setup");
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-white p-7 shadow-sm">
        <h1 className="text-lg font-semibold">Career Command Center</h1>
        <p className="mb-6 mt-1 text-sm text-muted">Sign in to continue.</p>
        <LoginForm />
      </div>
    </div>
  );
}
