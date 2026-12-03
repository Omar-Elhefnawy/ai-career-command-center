"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { applications, opportunities, opportunitySnapshots, sources, userOpportunities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { normalize } from "@/lib/opportunities/normalize";
import { applyScore, rescoreAll } from "@/lib/opportunities/ingest";
import { loadProfileBundle } from "@/lib/profile";
import { enqueue, drain } from "@/lib/jobs/queue";
import { handlers } from "@/lib/jobs/handlers";
import { formObj, optDate } from "./common";

async function setFlag(opportunityId: string, patch: { saved?: boolean; dismissed?: boolean; seen?: boolean }) {
  const u = await requireUser();
  await db.insert(userOpportunities).values({ userId: u.id, opportunityId, ...patch }).onConflictDoUpdate({ target: [userOpportunities.userId, userOpportunities.opportunityId], set: patch });
  revalidatePath("/opportunities");
  revalidatePath(`/opportunities/${opportunityId}`);
}
export async function toggleSave(id: string, saved: boolean) { await setFlag(id, { saved }); }
export async function toggleDismiss(id: string, dismissed: boolean) { await setFlag(id, { dismissed }); }

const ManualSchema = z.object({
  title: z.string().min(2).max(250), organization: z.string().min(1).max(200), officialUrl: z.string().url().optional(), location: z.string().max(160).optional(),
  category: z.string().optional(), deadline: optDate, description: z.string().max(20000).optional(), verifiedOfficial: z.string().optional(),
});

/** Add an opportunity you found yourself; the same normalisation, eligibility and scoring runs on it. */
export async function addManualOpportunity(fd: FormData) {
  const u = await requireUser();
  const d = ManualSchema.parse(formObj(fd));
  const row = normalize({
    title: d.title, organization: d.organization, officialUrl: d.officialUrl, sourceUrl: d.officialUrl, location: d.location, description: d.description,
    deadline: d.deadline ?? undefined, deadlineText: d.deadline ? "Entered manually" : undefined, category: d.category || undefined,
    status: d.deadline && d.deadline < new Date() ? "CLOSED" : "OPEN", verification: d.verifiedOfficial === "on" ? "OFFICIAL" : "UNVERIFIED",
  });
  const [o] = await db.insert(opportunities).values({ ...row, manual: true, lastVerifiedAt: d.verifiedOfficial === "on" ? new Date() : null }).onConflictDoUpdate({ target: opportunities.fingerprint, set: { ...row, lastSeenAt: new Date() } }).returning();
  await db.insert(opportunitySnapshots).values({ opportunityId: o.id, changeType: "DISCOVERED", after: { title: o.title, manual: true } });
  await applyScore(o, await loadProfileBundle(u.id));
  redirect(`/opportunities/${o.id}`);
}

export async function markVerified(id: string) {
  await requireUser();
  await db.update(opportunities).set({ verification: "OFFICIAL", lastVerifiedAt: new Date() }).where(eq(opportunities.id, id));
  revalidatePath(`/opportunities/${id}`);
}

export async function setOpportunityStatus(id: string, status: "OPEN" | "UPCOMING" | "CLOSED" | "UNCLEAR") {
  const u = await requireUser();
  const o = await db.query.opportunities.findFirst({ where: eq(opportunities.id, id) });
  if (!o) return;
  await db.update(opportunities).set({ status, lastChangedAt: new Date() }).where(eq(opportunities.id, id));
  await db.insert(opportunitySnapshots).values({ opportunityId: id, changeType: "STATUS_CHANGED", changedFields: ["status"], before: { status: o.status }, after: { status, by: "user" } });
  await applyScore({ ...o, status }, await loadProfileBundle(u.id));
  revalidatePath(`/opportunities/${id}`);
}

export async function startApplication(opportunityId: string) {
  const u = await requireUser();
  const o = await db.query.opportunities.findFirst({ where: eq(opportunities.id, opportunityId) });
  if (!o) throw new Error("Not found");
  const existing = await db.query.applications.findFirst({ where: and(eq(applications.userId, u.id), eq(applications.opportunityId, o.id)) });
  if (existing) redirect(`/applications/${existing.id}`);
  const docs = /RESEARCH|SUMMER|FELLOWSHIP|MASTERS|SCHOLARSHIP/.test(o.category) ? ["CV", "Motivation letter", "Transcript", "Referee contacts"] : ["Tailored CV", "Cover letter"];
  const [a] = await db.insert(applications).values({ userId: u.id, opportunityId: o.id, organization: o.organization, position: o.title, link: o.officialUrl, deadline: o.deadline, status: "PREPARING", requiredDocuments: docs.map((name) => ({ name, done: false })) }).returning();
  await setFlag(o.id, { saved: true });
  redirect(`/applications/${a.id}`);
}

export async function rescoreNow() {
  const u = await requireUser();
  await rescoreAll(u.id);
  revalidatePath("/opportunities");
}

/** Queue a scan and immediately process it (bounded) so the UI reflects the result. */
export async function runSourceNow(sourceId: string) {
  await requireUser();
  await enqueue("SCAN_SOURCE", { sourceId, dedupe: true });
  await drain(`web:${process.pid}`, handlers, 45_000);
  revalidatePath("/settings/sources");
  revalidatePath("/opportunities");
}

const SourceSchema = z.object({
  id: z.string().optional(), name: z.string().min(1).max(160), type: z.enum(["GREENHOUSE", "LEVER", "SMARTRECRUITERS", "RSS", "PAGE_WATCH", "CLAUDE_WEB_SEARCH"]),
  organization: z.string().max(160).optional(), url: z.string().url(), slug: z.string().max(120).optional(), query: z.string().max(200).optional(),
  frequencyHours: z.coerce.number().int().min(1).max(24 * 30), official: z.string().optional(), enabled: z.string().optional(), queries: z.string().optional(),
});
export async function saveSource(fd: FormData) {
  await requireUser();
  const d = SourceSchema.parse(formObj(fd));
  const config: Record<string, unknown> = {};
  if (d.slug) config.slug = d.slug;
  if (d.query) config.query = d.query;
  if (d.queries) config.queries = d.queries.split(/\n/).map((s) => s.trim()).filter(Boolean);
  if (["GREENHOUSE", "LEVER", "SMARTRECRUITERS"].includes(d.type) && !d.slug) throw new Error("This source type needs the board slug / company id");
  const values = { name: d.name, type: d.type, organization: d.organization ?? null, url: d.url, frequencyHours: d.frequencyHours, official: d.official === "on", enabled: d.enabled === "on", config };
  if (d.id) {
    const prev = await db.query.sources.findFirst({ where: eq(sources.id, d.id) });
    await db.update(sources).set({ ...values, config: { ...((prev?.config as object) ?? {}), ...config } }).where(eq(sources.id, d.id));
  } else await db.insert(sources).values(values);
  revalidatePath("/settings/sources");
}
export async function toggleSource(id: string, enabled: boolean) {
  await requireUser();
  await db.update(sources).set({ enabled, ...(enabled ? { failureCount: 0 } : {}) }).where(eq(sources.id, id));
  revalidatePath("/settings/sources");
}
export async function deleteSource(id: string) {
  await requireUser();
  await db.delete(sources).where(eq(sources.id, id));
  revalidatePath("/settings/sources");
}
