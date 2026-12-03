/**
 * Activity analysis → proposed profile changes (never applied without approval).
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { activities, profileItems, proposedChanges, skills, skillEvidence, profiles } from "@/db/schema";
import { extractFields, extractSkills, skillDef, TRACKS, type Track } from "@/lib/taxonomy";
import { getLLM, parseJsonReply, INTEGRITY_RULES } from "@/lib/llm";
import { log } from "@/lib/logger";
import { notify } from "@/lib/notify";

type ItemType = (typeof profileItems.$inferInsert)["type"];

export interface ActivityAnalysis {
  relevant: boolean;
  relevanceReason: string;
  skills: string[];
  strengthensCv: boolean;
  tracks: string[];
  missingEvidence: string[];
  cvSection: ItemType;
  suggestedBullets: string[];
  generator: "RULES" | "LLM";
}

const KIND_TO_TYPE: Record<string, ItemType> = {
  PROJECT_MILESTONE: "PROJECT", PROJECT: "PROJECT", SKILL: "PROJECT", COURSE: "COURSE", CERTIFICATE: "CERTIFICATION",
  COMPETITION: "COMPETITION", AWARD: "AWARD", RESEARCH: "RESEARCH", PUBLICATION: "PUBLICATION", INTERNSHIP: "INTERNSHIP",
  LEADERSHIP: "LEADERSHIP", WORKSHOP: "TRAINING", OTHER: "EXTRACURRICULAR",
};

export function analyzeActivityRules(a: { kind: string; title: string; details?: string | null; links?: string[] }): ActivityAnalysis {
  const text = `${a.title}\n${a.details ?? ""}`;
  const found = extractSkills(text);
  const tracks = (Object.keys(TRACKS) as Track[]).filter((t) => found.some((s) => skillDef(s)?.tracks.includes(t)));
  const fields = extractFields(text);
  const relevant = tracks.length > 0 || fields.length > 0 || ["RESEARCH", "PUBLICATION", "INTERNSHIP", "AWARD", "COMPETITION"].includes(a.kind);
  const missing: string[] = [];
  if (!/\d/.test(a.details ?? "")) missing.push("A measurable result (e.g., accuracy, speed, size, placement, users) — only if it really exists");
  if (!a.links?.length) missing.push("A public link (repo, demo video, certificate URL)");
  if ((a.details ?? "").length < 60) missing.push("What you personally did (your role, design decisions, tools)");
  if (["PROJECT_MILESTONE", "PROJECT"].includes(a.kind) && !/test|verif|simulat|measur/i.test(a.details ?? "")) missing.push("How you tested/verified it");
  return {
    relevant,
    relevanceReason: relevant ? `Touches ${[...fields, ...tracks.map((t) => TRACKS[t].label)].slice(0, 4).join(", ") || a.kind.toLowerCase()}.` : "No link to your target fields detected — still recordable as general experience.",
    skills: found,
    strengthensCv: relevant && found.length > 0,
    tracks: tracks.map((t) => TRACKS[t].label),
    missingEvidence: missing,
    cvSection: KIND_TO_TYPE[a.kind] ?? "PROJECT",
    // Rule mode never writes new claims: the suggested bullet is the user's own words.
    suggestedBullets: (a.details ?? "").split(/\n|(?<=\.)\s+/).map((s) => s.trim()).filter((s) => s.length > 15).slice(0, 3),
    generator: "RULES",
  };
}

async function analyzeWithLLM(a: { kind: string; title: string; details?: string | null; links?: string[] }, base: ActivityAnalysis): Promise<ActivityAnalysis> {
  const llm = getLLM();
  if (!llm) return base;
  try {
    const raw = await llm.complete([{ role: "user", content: `Activity (kind ${a.kind}):\nTitle: ${a.title}\nDetails: ${a.details ?? "(none)"}\nLinks: ${(a.links ?? []).join(", ") || "(none)"}\n\nCandidate targets: digital IC design, semiconductor, embedded systems, hardware, funded master's.\nDetected skills: ${base.skills.join(", ") || "none"}\n\nReturn JSON: {"relevanceReason": string, "strengthensCv": boolean, "missingEvidence": string[], "suggestedBullets": string[] (max 3, CV bullet style, strong verb first, ONLY facts present in the details — no numbers unless given)}` }], { system: `You analyse a student's new activity for CV relevance.\n${INTEGRITY_RULES}`, maxTokens: 700, temperature: 0.2 });
    const j = parseJsonReply<Partial<ActivityAnalysis>>(raw);
    return { ...base, relevanceReason: j.relevanceReason ?? base.relevanceReason, strengthensCv: j.strengthensCv ?? base.strengthensCv, missingEvidence: j.missingEvidence?.length ? j.missingEvidence : base.missingEvidence, suggestedBullets: j.suggestedBullets?.length ? guardBullets(j.suggestedBullets, `${a.title} ${a.details ?? ""}`) : base.suggestedBullets, generator: "LLM" };
  } catch (e) {
    await log("warn", "activity", "LLM analysis failed, using rules", e);
    return base;
  }
}

/** Drop bullets that introduce numbers or skills absent from the source text. */
export function guardBullets(bullets: string[], source: string): string[] {
  const srcSkills = new Set(extractSkills(source));
  const srcNums = new Set(source.match(/\d+(\.\d+)?/g) ?? []);
  return bullets.filter((b) => {
    const nums = b.match(/\d+(\.\d+)?/g) ?? [];
    if (nums.some((n) => !srcNums.has(n))) return false;
    return extractSkills(b).every((s) => srcSkills.has(s));
  });
}

