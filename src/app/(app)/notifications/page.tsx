import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Badge, Button, Empty, PageHeader, fmtDate, nice } from "@/components/ui";
import { markAllRead, markRead } from "../actions/work";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const u = await requireUser();
  const list = await db.select().from(notifications).where(eq(notifications.userId, u.id)).orderBy(desc(notifications.createdAt)).limit(200);
  return (
    <>
      <PageHeader title="Notifications" actions={<form action={markAllRead}><Button variant="secondary">Mark all read</Button></form>} />
      {list.length ? (
        <div className="divide-y divide-line rounded-xl border border-line bg-white">
          {list.map((n) => (
            <div key={n.id} className={`flex items-start gap-3 p-4 ${n.read ? "opacity-60" : ""}`}>
              <Badge tone={n.type === "DEADLINE" ? "red" : n.type.includes("OPPORTUNITY") || n.type === "SCHOLARSHIP_OPEN" ? "green" : "blue"}>{nice(n.type)}</Badge>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{n.link ? <Link href={n.link} className="hover:underline">{n.title}</Link> : n.title}</div>
                {n.body && <div className="text-xs text-muted">{n.body}</div>}
                <div className="mt-0.5 text-[11px] text-muted">{fmtDate(n.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{n.emailedAt && " · emailed"}</div>
              </div>
              {!n.read && <form action={markRead.bind(null, n.id)}><button className="text-xs text-brand">Mark read</button></form>}
            </div>
          ))}
        </div>
      ) : <Empty>No notifications yet.</Empty>}
    </>
  );
}
