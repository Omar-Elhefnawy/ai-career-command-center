"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cvVersions, opportunities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { loadProfileBundle } from "@/lib/profile";
import { tailorCv } from "@/lib/cv/tailor";
import { buildMasterCv } from "@/lib/cv/model";
import { checkIntegrity } from "@/lib/cv/tailor";
import { TRACKS, type Track } from "@/lib/taxonomy";

const TRACK_CV: Record<Track, "DIGITAL_IC" | "SEMICONDUCTOR" | "EMBEDDED" | "HARDWARE" | "RESEARCH_GRAD"> = { DIGITAL_IC: "DIGITAL_IC", SEMICONDUCTOR: "SEMICONDUCTOR", EMBEDDED: "EMBEDDED", HARDWARE: "HARDWARE", RESEARCH: "RESEARCH_GRAD", MASTERS: "RESEARCH_GRAD" };

export async function generateCv(fd: FormData) {
  const u = await requireUser();
  const d = z.object({ target: z.string().min(1), useLLM: z.string().optional() }).parse(Object.fromEntries(fd));
  const b = await loadProfileBundle(u.id);
  if (!b.verifiedItems.length) throw new Error("Verify at least one Master CV record first — CVs are built only from verified data.");
  let result, name: string, track: (typeof cvVersions.$inferInsert)["track"], opportunityId: string | null = null;
  if (d.target.startsWith("opp:")) {
    const o = await db.query.opportunities.findFirst({ where: eq(opportunities.id, d.target.slice(4)) });
    if (!o) throw new Error("Opportunity not found");
    result = await tailorCv(b, { kind: "opportunity", opportunity: o }, { useLLM: d.useLLM === "on" });
    name = `${o.organization} — ${o.title}`.slice(0, 160);
    track = "TAILORED";
    opportunityId = o.id;
  } else {
    const t = d.target.replace("track:", "") as Track;
    if (!(t in TRACKS)) throw new Error("Unknown track");
    result = await tailorCv(b, { kind: "track", track: t }, { useLLM: d.useLLM === "on" });
    name = `${TRACKS[t].label} CV`;
    track = TRACK_CV[t];
  }
  const prev = await db.select({ version: cvVersions.version, id: cvVersions.id }).from(cvVersions).where(and(eq(cvVersions.userId, u.id), eq(cvVersions.name, name))).orderBy(desc(cvVersions.version)).limit(1);
  const [row] = await db.insert(cvVersions).values({ userId: u.id, name, track, opportunityId, parentId: prev[0]?.id ?? null, version: (prev[0]?.version ?? 0) + 1, content: result.cv, changes: result.changes, keywords: result.keywords, integrity: result.integrity, generator: result.generator }).returning();
  redirect(`/cv/versions/${row.id}`);
}

export async function snapshotMaster() {
  const u = await requireUser();
  const b = await loadProfileBundle(u.id);
  const cv = buildMasterCv(b);
  const prev = await db.select({ version: cvVersions.version, id: cvVersions.id }).from(cvVersions).where(and(eq(cvVersions.userId, u.id), eq(cvVersions.track, "MASTER"))).orderBy(desc(cvVersions.version)).limit(1);
  const [row] = await db.insert(cvVersions).values({ userId: u.id, name: "Master CV", track: "MASTER", parentId: prev[0]?.id ?? null, version: (prev[0]?.version ?? 0) + 1, content: cv, integrity: checkIntegrity(cv, b), generator: "RULES", changes: [] }).returning();
  redirect(`/cv/versions/${row.id}`);
}

/** Approval is required before a CV can be attached to a submitted application. */
export async function approveCv(id: string) {
  const u = await requireUser();
  const v = await db.query.cvVersions.findFirst({ where: and(eq(cvVersions.id, id), eq(cvVersions.userId, u.id)) });
  if (!v) throw new Error("Not found");
  if (v.integrity && (v.integrity as { ok: boolean }).ok === false) throw new Error("Resolve integrity issues before approving.");
  await db.update(cvVersions).set({ status: "APPROVED", approvedAt: new Date() }).where(eq(cvVersions.id, id));
  revalidatePath(`/cv/versions/${id}`);
}
export async function archiveCv(id: string) {
  const u = await requireUser();
  await db.update(cvVersions).set({ status: "ARCHIVED" }).where(and(eq(cvVersions.id, id), eq(cvVersions.userId, u.id)));
  revalidatePath("/cv/tailor");
}
