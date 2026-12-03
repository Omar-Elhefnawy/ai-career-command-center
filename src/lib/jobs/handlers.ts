import { and, asc, eq, gte, inArray, isNotNull, lte, desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { academicEvents, applications, jobRuns, opportunities, settings, sources, userOpportunities, users } from "@/db/schema";
import { scanSource } from "@/lib/opportunities/adapters";
import { expireOpportunities, ingestPageWatch, ingestScan, rescoreAll } from "@/lib/opportunities/ingest";
import { loadProfileBundle } from "@/lib/profile";
import { snapshotReadiness } from "@/lib/intel/readiness";
import { syncGaps } from "@/lib/intel/roadmap";
import { analyzeWeaknesses } from "@/lib/intel/strengths";
import { generateMonthlyReport, generateWeeklyReport } from "@/lib/reports";
import { analyzeActivity } from "@/lib/activity";
import { syncGithub } from "@/lib/github";
import { notify } from "@/lib/notify";
import { NonRetryableError, enqueue, type Handler, type JobType } from "./queue";

const DAY = 86_400_000;

export async function ownerId(): Promise<string> {
  const u = await db.select({ id: users.id }).from(users).orderBy(asc(users.createdAt)).limit(1);
  if (!u.length) throw new NonRetryableError("No user account exists yet");
  return u[0].id;
}

export const handlers: Record<JobType, Handler> = {
  async SCAN_SOURCE(ctx) {
    if (!ctx.sourceId) throw new NonRetryableError("SCAN_SOURCE needs a sourceId");
    const src = await db.query.sources.findFirst({ where: eq(sources.id, ctx.sourceId) });
    if (!src) throw new NonRetryableError("Source not found");
    const uid = await ownerId();
    const b = await loadProfileBundle(uid);
    const summary = `${b.profile?.academicYear ?? ""} ${b.profile?.major ?? ""} undergraduate, ${b.profile?.nationality ?? ""} national in ${b.profile?.location ?? ""}, graduating ${b.profile?.expectedGraduation ?? ""}; interests: ${(b.profile?.interests ?? []).join(", ")}`;
    await db.update(sources).set({ lastRunAt: new Date() }).where(eq(sources.id, src.id));
    try {
      const res = await scanSource(src, summary);
      res.log.forEach(ctx.log);
      const stats = src.type === "PAGE_WATCH" ? await ingestPageWatch(src, res, uid) : await ingestScan(src, res, uid);
      await db.update(sources).set({ lastSuccessAt: new Date(), lastStatus: "OK", lastError: null, failureCount: 0 }).where(eq(sources.id, src.id));
      ctx.log(`Result: ${JSON.stringify(stats)}`);
      return stats as unknown as Record<string, unknown>;
    } catch (e) {
      await db.update(sources).set({ lastStatus: "ERROR", lastError: (e as Error).message.slice(0, 500), failureCount: sql`${sources.failureCount} + 1` }).where(eq(sources.id, src.id));
      throw e;
    }
  },
  async RESCORE(ctx) {
    const n = await rescoreAll(await ownerId());
    ctx.log(`Rescored ${n} opportunities`);
    return { rescored: n };
  },
  async EXPIRE_OPPORTUNITIES(ctx) {
    const n = await expireOpportunities();
    ctx.log(`Expired ${n}`);
    return { expired: n };
  },
  async READINESS_SNAPSHOT() {
    const r = await snapshotReadiness(await loadProfileBundle(await ownerId()));
    return Object.fromEntries(r.map((x) => [x.track, x.score]));
  },
  async RECOMPUTE_GAPS() {
    const uid = await ownerId();
    const b = await loadProfileBundle(uid);
    const ranked = await syncGaps(b);
    const top = ranked.find((g) => g.limitation > 0);
    const high = analyzeWeaknesses(b).filter((w) => w.severity === "HIGH");
    if (top) await notify({ userId: uid, type: "SKILL_GAP", title: `Top skill gap: ${top.entry.title}`, body: top.reason, link: "/skills", dedupeKey: `gap:${top.entry.key}:${top.missingSkills.join(",")}` });
    return { gaps: ranked.length, highWeaknesses: high.length };
  },
  async DEADLINE_REMINDERS(ctx) {
    const uid = await ownerId();
    const st = await db.query.settings.findFirst({ where: eq(settings.userId, uid) });
    const days = [...(st?.deadlineReminderDays ?? [14, 7, 3, 1])].sort((a, c) => a - c);
    const now = Date.now();
    const horizon = new Date(now + Math.max(...days) * DAY);
    let sent = 0;
    const remind = async (key: string, title: string, deadline: Date, link: string) => {
      const left = Math.ceil((deadline.getTime() - now) / DAY);
      if (left < 0) return;
      const bucket = days.find((d) => left <= d);
      if (bucket === undefined) return;
      if (await notify({ userId: uid, type: "DEADLINE", title: `${left === 0 ? "Due today" : `${left} day(s) left`}: ${title}`, body: `Deadline ${deadline.toISOString().slice(0, 10)}`, link, dedupeKey: `deadline:${key}:${bucket}` })) sent++;
    };
    const apps = await db.select().from(applications).where(and(eq(applications.userId, uid), inArray(applications.status, ["INTERESTED", "PREPARING", "READY_TO_APPLY"]), isNotNull(applications.deadline), lte(applications.deadline, horizon)));
    for (const a of apps) await remind(`app:${a.id}`, `${a.position} — ${a.organization}`, a.deadline!, `/applications/${a.id}`);
    const saved = await db.select({ o: opportunities }).from(userOpportunities).innerJoin(opportunities, eq(opportunities.id, userOpportunities.opportunityId)).where(and(eq(userOpportunities.userId, uid), eq(userOpportunities.saved, true), isNotNull(opportunities.deadline), lte(opportunities.deadline, horizon)));
    for (const { o } of saved) if (!apps.some((a) => a.opportunityId === o.id)) await remind(`opp:${o.id}`, `${o.title} — ${o.organization}`, o.deadline!, `/opportunities/${o.id}`);
    const exams = await db.select().from(academicEvents).where(and(eq(academicEvents.userId, uid), eq(academicEvents.done, false), gte(academicEvents.dueAt, new Date(now)), lte(academicEvents.dueAt, new Date(now + 3 * DAY))));
    for (const e of exams) if (await notify({ userId: uid, type: "DEADLINE", title: `${e.kind === "EXAM" || e.kind === "MIDTERM" ? "Exam" : "Due"} soon: ${e.title}`, body: `On ${e.dueAt.toISOString().slice(0, 10)}`, link: "/academic", dedupeKey: `acad:${e.id}` })) sent++;
    const follow = await db.select().from(applications).where(and(eq(applications.userId, uid), isNotNull(applications.followUpAt), lte(applications.followUpAt, new Date(now))));
    for (const a of follow) if (await notify({ userId: uid, type: "DEADLINE", title: `Follow up: ${a.position} — ${a.organization}`, link: `/applications/${a.id}`, dedupeKey: `follow:${a.id}:${a.followUpAt!.toISOString().slice(0, 10)}` })) sent++;
    ctx.log(`Sent ${sent} reminder(s)`);
    return { sent };
  },
  async WEEKLY_REPORT() {
    const r = await generateWeeklyReport(await ownerId());
    return { reportId: r.id };
  },
  async MONTHLY_REPORT() {
    const r = await generateMonthlyReport(await ownerId());
    return { reportId: r.id };
  },
  async ANALYZE_ACTIVITY(ctx) {
    const id = String(ctx.payload.activityId ?? "");
    if (!id) throw new NonRetryableError("activityId required");
    const a = await analyzeActivity(id);
    return { relevant: a.relevant, skills: a.skills, generator: a.generator };
  },
  async GITHUB_SYNC() {
    return (await syncGithub(await ownerId())) as Record<string, unknown>;
  },
};

function zoned(now: Date) {
  const tz = process.env.APP_TIMEZONE ?? "UTC";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", day: "numeric", hour: "numeric", hour12: false }).formatToParts(now).map((p) => [p.type, p.value]));
  return { weekday: parts.weekday as string, day: Number(parts.day), hour: Number(parts.hour) % 24 };
}

async function lastJob(type: JobType) {
  const r = await db.select({ createdAt: jobRuns.createdAt }).from(jobRuns).where(eq(jobRuns.type, type)).orderBy(desc(jobRuns.createdAt)).limit(1);
  return r[0]?.createdAt ?? null;
}

/** Decide which recurring jobs are due and enqueue them. Safe to call every minute. */
export async function scheduleDueJobs(now = new Date()) {
  const enqueued: string[] = [];
  const uidRow = await db.select({ id: users.id }).from(users).orderBy(asc(users.createdAt)).limit(1);
  if (!uidRow.length) return enqueued;
  const st = await db.query.settings.findFirst({ where: eq(settings.userId, uidRow[0].id) });

  for (const s of await db.select().from(sources).where(eq(sources.enabled, true))) {
    const freq = Math.max(1, s.frequencyHours || st?.scanFrequencyHours || 24);
    // back off failing sources: double the wait per consecutive failure (max 7 days)
    const wait = Math.min(7 * 24, freq * 2 ** Math.min(s.failureCount, 4)) * 3600_000;
    if (!s.lastRunAt || now.getTime() - s.lastRunAt.getTime() >= wait) {
      await enqueue("SCAN_SOURCE", { sourceId: s.id });
      enqueued.push(`SCAN_SOURCE:${s.name}`);
    }
  }
  const daily: JobType[] = ["EXPIRE_OPPORTUNITIES", "RESCORE", "DEADLINE_REMINDERS", "READINESS_SNAPSHOT", "RECOMPUTE_GAPS", "GITHUB_SYNC"];
  for (const t of daily) {
    const last = await lastJob(t);
    if (!last || now.getTime() - last.getTime() >= 20 * 3600_000) {
      if (t === "GITHUB_SYNC") {
        const p = await db.query.profiles.findFirst({ where: (pr, { eq: e }) => e(pr.userId, uidRow[0].id) });
        if (!p?.githubUsername) continue;
      }
      await enqueue(t);
      enqueued.push(t);
    }
  }
  const z = zoned(now);
  const lastW = await lastJob("WEEKLY_REPORT");
  if (z.weekday === "Mon" && z.hour >= 7 && (!lastW || now.getTime() - lastW.getTime() > 6 * DAY)) { await enqueue("WEEKLY_REPORT"); enqueued.push("WEEKLY_REPORT"); }
  const lastM = await lastJob("MONTHLY_REPORT");
  if (z.day === 1 && z.hour >= 7 && (!lastM || now.getTime() - lastM.getTime() > 20 * DAY)) { await enqueue("MONTHLY_REPORT"); enqueued.push("MONTHLY_REPORT"); }
  return enqueued;
}
