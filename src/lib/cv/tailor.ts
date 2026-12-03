/**
 * CV tailoring. Steps: extract requirements → score each verified item →
 * reorder sections/entries/bullets/skills → (optional) LLM wording polish under
 * integrity guards → integrity check → change log explaining every move.
 */
import type { Opportunity } from "@/db/schema";
import { getLLM, parseJsonReply, INTEGRITY_RULES } from "@/lib/llm";
import { extractSkills, RUBRIC_SKILLS_FOR, TRACKS, type Track } from "@/lib/taxonomy-tracks";
import { verifiedSkillLevels, type ProfileBundle } from "@/lib/profile";
import { guardBullets } from "@/lib/activity";
import { log } from "@/lib/logger";
import { buildMasterCv, DEFAULT_ORDER, type CvDocument, type CvEntry } from "./model";

export interface CvChange { kind: "SECTION_ORDER" | "ENTRY_ORDER" | "BULLET_REWRITE" | "BULLET_TRIM" | "OMIT" | "SKILL_ORDER" | "SUMMARY"; detail: string; reason: string }
export interface KeywordReport { required: string[]; preferred: string[]; covered: string[]; learning: string[]; notClaimed: string[] }
export interface IntegrityReport { ok: boolean; issues: string[]; checkedBullets: number; traceable: number }

export interface TailorTarget { kind: "opportunity"; opportunity: Opportunity }
export interface TrackTarget { kind: "track"; track: Track }

export function targetKeywords(t: TailorTarget | TrackTarget) {
  if (t.kind === "opportunity") {
    const o = t.opportunity;
    const required = o.requiredSkills.length ? o.requiredSkills : extractSkills(`${o.title} ${o.description ?? ""}`);
    return { required, preferred: o.preferredSkills, fields: o.fields, researchy: /RESEARCH|SUMMER_RESEARCH|VISITING|FELLOWSHIP|MASTERS|SCHOLARSHIP|ASSISTANTSHIP/.test(o.category), label: `${o.title} — ${o.organization}` };
  }
  const req = RUBRIC_SKILLS_FOR(t.track);
  return { required: req, preferred: [], fields: [], researchy: t.track === "RESEARCH" || t.track === "MASTERS", label: TRACKS[t.track].label };
}

function entryRelevance(e: CvEntry, kw: ReturnType<typeof targetKeywords>, text: string) {
  const req = e.skills.filter((s) => kw.required.includes(s)).length;
  const pref = e.skills.filter((s) => kw.preferred.includes(s)).length;
  const textHits = kw.required.filter((s) => !e.skills.includes(s) && extractSkills(text).includes(s)).length;
  return req * 10 + pref * 4 + textHits * 3 + (e.links.length ? 2 : 0) + Math.min(e.bullets.length, 3);
}

