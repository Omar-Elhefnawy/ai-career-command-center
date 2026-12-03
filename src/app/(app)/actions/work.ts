"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { academicEvents, activities, appDocuments, applications, courses, cvVersions, notifications, opportunities, settings, skillGaps, tasks, users } from "@/db/schema";
import { requireUser, verifyPassword } from "@/lib/auth";
import { analyzeActivity } from "@/lib/activity";
import { generateDocument, DOC_LABEL, type DocKind } from "@/lib/documents";
import { loadProfileBundle } from "@/lib/profile";
import { ROADMAP } from "@/lib/intel/roadmap";
import { notify } from "@/lib/notify";
import { deleteSamples } from "@/lib/seed-data";
import { generateMonthlyReport, generateWeeklyReport } from "@/lib/reports";
import { enqueue } from "@/lib/jobs/queue";
import { csv, formObj, lines, optDate, optNum } from "./common";

// ── Tasks ──────────────────────────────────────────────
const TaskSchema = z.object({ title: z.string().min(1).max(300), details: z.string().max(2000).optional(), priority: z.enum(["CRITICAL", "IMPORTANT", "OPTIONAL"]).default("IMPORTANT"), dueAt: optDate, estHours: optNum, source: z.string().max(30).optional() });
export async function addTask(fd: FormData) {
  const u = await requireUser();
  const d = TaskSchema.parse(formObj(fd));
  await db.insert(tasks).values({ ...d, userId: u.id, source: d.source ?? "USER" });
  revalidatePath("/", "layout");
}
export async function setTaskStatus(id: string, status: "TODO" | "IN_PROGRESS" | "DONE" | "DROPPED") {
  const u = await requireUser();
  await db.update(tasks).set({ status, completedAt: status === "DONE" ? new Date() : null }).where(and(eq(tasks.id, id), eq(tasks.userId, u.id)));
  revalidatePath("/", "layout");
}

// ── Activities ─────────────────────────────────────────
const ActSchema = z.object({ kind: z.enum(["PROJECT_MILESTONE", "PROJECT", "SKILL", "COURSE", "CERTIFICATE", "COMPETITION", "AWARD", "RESEARCH", "PUBLICATION", "INTERNSHIP", "LEADERSHIP", "WORKSHOP", "OTHER"]), title: z.string().min(2).max(200), details: z.string().max(4000).optional(), occurredAt: optDate, links: z.string().optional() });
export async function logActivity(fd: FormData) {
  const u = await requireUser();
  const d = ActSchema.parse(formObj(fd));
  const [a] = await db.insert(activities).values({ userId: u.id, kind: d.kind, title: d.title, details: d.details, occurredAt: d.occurredAt ?? new Date(), links: lines(d.links) }).returning();
  try {
    await analyzeActivity(a.id); // immediate analysis (LLM if configured, rules otherwise)
  } catch {
    await enqueue("ANALYZE_ACTIVITY", { payload: { activityId: a.id } }); // retried by the worker
  }
  if (["AWARD", "CERTIFICATE", "PUBLICATION"].includes(d.kind) || /complet|finish|milestone/i.test(d.title)) await notify({ userId: u.id, type: "MILESTONE", title: `Milestone logged: ${d.title}`, link: "/activities", dedupeKey: `ms:${a.id}` });
  revalidatePath("/", "layout");
}