export async function analyzeActivity(activityId: string) {
  const a = await db.query.activities.findFirst({ where: eq(activities.id, activityId) });
  if (!a) throw new Error("Activity not found");
  const analysis = await analyzeWithLLM(a, analyzeActivityRules(a));
  await db.update(activities).set({ analysis, analyzedAt: new Date() }).where(eq(activities.id, a.id));
  // Proposed new CV entry
  await db.insert(proposedChanges).values({
    userId: a.userId, activityId: a.id, target: "PROFILE_ITEM", action: "CREATE", origin: analysis.generator === "LLM" ? "AI" : "USER",
    rationale: `${analysis.relevanceReason}${analysis.missingEvidence.length ? ` Missing: ${analysis.missingEvidence.join("; ")}.` : ""}`,
    payload: { type: analysis.cvSection, title: a.title, description: a.details, bullets: analysis.suggestedBullets, skills: analysis.skills, links: a.links, startDate: a.occurredAt },
  });
  // Proposed skill records
  const existing = new Set((await db.select({ name: skills.name }).from(skills).where(eq(skills.userId, a.userId))).map((s) => s.name));
  for (const s of analysis.skills.filter((x) => !existing.has(x))) {
    await db.insert(proposedChanges).values({ userId: a.userId, activityId: a.id, target: "SKILL", action: "CREATE", origin: "AI", rationale: `Detected in "${a.title}". Confirm you actually used ${s} here.`, payload: { name: s, category: skillDef(s)?.category ?? "TOOL", level: a.kind === "COURSE" ? "LEARNING" : "DEMONSTRATED" } });
  }
  if (analysis.strengthensCv) await notify({ userId: a.userId, type: "PROFILE_SUGGESTION", title: `CV update suggested: ${a.title}`, body: analysis.relevanceReason, link: "/cv?tab=pending", dedupeKey: `act:${a.id}` });
  return analysis;
}

/** Apply an approved change. Approved records become VERIFIED. */
export async function decideChange(userId: string, changeId: string, approve: boolean, edits?: Record<string, unknown>) {
  const c = await db.query.proposedChanges.findFirst({ where: and(eq(proposedChanges.id, changeId), eq(proposedChanges.userId, userId)) });
  if (!c || c.status !== "PENDING") throw new Error("Change not found or already decided");
  if (approve) {
    const p = { ...(c.payload as Record<string, unknown>), ...(edits ?? {}) };
    if (c.target === "PROFILE_ITEM" && c.action === "CREATE") {
      const [item] = await db.insert(profileItems).values({
        userId, type: p.type as ItemType, title: String(p.title), organization: (p.organization as string) ?? null, description: (p.description as string) ?? null,
        bullets: (p.bullets as string[]) ?? [], skills: (p.skills as string[]) ?? [], links: (p.links as string[]) ?? [], metrics: (p.metrics as string[]) ?? [],
        startDate: p.startDate ? new Date(String(p.startDate)) : null, status: "VERIFIED", origin: c.origin === "GITHUB" ? "GITHUB" : "USER", originNote: `Approved from ${c.origin.toLowerCase()} suggestion`,
      }).returning();
      await linkSkillEvidence(userId, item.id, item.skills);
    } else if (c.target === "PROFILE_ITEM" && c.action === "UPDATE" && c.targetId) {
      await db.update(profileItems).set({ ...(p as object), status: "VERIFIED" }).where(and(eq(profileItems.id, c.targetId), eq(profileItems.userId, userId)));
    } else if (c.target === "SKILL") {
      await db.insert(skills).values({ userId, name: String(p.name), category: String(p.category ?? "TOOL"), level: (p.level as "DEMONSTRATED") ?? "DEMONSTRATED", status: "VERIFIED", origin: "USER" })
        .onConflictDoUpdate({ target: [skills.userId, skills.name], set: { level: (p.level as "DEMONSTRATED") ?? "DEMONSTRATED", status: "VERIFIED" } });
    } else if (c.target === "PROFILE") {
      await db.update(profiles).set(p as object).where(eq(profiles.userId, userId));
    }
  }
  await db.update(proposedChanges).set({ status: approve ? "APPROVED" : "REJECTED", decidedAt: new Date() }).where(eq(proposedChanges.id, changeId));
}

export async function linkSkillEvidence(userId: string, itemId: string, names: string[]) {
  for (const n of names) {
    const s = await db.query.skills.findFirst({ where: and(eq(skills.userId, userId), eq(skills.name, n)) });
    if (s) await db.insert(skillEvidence).values({ skillId: s.id, itemId }).onConflictDoNothing();
  }
}

export async function pendingChangeCount(userId: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(proposedChanges).where(and(eq(proposedChanges.userId, userId), eq(proposedChanges.status, "PENDING")));
  return r.n;
}
