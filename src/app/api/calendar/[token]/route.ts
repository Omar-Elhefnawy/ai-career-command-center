import { and, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { academicEvents, applications, opportunities, settings, userOpportunities } from "@/db/schema";

export const runtime = "nodejs";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const day = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Read-only ICS feed authenticated by an unguessable per-user token. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  const st = await db.query.settings.findFirst({ where: eq(settings.calendarToken, token) });
  if (!st) return new Response("Not found", { status: 404 });
  const uid = st.userId;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const ev: { uid: string; date: Date; title: string; desc?: string; url?: string }[] = [];
  const apps = await db.select().from(applications).where(and(eq(applications.userId, uid), isNotNull(applications.deadline), gte(applications.deadline, since)));
  for (const a of apps) ev.push({ uid: `app-${a.id}`, date: a.deadline!, title: `Deadline: ${a.position} — ${a.organization}`, url: a.link ?? undefined });
  for (const a of await db.select().from(applications).where(eq(applications.userId, uid))) {
    a.interviewDates.forEach((d, i) => ev.push({ uid: `int-${a.id}-${i}`, date: d, title: `Interview: ${a.organization}` }));
    if (a.followUpAt) ev.push({ uid: `fu-${a.id}`, date: a.followUpAt, title: `Follow up: ${a.organization}` });
  }
  const saved = await db.select({ o: opportunities }).from(userOpportunities).innerJoin(opportunities, eq(opportunities.id, userOpportunities.opportunityId)).where(and(eq(userOpportunities.userId, uid), eq(userOpportunities.saved, true), isNotNull(opportunities.deadline), inArray(opportunities.status, ["OPEN", "UPCOMING", "UNCLEAR"])));
  for (const { o } of saved) if (!apps.some((a) => a.opportunityId === o.id)) ev.push({ uid: `opp-${o.id}`, date: o.deadline!, title: `Deadline: ${o.title}`, url: o.officialUrl ?? undefined });
  for (const e of await db.select().from(academicEvents).where(and(eq(academicEvents.userId, uid), gte(academicEvents.dueAt, since)))) ev.push({ uid: `acad-${e.id}`, date: e.dueAt, title: `${e.kind === "EXAM" || e.kind === "MIDTERM" ? "Exam" : "Due"}: ${e.title}` });
  const now = new Date();
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Career Command Center//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Career deadlines",
    ...ev.flatMap((e) => ["BEGIN:VEVENT", `UID:${e.uid}@career-command-center`, `DTSTAMP:${stamp(now)}`, `DTSTART;VALUE=DATE:${day(e.date)}`, `SUMMARY:${esc(e.title)}`, ...(e.url ? [`URL:${e.url}`] : []), "END:VEVENT"]),
    "END:VCALENDAR"].join("\r\n");
  return new Response(body, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store" } });
}