// ── Roadmap progress ───────────────────────────────────
export async function toggleCriterion(key: string, criterion: string, done: boolean) {
  const u = await requireUser();
  const entry = ROADMAP.find((r) => r.key === key);
  if (!entry || !entry.criteria.includes(criterion)) throw new Error("Unknown criterion");
  const row = await db.query.skillGaps.findFirst({ where: and(eq(skillGaps.userId, u.id), eq(skillGaps.key, key)) });
  const list = new Set(row?.criteriaDone ?? []);
  if (done) list.add(criterion); else list.delete(criterion);
  const progress = Math.round((list.size / entry.criteria.length) * 100);
  const values = { criteriaDone: [...list], progress, status: progress === 100 ? ("DONE" as const) : list.size ? ("IN_PROGRESS" as const) : ("TODO" as const), startedAt: row?.startedAt ?? (list.size ? new Date() : null), completedAt: progress === 100 ? new Date() : null };
  await db.insert(skillGaps).values({ userId: u.id, key, title: entry.title, ...values }).onConflictDoUpdate({ target: [skillGaps.userId, skillGaps.key], set: values });
  if (done) await notify({ userId: u.id, type: "MILESTONE", title: `Roadmap milestone: ${criterion}`, body: `${entry.title} — ${progress}% complete. Log the project in Projects & Activities so it can reach your CV.`, link: "/skills", dedupeKey: `crit:${key}:${criterion}` });
  revalidatePath("/skills");
}
export async function addRoadmapTask(key: string) {
  const u = await requireUser();
  const e = ROADMAP.find((r) => r.key === key);
  if (!e) return;
  const row = await db.query.skillGaps.findFirst({ where: and(eq(skillGaps.userId, u.id), eq(skillGaps.key, key)) });
  const next = e.criteria.find((c) => !(row?.criteriaDone ?? []).includes(c)) ?? e.criteria[0];
  await db.insert(tasks).values({ userId: u.id, title: `${e.title}: ${next}`, details: e.why, priority: "IMPORTANT", source: "ROADMAP", linkType: "ROADMAP", linkId: key, estHours: Math.round(e.effortHours / e.criteria.length) });
  revalidatePath("/", "layout");
}

// ── Applications ───────────────────────────────────────
const STATUSES = ["INTERESTED", "PREPARING", "READY_TO_APPLY", "APPLIED", "ASSESSMENT", "INTERVIEW", "ACCEPTED", "REJECTED", "WITHDRAWN"] as const;
const AppSchema = z.object({
  id: z.string().optional(), organization: z.string().min(1).max(200), position: z.string().min(1).max(250), kind: z.enum(["APPLICATION", "LAB_OUTREACH"]).default("APPLICATION"), link: z.string().url().optional(),
  deadline: optDate, status: z.enum(STATUSES).default("INTERESTED"), appliedAt: optDate, followUpAt: optDate, interviewDates: z.string().optional(), result: z.string().max(200).optional(),
  feedback: z.string().max(4000).optional(), feedbackConfirmed: z.string().optional(), lessons: z.string().max(4000).optional(), notes: z.string().max(4000).optional(),
  contactName: z.string().max(120).optional(), contactEmail: z.string().email().optional(), cvVersionId: z.string().optional(), documents: z.string().optional(),
});
export async function saveApplication(fd: FormData) {
  const u = await requireUser();
  const d = AppSchema.parse(formObj(fd));
  if (d.cvVersionId) {
    const v = await db.query.cvVersions.findFirst({ where: and(eq(cvVersions.id, d.cvVersionId), eq(cvVersions.userId, u.id)) });
    if (!v) throw new Error("CV version not found");
    if (["APPLIED", "ASSESSMENT", "INTERVIEW", "ACCEPTED"].includes(d.status) && v.status !== "APPROVED") throw new Error("Approve the CV version before marking the application as submitted.");
  }
  const prev = d.id ? await db.query.applications.findFirst({ where: and(eq(applications.id, d.id), eq(applications.userId, u.id)) }) : null;
  const docNames = csv(d.documents);
  const requiredDocuments = docNames.length ? docNames.map((name) => ({ name, done: prev?.requiredDocuments?.find((x) => x.name === name)?.done ?? false })) : prev?.requiredDocuments ?? null;
  const values = {
    organization: d.organization, position: d.position, kind: d.kind, link: d.link ?? null, deadline: d.deadline, status: d.status,
    appliedAt: d.appliedAt ?? (d.status === "APPLIED" && !prev?.appliedAt ? new Date() : prev?.appliedAt ?? null), followUpAt: d.followUpAt,
    interviewDates: lines(d.interviewDates).map((s) => new Date(s)).filter((x) => !Number.isNaN(x.getTime())),
    result: d.result ?? null, feedback: d.feedback ?? null, feedbackConfirmed: d.feedbackConfirmed === "on", lessons: d.lessons ?? null, notes: d.notes ?? null,
    contactName: d.contactName ?? null, contactEmail: d.contactEmail ?? null, cvVersionId: d.cvVersionId ?? null, requiredDocuments,
  };
  if (prev) await db.update(applications).set(values).where(eq(applications.id, prev.id));
  else {
    const [a] = await db.insert(applications).values({ ...values, userId: u.id }).returning();
    redirect(`/applications/${a.id}`);
  }
  revalidatePath("/applications");
  revalidatePath(`/applications/${prev.id}`);
}
export async function toggleDoc(appId: string, name: string, done: boolean) {
  const u = await requireUser();
  const a = await db.query.applications.findFirst({ where: and(eq(applications.id, appId), eq(applications.userId, u.id)) });
  if (!a) return;
  await db.update(applications).set({ requiredDocuments: (a.requiredDocuments ?? []).map((x) => (x.name === name ? { ...x, done } : x)) }).where(eq(applications.id, appId));
  revalidatePath(`/applications/${appId}`);
}
export async function setApplicationStatus(id: string, status: (typeof STATUSES)[number]) {
  const u = await requireUser();
  await db.update(applications).set({ status, ...(status === "APPLIED" ? { appliedAt: new Date() } : {}) }).where(and(eq(applications.id, id), eq(applications.userId, u.id)));
  revalidatePath("/applications");
}

