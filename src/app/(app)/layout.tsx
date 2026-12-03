import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications, profileItems, proposedChanges } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Sidebar } from "@/components/sidebar";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [[{ unread }], [{ pc }], [{ pi }]] = await Promise.all([
    db.select({ unread: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, user.id), eq(notifications.read, false))),
    db.select({ pc: sql<number>`count(*)::int` }).from(proposedChanges).where(and(eq(proposedChanges.userId, user.id), eq(proposedChanges.status, "PENDING"))),
    db.select({ pi: sql<number>`count(*)::int` }).from(profileItems).where(and(eq(profileItems.userId, user.id), eq(profileItems.status, "PENDING"))),
  ]);
  return (
    <div className="flex min-h-screen">
      <Sidebar unread={unread} pending={pc + pi} name={user.name ?? user.email} />
      <main className="min-w-0 flex-1 px-8 py-7"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  );
}
