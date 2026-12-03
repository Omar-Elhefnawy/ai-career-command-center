/**
 * Action Center: merges your own tasks with derived actions (deadlines,
 * pending approvals, roadmap next steps, exams) and ranks them as
 * CRITICAL / IMPORTANT / OPTIONAL, respecting academic load.
 */
import { and, asc, eq, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { applications, opportunities, proposedChanges, tasks, userOpportunities, profileItems } from "@/db/schema";
import type { AcademicLoad } from "./academic";
import type { GapPriority } from "./roadmap";

export interface ActionItem {
  key: string; title: string; reason: string; priority: "CRITICAL" | "IMPORTANT" | "OPTIONAL";
  dueAt?: Date | null; link?: string; taskId?: string; estHours?: number | null; source: string; rank: number;
}

const DAY = 86_400_000;
const P = { CRITICAL: 300, IMPORTANT: 200, OPTIONAL: 100 };

export async function buildActions(userId: string, load: AcademicLoad, gaps: GapPriority[], now = new Date()): Promise<ActionItem[]> {
  const out: ActionItem[] = [];
  const soon = new Date(now.getTime() + 21 * DAY);

  const myTasks = await db.select().from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.status, ["TODO", "IN_PROGRESS"]))).orderBy(asc(tasks.dueAt));
  for (const t of myTasks) {
    const days = t.dueAt ? (t.dueAt.getTime() - now.getTime()) / DAY : 99;
    out.push({ key: `task:${t.id}`, taskId: t.id, title: t.title, reason: t.details ?? `${t.source.toLowerCase()} task`, priority: t.priority, dueAt: t.dueAt, estHours: t.estHours, source: t.source, rank: P[t.priority] - Math.max(-30, Math.min(30, days)) });
  }

  for (const e of load.upcoming) {
    const days = (new Date(e.dueAt).getTime() - now.getTime()) / DAY;
    if (days > 10) continue;
    out.push({ key: `acad:${e.id}`, title: `${e.kind === "EXAM" || e.kind === "MIDTERM" ? "Prepare for" : "Finish"}: ${e.title}${e.courseName ? ` (${e.courseName})` : ""}`, reason: `Academic — due in ${Math.max(0, Math.ceil(days))} day(s)${e.weight ? `, ${e.weight}% of grade` : ""}. GPA protection comes first.`, priority: ["EXAM", "MIDTERM"].includes(e.kind) || (e.weight ?? 0) >= 15 ? "CRITICAL" : "IMPORTANT", dueAt: e.dueAt, link: "/academic", source: "ACADEMIC", rank: P.CRITICAL + 20 - days });
  }

  const apps = await db.select().from(applications).where(and(eq(applications.userId, userId), inArray(applications.status, ["INTERESTED", "PREPARING", "READY_TO_APPLY"]), isNotNull(applications.deadline), lte(applications.deadline, soon)));
  for (const a of apps) {
    const days = (a.deadline!.getTime() - now.getTime()) / DAY;
    if (days < 0) continue;
    const docs = a.requiredDocuments ?? [];
    const left = docs.filter((d) => !d.done).length;
    out.push({ key: `app:${a.id}`, title: `${a.status === "READY_TO_APPLY" ? "Submit" : "Prepare"} application: ${a.position} — ${a.organization}`, reason: `Deadline in ${Math.ceil(days)} day(s)${docs.length ? `; ${left}/${docs.length} documents still to do` : ""}.`, priority: days <= 10 ? "CRITICAL" : "IMPORTANT", dueAt: a.deadline, link: `/applications/${a.id}`, source: "APPLICATION", rank: P.CRITICAL - days });
  }

  // Saved opportunities with near deadlines but no application yet
  const saved = await db.select({ o: opportunities }).from(userOpportunities).innerJoin(opportunities, eq(opportunities.id, userOpportunities.opportunityId)).where(and(eq(userOpportunities.userId, userId), eq(userOpportunities.saved, true), eq(opportunities.status, "OPEN"), isNotNull(opportunities.deadline), lte(opportunities.deadline, soon)));
  const appOpp = new Set((await db.select({ id: applications.opportunityId }).from(applications).where(eq(applications.userId, userId))).map((r) => r.id));
  for (const { o } of saved) {
    if (appOpp.has(o.id)) continue;
    const days = (o.deadline!.getTime() - now.getTime()) / DAY;
    if (days < 0) continue;
    out.push({ key: `opp:${o.id}`, title: `Decide & start: ${o.title} — ${o.organization}`, reason: `Saved, score ${o.score}, deadline in ${Math.ceil(days)} day(s).`, priority: days <= 14 ? "CRITICAL" : "IMPORTANT", dueAt: o.deadline, link: `/opportunities/${o.id}`, source: "OPPORTUNITY", rank: P.CRITICAL - days - 5 });
  }

  // Top unsaved, eligible-ish opportunities closing soon
  const hot = await db.select().from(opportunities).where(and(eq(opportunities.status, "OPEN"), ne(opportunities.eligibilityVerdict, "INELIGIBLE"), isNotNull(opportunities.deadline), lte(opportunities.deadline, soon), eq(opportunities.isSample, false))).orderBy(asc(opportunities.deadline)).limit(5);
  for (const o of hot) {
    if (appOpp.has(o.id) || out.some((x) => x.key === `opp:${o.id}`) || o.score < 55) continue;
    const days = (o.deadline!.getTime() - now.getTime()) / DAY;
    if (days < 0) continue;
    out.push({ key: `opp:${o.id}`, title: `Review: ${o.title} — ${o.organization}`, reason: `Score ${o.score}, ${o.eligibilityVerdict.replace("_", " ").toLowerCase()}, closes in ${Math.ceil(days)} day(s).`, priority: days <= 14 && o.score >= 65 ? "CRITICAL" : "IMPORTANT", dueAt: o.deadline, link: `/opportunities/${o.id}`, source: "OPPORTUNITY", rank: P.IMPORTANT + o.score / 5 - days });
  }

  const pending = await db.select({ id: proposedChanges.id }).from(proposedChanges).where(and(eq(proposedChanges.userId, userId), eq(proposedChanges.status, "PENDING")));
  const unverified = await db.select({ id: profileItems.id }).from(profileItems).where(and(eq(profileItems.userId, userId), eq(profileItems.status, "PENDING")));
  if (pending.length || unverified.length) out.push({ key: "approvals", title: `Review ${pending.length + unverified.length} item(s) awaiting your verification`, reason: "Unverified records are excluded from CVs and scores until you confirm them.", priority: "IMPORTANT", link: "/cv?tab=pending", source: "SYSTEM", estHours: 0.5, rank: P.IMPORTANT + 15 });

  const g = gaps.find((x) => x.limitation > 0);
  if (g) {
    const next = g.entry.projects[0];
    out.push({ key: `gap:${g.entry.key}`, title: `Roadmap: ${g.entry.title} — ${next ? next.title : g.entry.criteria[0]}`, reason: g.reason, priority: load.crunch ? "OPTIONAL" : "IMPORTANT", link: "/skills", source: "ROADMAP", estHours: Math.min(load.availableCareerHours, 6), rank: (load.crunch ? P.OPTIONAL : P.IMPORTANT) + g.priority / 10 });
  }

  // Dedupe by key, rank, and in crunch periods drop OPTIONAL entirely.
  const seen = new Set<string>();
  return out
    .filter((a) => (seen.has(a.key) ? false : (seen.add(a.key), true)))
    .filter((a) => !(load.crunch && a.priority === "OPTIONAL"))
    .sort((a, c) => c.rank - a.rank);
}