export async function generateDoc(fd: FormData) {
  const u = await requireUser();
  const d = z.object({ applicationId: z.string().optional(), opportunityId: z.string().optional(), kind: z.enum(["COVER_LETTER", "MOTIVATION_LETTER", "PERSONAL_STATEMENT", "QUESTION_ANSWER", "INTERVIEW_PREP", "OUTREACH_EMAIL"]), question: z.string().max(1000).optional(), professor: z.string().max(120).optional(), labName: z.string().max(200).optional() }).parse(formObj(fd));
  const o = d.opportunityId ? await db.query.opportunities.findFirst({ where: eq(opportunities.id, d.opportunityId) }) : null;
  const r = await generateDocument(d.kind as DocKind, await loadProfileBundle(u.id), o ?? null, d);
  await db.insert(appDocuments).values({ userId: u.id, applicationId: d.applicationId ?? null, opportunityId: o?.id ?? null, kind: d.kind, title: `${DOC_LABEL[d.kind as DocKind]}${o ? ` — ${o.organization}` : ""}`, content: r.content, sourceItemIds: r.sourceItemIds, generator: r.generator });
  revalidatePath(`/applications/${d.applicationId}`);
}
export async function saveDocContent(fd: FormData) {
  const u = await requireUser();
  const d = z.object({ id: z.string(), content: z.string().max(30000), approve: z.string().optional() }).parse(Object.fromEntries(fd));
  const doc = await db.query.appDocuments.findFirst({ where: and(eq(appDocuments.id, d.id), eq(appDocuments.userId, u.id)) });
  if (!doc) return;
  await db.update(appDocuments).set({ content: d.content, ...(d.approve ? { status: "APPROVED" as const } : {}) }).where(eq(appDocuments.id, d.id));
  revalidatePath(`/applications/${doc.applicationId}`);
}

// ── Academic ───────────────────────────────────────────
const CourseSchema = z.object({ code: z.string().max(30).optional(), name: z.string().min(1).max(160), creditHours: z.coerce.number().int().min(0).max(12), semester: z.string().min(1).max(60), targetGrade: z.string().max(5).optional(), weeklyHours: z.coerce.number().int().min(0).max(40), difficulty: z.coerce.number().int().min(1).max(5) });
export async function addCourse(fd: FormData) {
  const u = await requireUser();
  await db.insert(courses).values({ ...CourseSchema.parse(formObj(fd)), userId: u.id });
  revalidatePath("/academic");
}
export async function updateCourse(fd: FormData) {
  const u = await requireUser();
  const d = z.object({ id: z.string(), currentMark: optNum, finalGrade: z.string().max(5).optional(), active: z.string().optional() }).parse(formObj(fd));
  await db.update(courses).set({ currentMark: d.currentMark, finalGrade: d.finalGrade ?? null, active: d.active === "on" }).where(and(eq(courses.id, d.id), eq(courses.userId, u.id)));
  revalidatePath("/academic");
}
export async function deleteCourse(id: string) {
  const u = await requireUser();
  await db.delete(courses).where(and(eq(courses.id, id), eq(courses.userId, u.id)));
  revalidatePath("/academic");
}
const EventSchema = z.object({ courseId: z.string().optional(), kind: z.enum(["EXAM", "MIDTERM", "ASSIGNMENT", "PROJECT", "QUIZ", "STUDY_BLOCK", "EXTRACURRICULAR"]), title: z.string().min(1).max(200), dueAt: z.string().transform((s) => new Date(s)), hours: z.coerce.number().min(0).max(200), weight: optNum });
export async function addEvent(fd: FormData) {
  const u = await requireUser();
  await db.insert(academicEvents).values({ ...EventSchema.parse(formObj(fd)), userId: u.id });
  revalidatePath("/academic");
}
export async function toggleEvent(id: string, done: boolean) {
  const u = await requireUser();
  await db.update(academicEvents).set({ done }).where(and(eq(academicEvents.id, id), eq(academicEvents.userId, u.id)));
  revalidatePath("/academic");
}