export async function tailorCv(b: ProfileBundle, target: TailorTarget | TrackTarget, opts: { useLLM?: boolean; maxBulletsPerEntry?: number } = {}) {
  const master = buildMasterCv(b);
  const kw = targetKeywords(target);
  const changes: CvChange[] = [];
  const itemText = new Map(b.verifiedItems.map((i) => [i.id, `${i.title} ${i.description ?? ""} ${i.bullets.join(" ")} ${i.skills.join(" ")}`]));

  // 1. Score & reorder entries within sections
  for (const s of master.sections) {
    const before = s.entries.map((e) => e.title);
    for (const e of s.entries) e.relevance = entryRelevance(e, kw, itemText.get(e.itemId) ?? "");
    s.entries.sort((a, c) => (c.relevance ?? 0) - (a.relevance ?? 0));
    const after = s.entries.map((e) => e.title);
    if (before.join("|") !== after.join("|")) changes.push({ kind: "ENTRY_ORDER", detail: `${s.title}: ${after.slice(0, 3).join(" → ")}…`, reason: `Ordered by overlap with required skills (${kw.required.slice(0, 5).join(", ") || "target track"}).` });
  }

  // 2. Section order: research-first for research/grad targets; otherwise most relevant section first
  const secScore = (key: string) => {
    const s = master.sections.find((x) => x.key === key);
    if (!s) return -1;
    const top = Math.max(0, ...s.entries.map((e) => e.relevance ?? 0));
    const bias = kw.researchy ? { research: 40, projects: 10, experience: 8, competitions: 5, leadership: 3, learning: 2 } : { experience: 12, projects: 10, research: 8, competitions: 4, leadership: 2, learning: 1 };
    return top + (bias[key as keyof typeof bias] ?? 0);
  };
  const order = [...DEFAULT_ORDER].sort((a, c) => secScore(c) - secScore(a));
  const prevOrder = master.sections.map((s) => s.key);
  master.sections.sort((a, c) => order.indexOf(a.key) - order.indexOf(c.key));
  if (prevOrder.join() !== master.sections.map((s) => s.key).join()) changes.push({ kind: "SECTION_ORDER", detail: master.sections.map((s) => s.title).join(" → "), reason: kw.researchy ? "Research-oriented target: research evidence and technical depth first." : "Sections with the strongest evidence for this role moved up." });

  // 3. Trim low-relevance entries in long sections (kept in Master CV, only omitted here)
  for (const s of master.sections) {
    if (s.entries.length > 4) {
      const omitted = s.entries.splice(4).filter((e) => (e.relevance ?? 0) < 10);
      if (omitted.length) changes.push({ kind: "OMIT", detail: `${s.title}: omitted ${omitted.map((e) => e.title).join(", ")}`, reason: "Low relevance to this target; keeps the CV focused (still in your Master CV)." });
    }
  }

  // 4. Skills: matching first; learning flagged; required-but-absent never added
  const levels = verifiedSkillLevels(b);
  const covered = kw.required.filter((s) => levels.get(s) === "DEMONSTRATED");
  const learning = kw.required.filter((s) => levels.get(s) === "LEARNING");
  const notClaimed = kw.required.filter((s) => !covered.includes(s) && !learning.includes(s));
  for (const g of master.skills) {
    const rank = (s: string) => (kw.required.includes(s) ? 2 : kw.preferred.includes(s) ? 1 : 0);
    g.demonstrated.sort((a, c) => rank(c) - rank(a));
    g.learning.sort((a, c) => rank(c) - rank(a));
  }
  master.skills.sort((a, c) => c.demonstrated.filter((s) => kw.required.includes(s)).length - a.demonstrated.filter((s) => kw.required.includes(s)).length);
  if (covered.length) changes.push({ kind: "SKILL_ORDER", detail: `Leading with: ${covered.join(", ")}`, reason: "These are required by the target and backed by verified evidence." });
  if (notClaimed.length) changes.push({ kind: "SKILL_ORDER", detail: `Not claimed: ${notClaimed.join(", ")}`, reason: "Required by the target but you have no verified evidence — the CV does not claim them." });

  // 5. Optional LLM wording polish, per entry, under guards
  let generator: "RULES" | "LLM" = "RULES";
  const llm = opts.useLLM === false ? null : getLLM();
  if (llm) {
    try {
      const payload = master.sections.flatMap((s) => s.entries.slice(0, 4).map((e) => ({ id: e.itemId, title: e.title, source: itemText.get(e.itemId), bullets: e.bullets.map((x) => x.text) })));
      const raw = await llm.complete([{ role: "user", content: `Target: ${kw.label}\nKey requirements: ${kw.required.join(", ")}\n\nEntries (JSON):\n${JSON.stringify(payload)}\n\nRewrite each entry's bullets for this target: strong action verb first, concise (≤ 25 words), ATS-friendly, emphasise aspects relevant to the requirements. Return JSON {"entries":[{"id","bullets":[...]}]}. Keep the same entry ids.` }], { system: `You are a careful CV editor.\n${INTEGRITY_RULES}\n- Each rewritten bullet must be supported by that entry's "source" text.`, maxTokens: 2500, temperature: 0.2 });
      const out = parseJsonReply<{ entries: { id: string; bullets: string[] }[] }>(raw);
      for (const s of master.sections) for (const e of s.entries) {
        const r = out.entries.find((x) => x.id === e.itemId);
        if (!r?.bullets?.length) continue;
        const safe = guardBullets(r.bullets, itemText.get(e.itemId) ?? "");
        const dropped = r.bullets.length - safe.length;
        if (safe.length) {
          changes.push({ kind: "BULLET_REWRITE", detail: `${e.title}: ${safe.length} bullet(s) reworded${dropped ? `, ${dropped} rejected by integrity guard` : ""}`, reason: "Clearer, requirement-focused wording using only facts from this record." });
          e.bullets = safe.map((t) => ({ text: t, sourceItemId: e.itemId, origin: "REWRITTEN" as const }));
        }
      }
      generator = "LLM";
    } catch (err) {
      await log("warn", "cv", "LLM tailoring failed; rule-based CV kept", err);
    }
  }

  // 6. Bullet trimming
  const maxB = opts.maxBulletsPerEntry ?? 4;
  for (const s of master.sections) for (const e of s.entries) if (e.bullets.length > maxB) {
    changes.push({ kind: "BULLET_TRIM", detail: `${e.title}: kept ${maxB} of ${e.bullets.length} bullets`, reason: "Length control for a one-to-two page CV." });
    e.bullets = e.bullets.slice(0, maxB);
  }

  const keywords: KeywordReport = { required: kw.required, preferred: kw.preferred, covered, learning, notClaimed };
  const integrity = checkIntegrity(master, b);
  return { cv: master, changes, keywords, integrity, generator };
}

/** Every bullet must trace to a verified item; every claimed skill must be verified; no new numbers. */
export function checkIntegrity(cv: CvDocument, b: ProfileBundle): IntegrityReport {
  const issues: string[] = [];
  const verified = new Map(b.verifiedItems.map((i) => [i.id, i]));
  const levels = verifiedSkillLevels(b);
  let checked = 0;
  let traceable = 0;
  for (const s of cv.sections) for (const e of s.entries) {
    const src = verified.get(e.itemId);
    if (!src) { issues.push(`Entry "${e.title}" is not a verified record`); continue; }
    const srcText = `${src.title} ${src.description ?? ""} ${src.bullets.join(" ")} ${src.metrics.join(" ")}`;
    const srcNums = new Set(srcText.match(/\d+(\.\d+)?/g) ?? []);
    for (const bl of e.bullets) {
      checked++;
      if (bl.sourceItemId !== e.itemId) { issues.push(`Bullet in "${e.title}" points to another record`); continue; }
      const nums = (bl.text.match(/\d+(\.\d+)?/g) ?? []).filter((n) => !srcNums.has(n));
      if (nums.length) { issues.push(`"${e.title}": number(s) ${nums.join(", ")} not in the verified record`); continue; }
      traceable++;
    }
  }
  for (const g of cv.skills) {
    for (const s of g.demonstrated) if (levels.get(s) !== "DEMONSTRATED") issues.push(`Skill "${s}" claimed as demonstrated without verified evidence`);
    for (const s of g.learning) if (levels.get(s) !== "LEARNING") issues.push(`Skill "${s}" listed as learning but not recorded as such`);
  }
  return { ok: issues.length === 0, issues, checkedBullets: checked, traceable };
}
