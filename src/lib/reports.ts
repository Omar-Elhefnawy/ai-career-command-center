/**
 * Weekly career report and monthly competitiveness report (stored + notified).
 */
import { and, eq, gte, lte, sql, desc } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { activities, applications, opportunities, profileItems, proposedChanges, readinessSnapshots, reports, skills, tasks } from "@/db/schema";
import { careerSnapshot } from "@/lib/intel/snapshot";
import { notify } from "@/lib/notify";

const DAY = 86_400_000;
const d = (x: Date) => x.toISOString().slice(0, 10);

export async function generateWeeklyReport(userId: string, end = new Date()) {
  const start = new Date(end.getTime() - 7 * DAY);
  const snap = await careerSnapshot(userId);
  const inRange = (col: AnyPgColumn) => and(gte(col, start), lte(col, end));
  const [newOpps, acts, approved, done, appMoves] = await Promise.all([
    db.select().from(opportunities).where(and(inRange(opportunities.discoveredAt), eq(opportunities.isSample, false))).orderBy(desc(opportunities.score)),
    db.select().from(activities).where(and(eq(activities.userId, userId), inRange(activities.createdAt))),
    db.select().from(proposedChanges).where(and(eq(proposedChanges.userId, userId), eq(proposedChanges.status, "APPROVED"), inRange(proposedChanges.decidedAt))),
    db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.status, "DONE"), inRange(tasks.completedAt))),
    db.select().from(applications).where(and(eq(applications.userId, userId), inRange(applications.updatedAt))),
  ]);
  const priorities = snap.topOpps.filter((o) => o.status === "OPEN").slice(0, 5);
  const data = {
    newOpportunities: { count: newOpps.length, top: newOpps.slice(0, 5).map((o) => ({ id: o.id, title: o.title, org: o.organization, score: o.score, verdict: o.eligibilityVerdict })) },
    priorities: priorities.map((o) => ({ id: o.id, title: o.title, org: o.organization, score: o.score, deadline: o.deadline })),
    progress: { activities: acts.map((a) => a.title), approvedChanges: approved.length, tasksDone: done.map((t) => t.title), applicationsUpdated: appMoves.map((a) => `${a.position} @ ${a.organization}: ${a.status}`) },
    weaknesses: snap.weaknesses.slice(0, 4).map((w) => ({ area: w.area, kind: w.kind, action: w.action })),
    nextWeek: snap.actions.slice(0, 5).map((a) => ({ title: a.title, priority: a.priority, reason: a.reason })),
    academic: snap.load.advice,
  };
  const md = [
    `# Weekly career report — ${d(start)} to ${d(end)}`,
    `## 1. New opportunities found`, data.newOpportunities.count ? data.newOpportunities.top.map((o) => `- **${o.title}** — ${o.org} (score ${o.score}, ${o.verdict.toLowerCase().replace("_", " ")})`).join("\n") : "- None this week.",
    `## 2. What to prioritize`, data.priorities.length ? data.priorities.map((o) => `- ${o.title} — ${o.org} · score ${o.score}${o.deadline ? ` · due ${d(new Date(o.deadline))}` : ""}`).join("\n") : "- No open high-scoring opportunities. Add sources or check upcoming cycles.",
    `## 3. Progress this week`, `- Activities logged: ${acts.length}${acts.length ? ` (${acts.map((a) => a.title).join("; ")})` : ""}`, `- Profile changes approved: ${approved.length}`, `- Tasks completed: ${done.length}`, ...(appMoves.length ? data.progress.applicationsUpdated.map((x) => `- ${x}`) : []),
    `## 4. Weaknesses that remain`, ...data.weaknesses.map((w) => `- ${w.area} (${w.kind === "NO_EVIDENCE" ? "no evidence recorded" : "confirmed"}) → ${w.action}`),
    `## 5. Focus next week`, ...data.nextWeek.map((a) => `- [${a.priority}] ${a.title} — ${a.reason}`), `\n_${data.academic}_`,
  ].join("\n\n");
  const [r] = await db.insert(reports).values({ userId, kind: "WEEKLY", periodStart: start, periodEnd: end, data, markdown: md }).returning();
  await notify({ userId, type: "REPORT", title: `Weekly career report (${d(end)})`, body: `${data.newOpportunities.count} new opportunities · ${done.length} tasks done · top focus: ${data.nextWeek[0]?.title ?? "—"}`, link: `/reports/${r.id}`, dedupeKey: `weekly:${userId}:${d(end)}` });
  return r;
}

export async function generateMonthlyReport(userId: string, end = new Date()) {
  const start = new Date(end.getTime() - 30 * DAY);
  const snap = await careerSnapshot(userId);
  const prev = await db.select().from(readinessSnapshots).where(and(eq(readinessSnapshots.userId, userId), lte(readinessSnapshots.createdAt, start))).orderBy(desc(readinessSnapshots.createdAt)).limit(12);
  const prevBy = new Map<string, number>();
  for (const p of prev) if (!prevBy.has(p.category)) prevBy.set(p.category, p.score);
  const count = async (table: typeof profileItems | typeof skills, at: Date) => {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(and(eq(table.userId, userId), eq(table.status, "VERIFIED"), lte(table.createdAt, at)));
    return r.n;
  };
  const [itemsNow, itemsThen, skillsNow, skillsThen] = await Promise.all([count(profileItems, end), count(profileItems, start), count(skills, end), count(skills, start)]);
  const [applied] = await db.select({ n: sql<number>`count(*)::int` }).from(applications).where(and(eq(applications.userId, userId), gte(applications.appliedAt, start), lte(applications.appliedAt, end)));
  const readiness = snap.readiness.map((r) => ({ track: r.track, label: r.label, now: r.score, before: prevBy.get(r.track) ?? null }));
  const data = { readiness, verifiedItems: { now: itemsNow, before: itemsThen }, verifiedSkills: { now: skillsNow, before: skillsThen }, applicationsSubmitted: applied.n, topGaps: snap.gaps.slice(0, 3).map((g) => g.entry.title) };
  const delta = (n: number, b: number | null) => (b == null ? "(no baseline yet)" : `${n - b >= 0 ? "+" : ""}${n - b}`);
  const md = [
    `# Monthly competitiveness report — ${d(start)} to ${d(end)}`,
    `## Readiness (evidence coverage, not probability)`, ...readiness.map((r) => `- ${r.label}: **${r.now}** ${delta(r.now, r.before)}`),
    `## Profile growth`, `- Verified CV records: ${itemsNow} (${delta(itemsNow, itemsThen)})`, `- Verified skills: ${skillsNow} (${delta(skillsNow, skillsThen)})`, `- Applications submitted this month: ${applied.n}`,
    `## Highest-impact gaps now`, ...data.topGaps.map((g) => `- ${g}`),
  ].join("\n\n");
  const [r] = await db.insert(reports).values({ userId, kind: "MONTHLY", periodStart: start, periodEnd: end, data, markdown: md }).returning();
  await notify({ userId, type: "REPORT", title: `Monthly competitiveness report (${d(end)})`, link: `/reports/${r.id}`, dedupeKey: `monthly:${userId}:${d(end).slice(0, 7)}` });
  return r;
}
