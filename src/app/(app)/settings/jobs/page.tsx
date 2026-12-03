import { desc } from "drizzle-orm";
import { db } from "@/db";
import { appLogs, jobRuns } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Badge, Card, PageHeader, fmtDate } from "@/components/ui";

export const dynamic = "force-dynamic";
const tone = { QUEUED: "gray", RUNNING: "blue", SUCCEEDED: "green", FAILED: "amber", DEAD: "red" } as const;

export default async function JobsPage() {
  await requireUser();
  const [jobs, logs] = await Promise.all([db.select().from(jobRuns).orderBy(desc(jobRuns.createdAt)).limit(80), db.select().from(appLogs).orderBy(desc(appLogs.createdAt)).limit(60)]);
  const t = (d: Date | null) => fmtDate(d, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <>
      <PageHeader title="Background jobs & logs" subtitle="Real job runs from the worker: scheduled scans, rescoring, reminders, reports. Failed jobs retry with exponential backoff (2, 4, 8 min…) and become DEAD after max attempts." />
      <Card title="Job runs" className="mb-5">
        <table className="w-full text-xs">
          <thead><tr className="text-left text-muted"><th className="py-1">Created</th><th>Type</th><th>Status</th><th>Attempts</th><th>Result / error</th></tr></thead>
          <tbody>{jobs.map((j) => (
            <tr key={j.id} className="border-t border-line align-top">
              <td className="whitespace-nowrap py-1.5 pr-2">{t(j.createdAt)}</td>
              <td className="pr-2 font-medium">{j.type}</td>
              <td className="pr-2"><Badge tone={tone[j.status]}>{j.status}</Badge></td>
              <td className="pr-2">{j.attempts}/{j.maxAttempts}</td>
              <td className="max-w-xl"><details><summary className="cursor-pointer">{j.error ? <span className="text-rose-700">{j.error.slice(0, 120)}</span> : j.stats ? JSON.stringify(j.stats).slice(0, 120) : "—"}</summary><pre className="mt-1 whitespace-pre-wrap text-[11px] text-muted">{j.log.join("\n")}</pre></details></td>
            </tr>
          ))}</tbody>
        </table>
      </Card>
      <Card title="Application log">
        <div className="space-y-1 font-mono text-[11px]">{logs.map((l) => <div key={l.id} className={l.level === "error" ? "text-rose-700" : l.level === "warn" ? "text-amber-700" : "text-slate-600"}>{t(l.createdAt)} {l.level.toUpperCase()} {l.scope}: {l.message}</div>)}</div>
      </Card>
    </>
  );
}
