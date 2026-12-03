/**
 * Ingest scan results: dedupe by fingerprint, detect changes, keep history
 * snapshots, close postings removed from a board, expire past deadlines,
 * rescore, and notify on things that matter.
 */
import { and, eq, inArray, lt, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { opportunities, opportunitySnapshots, sources, type NewOpportunity, type Opportunity, type Source } from "@/db/schema";
import { loadProfileBundle, type ProfileBundle } from "@/lib/profile";
import { notify } from "@/lib/notify";
import { normalize, contentHash } from "./normalize";
import { scoreOpportunity } from "./scoring";
import type { SourceScanResult } from "./types";

const TRACKED: (keyof NewOpportunity)[] = ["title", "deadline", "status", "funding", "eligibility", "requiredSkills", "description", "opensAt"];

function changedFields(before: Opportunity, after: NewOpportunity): string[] {
  const out: string[] = [];
  for (const k of TRACKED) {
    const a = before[k as keyof Opportunity];
    const b = after[k];
    // Eligibility is compared on its meaning (rule + parameters), not on the quoted evidence text.
    const elig = (v: unknown) => JSON.stringify(((v as { key: string; requirement: string; params?: unknown }[] | null) ?? []).map((r) => [r.key, r.requirement, r.params ?? null]).sort());
    const norm = (v: unknown) => (k === "eligibility" ? elig(v) : v instanceof Date ? v.toISOString() : JSON.stringify(v ?? null));
    if (b !== undefined && norm(a) !== norm(b)) out.push(k);
  }
  return out;
}

function changeType(fields: string[], before: Opportunity, after: NewOpportunity): string {
  if (fields.includes("status") && (before.status === "CLOSED" || before.status === "EXPIRED") && after.status === "OPEN") return "REOPENED";
  if (fields.includes("eligibility")) return "ELIGIBILITY_CHANGED";
  if (fields.includes("deadline")) return "DEADLINE_CHANGED";
  if (fields.includes("status")) return "STATUS_CHANGED";
  return "UPDATED";
}

export async function applyScore(o: Opportunity, b: ProfileBundle) {
  const s = scoreOpportunity(o, b);
  await db.update(opportunities).set({ score: s.score, eligibilityVerdict: s.verdict, scoreBreakdown: s.breakdown, explanation: s.explanation, scoredAt: new Date() }).where(eq(opportunities.id, o.id));
  return s;
}

export interface IngestStats { found: number; created: number; updated: number; unchanged: number; closedRemoved: number; notified: number }

export async function ingestScan(src: Source, res: SourceScanResult, ownerId: string): Promise<IngestStats> {
  const b = await loadProfileBundle(ownerId);
  const minScore = b.settings?.minScoreToNotify ?? 60;
  const stats: IngestStats = { found: res.items.length, created: 0, updated: 0, unchanged: 0, closedRemoved: 0, notified: 0 };
  const seen: string[] = [];
  const now = new Date();

  for (const raw of res.items) {
    const row = normalize(raw, src.id);
    seen.push(row.fingerprint);
    const existing = await db.query.opportunities.findFirst({ where: eq(opportunities.fingerprint, row.fingerprint) });
    if (!existing) {
      const [created] = await db.insert(opportunities).values({ ...row, lastVerifiedAt: row.verification === "OFFICIAL" ? now : null }).returning();
      await db.insert(opportunitySnapshots).values({ opportunityId: created.id, changeType: "DISCOVERED", after: { title: created.title, deadline: created.deadline, status: created.status } });
      const s = await applyScore(created, b);
      stats.created++;
      if (s.score >= minScore && s.verdict !== "INELIGIBLE" && created.status !== "CLOSED") {
        const isSch = /SCHOLARSHIP|FELLOWSHIP|MASTERS/.test(created.category);
        if (await notify({ userId: ownerId, type: isSch ? "SCHOLARSHIP_OPEN" : "NEW_OPPORTUNITY", title: `${isSch ? "Scholarship" : "New match"}: ${created.title} — ${created.organization}`, body: `Score ${s.score}/100 · ${s.verdict.replace("_", " ").toLowerCase()}. ${s.explanation.whyRelevant[0] ?? ""}`, link: `/opportunities/${created.id}`, dedupeKey: `new:${created.fingerprint}` })) stats.notified++;
      }
      continue;
    }
    const hash = contentHash(row);
    const updates: Partial<NewOpportunity> = { lastSeenAt: now, ...(row.verification === "OFFICIAL" ? { lastVerifiedAt: now } : {}) };
    if (hash === existing.contentHash && existing.status === row.status) {
      await db.update(opportunities).set(updates).where(eq(opportunities.id, existing.id));
      stats.unchanged++;
      continue;
    }
    const fields = changedFields(existing, row);
    if (!fields.length) {
      await db.update(opportunities).set({ ...updates, contentHash: hash, eligibility: row.eligibility }).where(eq(opportunities.id, existing.id));
      stats.unchanged++;
      continue;
    }
    const type = changeType(fields, existing, row);
    const { fingerprint: _f, ...rest } = row;
    const [after] = await db.update(opportunities).set({ ...rest, ...updates, lastChangedAt: now }).where(eq(opportunities.id, existing.id)).returning();
    await db.insert(opportunitySnapshots).values({
      opportunityId: existing.id, changeType: type, changedFields: fields,
      before: Object.fromEntries(fields.map((f) => [f, existing[f as keyof Opportunity]])),
      after: Object.fromEntries(fields.map((f) => [f, after[f as keyof Opportunity]])),
    });
    const s = await applyScore(after, b);
    stats.updated++;
    if (["REOPENED", "ELIGIBILITY_CHANGED", "DEADLINE_CHANGED"].includes(type) && s.score >= minScore - 10) {
      const titles: Record<string, string> = { REOPENED: "Reopened", ELIGIBILITY_CHANGED: "Eligibility changed", DEADLINE_CHANGED: "Deadline changed" };
      if (await notify({ userId: ownerId, type: type === "ELIGIBILITY_CHANGED" ? "ELIGIBILITY_CHANGE" : "NEW_OPPORTUNITY", title: `${titles[type]}: ${after.title}`, body: `Changed: ${fields.join(", ")}`, link: `/opportunities/${after.id}`, dedupeKey: `${type}:${after.id}:${hash.slice(0, 12)}` })) stats.notified++;
    }
  }

  // Postings that vanished from a complete official list are closed (history kept).
  if (res.complete) {
    const gone = await db.select().from(opportunities).where(and(eq(opportunities.sourceId, src.id), inArray(opportunities.status, ["OPEN", "UNCLEAR"]), seen.length ? notInArray(opportunities.fingerprint, seen) : sql`true`));
    for (const g of gone) {
      await db.update(opportunities).set({ status: "CLOSED", lastChangedAt: now }).where(eq(opportunities.id, g.id));
      await db.insert(opportunitySnapshots).values({ opportunityId: g.id, changeType: "STATUS_CHANGED", changedFields: ["status"], before: { status: g.status }, after: { status: "CLOSED", reason: "Removed from the official job board" } });
      stats.closedRemoved++;
    }
  }
  return stats;
}

/** PAGE_WATCH: update linked opportunities when the official page changes. */
export async function ingestPageWatch(src: Source, res: SourceScanResult & { statusSignal?: string | null }, ownerId: string) {
  const fps = ((src.config as { opportunityFingerprints?: string[] } | null)?.opportunityFingerprints ?? []);
  const now = new Date();
  const linked = fps.length ? await db.select().from(opportunities).where(inArray(opportunities.fingerprint, fps)) : [];
  for (const o of linked) {
    const set: Partial<NewOpportunity> = { lastVerifiedAt: now, lastSeenAt: now };
    if (res.statusSignal && res.statusSignal !== o.status && !(res.statusSignal === "OPEN" && o.status === "UPCOMING")) {
      set.status = res.statusSignal as NewOpportunity["status"];
      set.lastChangedAt = now;
      await db.insert(opportunitySnapshots).values({ opportunityId: o.id, changeType: res.statusSignal === "OPEN" && ["CLOSED", "EXPIRED"].includes(o.status) ? "REOPENED" : "STATUS_CHANGED", changedFields: ["status"], before: { status: o.status }, after: { status: res.statusSignal, reason: "Detected on the official page" } });
    }
    await db.update(opportunities).set(set).where(eq(opportunities.id, o.id));
  }
  if (res.pageChanged) {
    await notify({ userId: ownerId, type: "ELIGIBILITY_CHANGE", title: `Official page changed: ${src.name}`, body: `The monitored page changed${res.statusSignal ? ` (status signal: ${res.statusSignal})` : ""}. Review dates and eligibility.`, link: linked[0] ? `/opportunities/${linked[0].id}` : "/settings/sources", dedupeKey: `page:${src.id}:${res.pageHash?.slice(0, 16)}` });
  }
  await db.update(sources).set({ pageHash: res.pageHash }).where(eq(sources.id, src.id));
  return { linked: linked.length, changed: !!res.pageChanged };
}

/** Mark past-deadline opportunities as EXPIRED (kept for history, hidden from active recommendations). */
export async function expireOpportunities(now = new Date()) {
  const due = await db.select().from(opportunities).where(and(lt(opportunities.deadline, now), or(eq(opportunities.status, "OPEN"), eq(opportunities.status, "UNCLEAR"), eq(opportunities.status, "UPCOMING"))));
  for (const o of due) {
    await db.update(opportunities).set({ status: "EXPIRED", lastChangedAt: now }).where(eq(opportunities.id, o.id));
    await db.insert(opportunitySnapshots).values({ opportunityId: o.id, changeType: "EXPIRED", changedFields: ["status"], before: { status: o.status }, after: { status: "EXPIRED" } });
  }
  return due.length;
}

export async function rescoreAll(ownerId: string) {
  const b = await loadProfileBundle(ownerId);
  const all = await db.select().from(opportunities);
  for (const o of all) await applyScore(o, b);
  return all.length;
}