// ── Settings, notifications, data ──────────────────────
const SettingsSchema = z.object({
  scanFrequencyHours: z.coerce.number().int().min(1).max(24 * 14), emailNotifications: z.string().optional(), notificationEmail: z.string().email().optional(),
  weeklyStudyHours: z.coerce.number().int().min(0).max(100), weeklyCareerHours: z.coerce.number().int().min(0).max(60), targetGpa: z.coerce.number().min(0).max(5),
  minScoreToNotify: z.coerce.number().int().min(0).max(100), deadlineReminderDays: z.string(), priorityOrganizations: z.string().optional(), llmEnabled: z.string().optional(), applyToSources: z.string().optional(),
});
export async function saveSettings(fd: FormData) {
  const u = await requireUser();
  const d = SettingsSchema.parse(formObj(fd));
  const reminder = csv(d.deadlineReminderDays).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 90);
  await db.update(settings).set({ scanFrequencyHours: d.scanFrequencyHours, emailNotifications: d.emailNotifications === "on", notificationEmail: d.notificationEmail ?? null, weeklyStudyHours: d.weeklyStudyHours, weeklyCareerHours: d.weeklyCareerHours, targetGpa: d.targetGpa, minScoreToNotify: d.minScoreToNotify, deadlineReminderDays: reminder.length ? reminder : [14, 7, 3, 1], priorityOrganizations: csv(d.priorityOrganizations), llmEnabled: d.llmEnabled === "on" }).where(eq(settings.userId, u.id));
  if (d.applyToSources === "on") {
    const { sources } = await import("@/db/schema");
    await db.update(sources).set({ frequencyHours: d.scanFrequencyHours });
  }
  revalidatePath("/settings");
}
export async function markAllRead() {
  const u = await requireUser();
  await db.update(notifications).set({ read: true }).where(eq(notifications.userId, u.id));
  revalidatePath("/", "layout");
}
export async function markRead(id: string) {
  const u = await requireUser();
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.id, id), eq(notifications.userId, u.id)));
  revalidatePath("/", "layout");
}
export async function removeSampleData() {
  const u = await requireUser();
  await deleteSamples(u.id);
  revalidatePath("/", "layout");
}
export async function runReport(kind: "WEEKLY" | "MONTHLY") {
  const u = await requireUser();
  const r = kind === "WEEKLY" ? await generateWeeklyReport(u.id) : await generateMonthlyReport(u.id);
  redirect(`/reports/${r.id}`);
}
export async function sendTestEmail() {
  const u = await requireUser();
  const ok = await notify({ userId: u.id, type: "SYSTEM", title: "Test notification", body: "If email is configured, this also arrives in your inbox.", dedupeKey: `test:${Date.now()}` });
  void ok;
  revalidatePath("/settings");
}
/** Permanently delete the account and all personal data (requires password). */
export async function deleteAllData(fd: FormData) {
  const u = await requireUser();
  const pw = String(fd.get("password") ?? "");
  if (String(fd.get("confirm")) !== "DELETE" || !(await verifyPassword(pw, u.passwordHash))) throw new Error("Type DELETE and enter your password to confirm.");
  await db.delete(users).where(eq(users.id, u.id)); // cascades to all user-owned rows
  redirect("/setup");
}
