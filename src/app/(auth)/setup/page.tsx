import { redirect } from "next/navigation";
import { hasAnyUser } from "@/lib/auth";
import { SetupForm } from "../auth-forms";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (await hasAnyUser()) redirect("/login");
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-7 shadow-sm">
        <h1 className="text-lg font-semibold">First-run setup</h1>
        <p className="mb-6 mt-1 text-sm text-muted">Creates the single owner account and pre-fills your profile from the project brief. Everything pre-filled stays <strong>unverified</strong> until you confirm it.</p>
        <SetupForm />
      </div>
    </div>
  );
}
