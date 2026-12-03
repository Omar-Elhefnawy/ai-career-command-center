import Link from "next/link";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { activities, applications, opportunities, profileItems, proposedChanges } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { careerSnapshot } from "@/lib/intel/snapshot";
import { readinessHistory } from "@/lib/intel/readiness";
import { Badge, Card, DueBadge, Empty, LinkButton, PageHeader, Progress, ScorePill, Stat, fmtDate, nice, priorityTone, scoreTone, verdictTone } from "@/components/ui";
import { addTask, setTaskStatus } from "./actions/work";
import { Sparkline } from "@/components/sparkline";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const u = await requireUser();
  const s = await careerSnapshot(u.id);
  const b = s.bundle;
  const week = new Date(Date.now() - 7 * 86_400_000);
  const month = new Date(Date.now() - 30 * 86_400_000);
  const [newOpps, upcoming, recentActs, pendingChanges, newAchievements, history, [{ submitted }]] = await Promise.all([
    db.select().from(opportunities).where(and(gte(opportunities.discoveredAt, week), eq(opportunities.isSample, false))).orderBy(desc(opportunities.score)).limit(6),
    db.select().from(opportunities).where(and(eq(opportunities.status, "OPEN"), sql`${opportunities.deadline} > now()`, sql`${opportunities.eligibilityVerdict} <> 'INELIGIBLE'`)).orderBy(opportunities.deadline).limit(5),
    db.select().from(activities).where(eq(activities.userId, u.id)).orderBy(desc(activities.createdAt)).limit(4),
    db.select().from(proposedChanges).where(and(eq(proposedChanges.userId, u.id), eq(proposedChanges.status, "PENDING"))).limit(5),
    db.select().from(profileItems).where(and(eq(profileItems.userId, u.id), eq(profileItems.status, "VERIFIED"), gte(profileItems.updatedAt, month))).orderBy(desc(profileItems.updatedAt)).limit(4),
    readinessHistory(u.id, 120),
    db.select({ submitted: sql<number>`count(*)::int` }).from(applications).where(and(eq(applications.userId, u.id), inArray(applications.status, ["APPLIED", "ASSESSMENT", "INTERVIEW", "ACCEPTED", "REJECTED"]))),
  ]);
  const pendingItems = b.items.filter((i) => i.status === "PENDING").length;
  const verifiedProjects = b.verifiedItems.filter((i) => i.type === "PROJECT").length;
  const demonstrated = b.skills.filter((x) => x.status === "VERIFIED" && x.level === "DEMONSTRATED").length;
  const learning = b.skills.filter((x) => x.level === "LEARNING");
  const readinessSorted = [...s.readiness].sort((a, c) => c.score - a.score);
  const overall = Math.round(s.readiness.reduce((x, r) => x + r.score, 0) / s.readiness.length);
  const scholarships = newOpps.filter((o) => /SCHOLARSHIP|FELLOWSHIP|MASTERS|SUMMER_RESEARCH/.test(o.category));
  const attention = s.topOpps.filter((o) => o.status === "OPEN" && o.deadline && new Date(o.deadline).getTime() - Date.now() < 21 * 86_400_000 && !o.isSample);
  const top5 = s.actions.slice(0, 5);

  return (
    <>
      <PageHeader title={`Good ${greeting()}${b.profile?.fullName ? `, ${b.profile.fullName.split(" ")[0]}` : ""}`} subtitle="Where you are now, what you're missing, and what to do next — computed from your verified records and tracked opportunities." actions={<LinkButton href="/activities" variant="primary">Log progress</LinkButton>} />

      {(pendingItems > 0 || b.profile?.verification !== "VERIFIED") && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span><strong>{pendingItems} record(s){b.profile?.verification !== "VERIFIED" ? " and your profile" : ""}</strong> are awaiting verification. Unverified data is excluded from scores and CVs — that's why some numbers below are low.</span>
          <LinkButton href="/cv?tab=pending" size="sm">Review now</LinkButton>
        </div>
      )}
      {s.load.crunch && <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{s.load.advice}</div>}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card title="1 · Where am I now?" subtitle="Evidence coverage per target — not a hiring probability">
          <div className="space-y-2.5">
            {readinessSorted.slice(0, 4).map((r) => (
              <Link key={r.track} href="/insights" className="block">
                <div className="mb-1 flex justify-between text-xs"><span>{r.label}</span><span className="font-semibold">{r.score}</span></div>
                <Progress value={r.score} tone={scoreTone(r.score) === "blue" ? "blue" : scoreTone(r.score) === "green" ? "green" : scoreTone(r.score) === "amber" ? "amber" : "red"} />
              </Link>
            ))}
          </div>
        </Card>
        <Card title="2 · What am I missing?" subtitle="Highest-severity gaps, with evidence">
          <ul className="space-y-2 text-sm">
            {s.weaknesses.slice(0, 4).map((w) => (
              <li key={w.area} className="flex items-start gap-2"><Badge tone={w.severity === "HIGH" ? "red" : w.severity === "MEDIUM" ? "amber" : "gray"}>{w.severity.toLowerCase()}</Badge><span>{w.area}{w.kind === "NO_EVIDENCE" && <span className="text-muted"> · no evidence recorded</span>}</span></li>
            ))}
          </ul>
        </Card>
        <Card title="3 · What should I do next?" subtitle={`~${s.load.availableCareerHours}h available for career work this week`}>
          <ol className="space-y-2 text-sm">
            {top5.slice(0, 3).map((a, i) => (
              <li key={a.key} className="flex gap-2"><span className="text-muted">{i + 1}.</span>{a.link ? <Link href={a.link} className="hover:underline">{a.title}</Link> : a.title}</li>
            ))}
          </ol>
        </Card>
      </div>

      <h2 className="mb-3 text-sm font-semibold text-muted">Career overview</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
        <Stat label="Profile development" value={`${overall}`} hint="avg readiness" href="/insights" />
        <Stat label="Best readiness" value={readinessSorted[0]?.score ?? 0} hint={readinessSorted[0]?.label} href="/insights" />
        <Stat label="GPA" value={b.profile?.gpa?.toFixed(2) ?? "—"} hint={b.profile?.verification === "VERIFIED" ? `of ${b.profile?.gpaScale}` : "unverified"} href="/profile" />
        <Stat label="Verified projects" value={verifiedProjects} href="/cv?tab=records" />
        <Stat label="Skills demonstrated" value={demonstrated} hint={`${learning.length} learning`} href="/skills" />
        <Stat label="Applications sent" value={submitted} href="/applications" />
        <Stat label="Deadlines ≤ 21d" value={attention.length + s.load.upcoming.length} href="/opportunities" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Action Center" subtitle="Your five highest-priority actions" className="lg:col-span-2" actions={<LinkButton href="/advisor" size="sm">Ask the advisor</LinkButton>}>
          {top5.length ? (
            <ul className="divide-y divide-line">
              {top5.map((a) => (
                <li key={a.key} className="flex items-start gap-3 py-2.5">
                  <Badge tone={priorityTone[a.priority]}>{a.priority.toLowerCase()}</Badge>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{a.link ? <Link href={a.link} className="hover:underline">{a.title}</Link> : a.title}</div>
                    <div className="text-xs text-muted">{a.reason}</div>
                  </div>
                  {a.dueAt && <DueBadge date={a.dueAt} />}
                  {a.taskId ? (
                    <form action={setTaskStatus.bind(null, a.taskId, "DONE")}><button className="rounded-md border border-line px-2 py-0.5 text-xs hover:bg-slate-50">Done</button></form>
                  ) : (
                    <form action={addTask}><input type="hidden" name="title" value={a.title} /><input type="hidden" name="details" value={a.reason} /><input type="hidden" name="priority" value={a.priority} /><input type="hidden" name="source" value={a.source} />{a.dueAt && <input type="hidden" name="dueAt" value={new Date(a.dueAt).toISOString().slice(0, 10)} />}<button className="rounded-md border border-line px-2 py-0.5 text-xs text-muted hover:bg-slate-50">Track</button></form>
                  )}
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing urgent. Pick a roadmap item in Skills & Roadmap.</Empty>}
          <form action={addTask} className="mt-3 flex gap-2">
            <input name="title" placeholder="Add a task…" className="flex-1 rounded-lg border border-line px-3 py-1.5 text-sm" required />
            <select name="priority" className="rounded-lg border border-line px-2 text-sm"><option value="CRITICAL">Critical</option><option value="IMPORTANT">Important</option><option value="OPTIONAL">Optional</option></select>
            <button className="rounded-lg bg-brand px-3 text-sm text-white">Add</button>
          </form>
        </Card>

        <Card title="Academic commitments" subtitle={s.load.advice}>
          {s.load.upcoming.length ? (
            <ul className="space-y-2 text-sm">
              {s.load.upcoming.slice(0, 5).map((e) => <li key={e.id} className="flex items-center justify-between gap-2"><span>{e.title}</span><DueBadge date={e.dueAt} /></li>)}
            </ul>
          ) : <Empty>No exams or deadlines in the next 14 days. <Link className="underline" href="/academic">Add courses</Link></Empty>}
        </Card>

        <Card title="Opportunity intelligence" className="lg:col-span-2" actions={<LinkButton href="/opportunities" size="sm">All opportunities</LinkButton>}>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Best matches</h3>
              {s.topOpps.length ? s.topOpps.slice(0, 4).map((o) => (
                <Link key={o.id} href={`/opportunities/${o.id}`} className="mb-2 flex items-center gap-3 rounded-lg p-1.5 hover:bg-slate-50">
                  <ScorePill score={o.score} />
                  <div className="min-w-0"><div className="truncate text-sm font-medium">{o.title}</div><div className="flex flex-wrap gap-1 text-xs text-muted">{o.organization} <Badge tone={verdictTone[o.eligibilityVerdict]}>{nice(o.eligibilityVerdict)}</Badge>{o.isSample && <Badge tone="violet">sample</Badge>}</div></div>
                </Link>
              )) : <Empty>No opportunities yet. The worker scans your sources daily.</Empty>}
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Needs attention · upcoming deadlines</h3>
              {upcoming.length ? upcoming.map((o) => (
                <Link key={o.id} href={`/opportunities/${o.id}`} className="mb-2 flex items-center justify-between gap-2 rounded-lg p-1.5 text-sm hover:bg-slate-50"><span className="truncate">{o.title}</span><DueBadge date={o.deadline} /></Link>
              )) : <Empty>No open deadlines tracked.</Empty>}
              <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">New this week</h3>
              <p className="text-sm">{newOpps.length} new opportunit{newOpps.length === 1 ? "y" : "ies"} · {scholarships.length} scholarship/research</p>
            </div>
          </div>
        </Card>

        <Card title="Readiness trend" subtitle="Daily snapshots by the worker">
          {s.readiness.map((r) => {
            const pts = history.filter((h) => h.category === r.track).map((h) => h.score);
            return <div key={r.track} className="mb-2 flex items-center justify-between gap-2 text-xs"><span className="w-36 truncate">{r.label}</span><Sparkline points={pts.length ? pts : [r.score]} /><span className="w-6 text-right font-semibold">{r.score}</span></div>;
          })}
        </Card>

        <Card title="Profile development" className="lg:col-span-2">
          <div className="grid gap-5 md:grid-cols-3">
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Recent activities</h3>
              {recentActs.length ? recentActs.map((a) => <div key={a.id} className="mb-1.5 text-sm">{a.title}<div className="text-xs text-muted">{fmtDate(a.occurredAt)}</div></div>) : <Empty>Log your first activity.</Empty>}
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">CV updates awaiting approval</h3>
              {pendingChanges.length || pendingItems ? <><p className="text-sm">{pendingChanges.length} suggestion(s), {pendingItems} unverified record(s)</p><LinkButton href="/cv?tab=pending" size="sm">Review</LinkButton></> : <Empty>All caught up.</Empty>}
              <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Recently verified</h3>
              {newAchievements.map((i) => <div key={i.id} className="text-sm">{i.title}</div>)}
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Skills in development</h3>
              <div className="flex flex-wrap gap-1">{learning.length ? learning.map((x) => <Badge key={x.id} tone="blue">{x.name}</Badge>) : <span className="text-sm text-muted">None marked as learning.</span>}</div>
            </div>
          </div>
        </Card>

        <Card title="Strengths & gaps" actions={<LinkButton href="/insights" size="sm">Details</LinkButton>}>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Strongest areas</h3>
          {s.strengths.length ? s.strengths.slice(0, 3).map((x) => <div key={x.area} className="mb-1 flex items-center gap-2 text-sm"><Badge tone={x.level === "STRONG" ? "green" : "blue"}>{x.level.toLowerCase()}</Badge>{x.area}</div>) : <p className="text-sm text-muted">Verify records to see strengths.</p>}
          <h3 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">Most important skill gaps</h3>
          {s.gaps.filter((g) => g.limitation > 0).slice(0, 3).map((g) => <div key={g.entry.key} className="mb-1 text-sm">{g.entry.title} <span className="text-xs text-muted">· priority {g.priority}</span></div>)}
        </Card>
      </div>
    </>
  );
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: process.env.APP_TIMEZONE ?? "UTC" }).format(new Date())) % 24;
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}
