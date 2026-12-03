/**
 * Academic workload model — protects GPA by estimating how many hours remain
 * for career work this week and flagging crunch periods (exams, heavy weeks).
 */
import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { academicEvents, courses, settings } from "@/db/schema";

export interface AcademicLoad {
  weeklyCourseHours: number;
  next14DaysEventHours: number;
  upcoming: (typeof academicEvents.$inferSelect & { courseName?: string | null })[];
  examsWithin14Days: number;
  crunch: boolean;
  capacityHours: number;
  availableCareerHours: number;
  advice: string;
}

export async function academicLoad(userId: string, now = new Date()): Promise<AcademicLoad> {
  const in14 = new Date(now.getTime() + 14 * 86_400_000);
  const [cs, evs, st] = await Promise.all([
    db.select().from(courses).where(and(eq(courses.userId, userId), eq(courses.active, true))),
    db.query.academicEvents.findMany({ where: and(eq(academicEvents.userId, userId), eq(academicEvents.done, false), gte(academicEvents.dueAt, now), lte(academicEvents.dueAt, in14)), with: { course: true }, orderBy: (e, { asc }) => [asc(e.dueAt)] }),
    db.query.settings.findFirst({ where: eq(settings.userId, userId) }),
  ]);
  const weeklyCourseHours = cs.reduce((s, c) => s + c.weeklyHours, 0);
  const eventHours = evs.reduce((s, e) => s + e.hours, 0);
  const exams = evs.filter((e) => ["EXAM", "MIDTERM"].includes(e.kind)).length;
  const capacity = (st?.weeklyStudyHours ?? 35) + (st?.weeklyCareerHours ?? 8);
  const thisWeekAcademic = weeklyCourseHours + eventHours / 2;
  const available = Math.max(0, Math.round(capacity - thisWeekAcademic));
  const careerBudget = Math.min(st?.weeklyCareerHours ?? 8, available);
  const crunch = exams > 0 || thisWeekAcademic > (st?.weeklyStudyHours ?? 35);
  return {
    weeklyCourseHours, next14DaysEventHours: eventHours,
    upcoming: evs.map((e) => ({ ...e, courseName: e.course?.name ?? null })),
    examsWithin14Days: exams, crunch, capacityHours: capacity, availableCareerHours: careerBudget,
    advice: crunch
      ? `Crunch period: ${exams} exam(s) in the next 14 days and ~${Math.round(thisWeekAcademic)}h of academic load this week. Only Critical career tasks are recommended; optional work is paused.`
      : `Normal week: ~${Math.round(thisWeekAcademic)}h academic load; ~${careerBudget}h available for career work.`,
  };
}
