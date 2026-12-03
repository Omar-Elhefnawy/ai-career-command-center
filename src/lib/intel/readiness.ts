/**
 * Readiness scores per target category. Transparent by construction: each
 * sub-score shows its weight, value, reason, evidence and missing evidence.
 * It measures evidence coverage against a rubric + real tracked postings —
 * it is NOT a hiring or admission probability.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { opportunities, readinessSnapshots } from "@/db/schema";
import { verifiedSkillLevels, type ProfileBundle } from "@/lib/profile";
import { TRACKS, type Track } from "@/lib/taxonomy";
import type { EligibilityRule } from "@/lib/opportunities/types";

export const RUBRIC: Record<Track, { skills: string[]; industryGpa: boolean; fields: string[] }> = {
  SEMICONDUCTOR: { skills: ["Digital Logic Design", "CMOS & VLSI Fundamentals", "Verilog", "Semiconductor Physics", "Computer Architecture", "Python", "Linux", "EDA Tools"], industryGpa: true, fields: ["Semiconductor", "VLSI", "Digital IC Design"] },
  DIGITAL_IC: { skills: ["Digital Logic Design", "Verilog", "SystemVerilog", "RTL Design", "Design Verification", "Computer Architecture", "FPGA", "ASIC Design Flow", "Linux", "Python"], industryGpa: true, fields: ["Digital IC Design", "Design Verification", "VLSI", "Computer Architecture"] },
  EMBEDDED: { skills: ["C", "Embedded C", "Microcontrollers", "ARM Cortex-M", "STM32", "Communication Protocols", "RTOS", "Circuit Design & Electronics", "Lab Instruments", "Git"], industryGpa: true, fields: ["Embedded Systems"] },
  HARDWARE: { skills: ["Circuit Design & Electronics", "PCB Design", "Digital Logic Design", "Microcontrollers", "Lab Instruments", "FPGA", "Python", "C"], industryGpa: true, fields: ["Hardware Engineering", "Embedded Systems"] },
  RESEARCH: { skills: ["Research Methods", "Technical Writing", "Python", "MATLAB", "Computer Architecture", "Digital Logic Design"], industryGpa: false, fields: [] },
  MASTERS: { skills: ["Research Methods", "Technical Writing", "Digital Logic Design", "CMOS & VLSI Fundamentals", "Computer Architecture"], industryGpa: false, fields: [] },
};

export interface SubScore { key: string; label: string; weight: number; value: number; reason: string; evidence: string[]; missing: string[] }
export interface Readiness { track: Track; label: string; score: number; subs: SubScore[]; disclaimer: string; benchmarkPostings: number }

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

export async function trackPostings(track: Track) {
  const fields = RUBRIC[track].fields;
  const cats = track === "MASTERS" ? ["MASTERS_PROGRAM", "MASTERS_SCHOLARSHIP", "SCHOLARSHIP"] : track === "RESEARCH" ? ["RESEARCH_INTERNSHIP", "SUMMER_RESEARCH", "VISITING_STUDENT", "FELLOWSHIP"] : ["INTERNSHIP"];
  const rows = await db.select().from(opportunities).where(and(inArray(opportunities.category, cats as never[]), eq(opportunities.isSample, false)));
  return fields.length ? rows.filter((r) => r.fields.some((f) => fields.includes(f))) : rows;
}

export function computeReadiness(track: Track, b: ProfileBundle, postings: Awaited<ReturnType<typeof trackPostings>>): Readiness {
  const levels = verifiedSkillLevels(b);
  const rubric = RUBRIC[track];
  const subs: SubScore[] = [];
  const v = b.verifiedItems;
  const itemsWith = (skill: string) => v.filter((i) => i.skills.includes(skill)).map((i) => i.title);

  // 1. Academics
  const gpa = b.profile?.verification === "VERIFIED" ? b.profile.gpa : null;
  const scale = b.profile?.gpaScale ?? 4;
  const postingGpas = postings.flatMap((p) => ((p.eligibility as EligibilityRule[] | null) ?? []).filter((r) => r.key === "gpa").map((r) => Number((r.params as { min?: number })?.min)));
  const bar = postingGpas.length ? Math.max(...postingGpas) : rubric.industryGpa ? 3.0 : b.settings?.targetGpa ?? 3.5;
  const barSource = postingGpas.length ? `highest minimum among ${postingGpas.length} tracked posting(s)` : rubric.industryGpa ? "baseline 3.0/4 (common screening bar; not from a specific posting)" : `your target GPA ${bar} (Settings) — top programs rarely publish a hard cutoff`;
  subs.push({ key: "academics", label: "Academic record", weight: rubric.industryGpa ? 15 : 30, value: gpa == null ? 0 : clamp((gpa / scale) * 4 >= bar ? 100 : 100 - (bar - (gpa / scale) * 4) * 120), reason: gpa == null ? "GPA not verified yet" : `GPA ${gpa}/${scale} vs bar ${bar} (${barSource})`, evidence: gpa == null ? [] : [`GPA ${gpa}/${scale}`, `${b.profile?.creditHours ?? "?"} credit hours`], missing: gpa == null ? ["Verify your GPA in My Profile"] : [] });

  // 2. Core skills (rubric)
  const have = rubric.skills.filter((s) => levels.get(s) === "DEMONSTRATED");
  const learning = rubric.skills.filter((s) => levels.get(s) === "LEARNING");
  subs.push({ key: "coreSkills", label: "Core technical skills", weight: 30, value: clamp(((have.length + 0.4 * learning.length) / rubric.skills.length) * 100), reason: `${have.length}/${rubric.skills.length} rubric skills evidenced, ${learning.length} in progress`, evidence: have.map((s) => `${s}${itemsWith(s).length ? ` — ${itemsWith(s).slice(0, 2).join(", ")}` : ""}`), missing: rubric.skills.filter((s) => !have.includes(s) && !learning.includes(s)).map((s) => `No verified evidence: ${s}`) });

  // 3. Market demand (real postings)
  const freq = new Map<string, number>();
  for (const p of postings) for (const s of p.requiredSkills) freq.set(s, (freq.get(s) ?? 0) + 1);
  const top = [...freq.entries()].sort((a, c) => c[1] - a[1]).slice(0, 10);
  if (top.length) {
    const covered = top.filter(([s]) => levels.get(s) === "DEMONSTRATED");
    const part = top.filter(([s]) => levels.get(s) === "LEARNING");
    subs.push({ key: "market", label: "Coverage of skills in real postings", weight: 20, value: clamp(((covered.length + 0.4 * part.length) / top.length) * 100), reason: `Top ${top.length} skills across ${postings.length} tracked posting(s)`, evidence: covered.map(([s, n]) => `${s} (in ${n} posting${n > 1 ? "s" : ""})`), missing: top.filter(([s]) => !covered.some(([c]) => c === s)).map(([s, n]) => `${s} — required by ${n} posting${n > 1 ? "s" : ""}`) });
  } else {
    subs.push({ key: "market", label: "Coverage of skills in real postings", weight: 0, value: 0, reason: "No tracked postings for this category yet — weight redistributed. Run a scan or add postings.", evidence: [], missing: ["Track real postings in this category to benchmark against them"] });
  }

  // 4. Projects demonstrating track skills
  const proj = v.filter((i) => i.type === "PROJECT" && i.skills.some((s) => rubric.skills.includes(s)));
  subs.push({ key: "projects", label: "Relevant project evidence", weight: 15, value: clamp(proj.length * 34 + proj.filter((p) => p.links.length).length * 10), reason: `${proj.length} verified project(s) using rubric skills`, evidence: proj.map((p) => p.title), missing: proj.length < 3 ? [`${3 - proj.length} more verified project(s) using ${rubric.skills.slice(0, 3).join("/")}`] : [] });

  // 5. Experience (internships, research, industrial training)
  const exp = v.filter((i) => ["INTERNSHIP", "EXPERIENCE", "RESEARCH"].includes(i.type) || (i.type === "TRAINING" && /industrial|internship/i.test(i.title)));
  const research = v.filter((i) => ["RESEARCH", "PUBLICATION"].includes(i.type));
  const expWeight = track === "RESEARCH" || track === "MASTERS" ? 10 : 15;
  subs.push({ key: "experience", label: track === "RESEARCH" || track === "MASTERS" ? "Research & experience" : "Industry experience", weight: expWeight, value: clamp(track === "RESEARCH" || track === "MASTERS" ? research.length * 50 + exp.length * 20 : exp.length * 45), reason: `${exp.length} experience item(s), ${research.length} research/publication item(s)`, evidence: [...exp, ...research].map((i) => i.title), missing: (track === "RESEARCH" || track === "MASTERS") && !research.length ? ["No verified research experience or publication"] : !exp.length ? ["No verified internship or industry experience"] : [] });

  // 6. Track-specific extras
  if (track === "MASTERS") {
    const eng = b.languageTests.find((t) => t.status === "TAKEN");
    const refs = b.referees.length;
    subs.push({ key: "application", label: "Application readiness (tests, referees)", weight: 15, value: clamp((eng ? 50 : 0) + Math.min(refs, 3) * 17), reason: `${eng ? `${eng.test} ${eng.score ?? ""}` : "No English test taken"}; ${refs} referee(s) recorded`, evidence: [...(eng ? [`${eng.test} ${eng.score ?? ""}`] : []), ...b.referees.map((r) => `Referee: ${r.name}`)], missing: [...(eng ? [] : ["English test (IELTS/TOEFL) — most European master's programs require one"]), ...(refs < 2 ? [`${2 - refs} more referee(s) who know your technical work`] : [])] });
  } else {
    const portfolio = v.filter((i) => i.links.some((l) => /github|gitlab|portfolio|youtube|hackaday/i.test(l)));
    subs.push({ key: "portfolio", label: "Public portfolio", weight: 5, value: clamp(portfolio.length * 34), reason: `${portfolio.length} verified item(s) with public links`, evidence: portfolio.map((p) => p.title), missing: portfolio.length < 2 ? ["Publish code/demos (GitHub, video) for your strongest projects"] : [] });
  }

  const totalW = subs.reduce((s, x) => s + x.weight, 0) || 1;
  const score = clamp(subs.reduce((s, x) => s + x.value * x.weight, 0) / totalW);
  return { track, label: TRACKS[track].label, score, subs, benchmarkPostings: postings.length, disclaimer: "Evidence-coverage score against a rubric and your tracked postings. It is not a probability of being hired or admitted." };
}

export async function allReadiness(b: ProfileBundle): Promise<Readiness[]> {
  const tracks = Object.keys(TRACKS) as Track[];
  return Promise.all(tracks.map(async (t) => computeReadiness(t, b, await trackPostings(t))));
}

export async function snapshotReadiness(b: ProfileBundle) {
  const all = await allReadiness(b);
  for (const r of all) await db.insert(readinessSnapshots).values({ userId: b.userId, category: r.track, score: r.score, breakdown: r.subs.map((s) => ({ key: s.key, value: s.value, weight: s.weight })) });
  return all;
}

export async function readinessHistory(userId: string, days = 120) {
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db.select().from(readinessSnapshots).where(eq(readinessSnapshots.userId, userId)).orderBy(desc(readinessSnapshots.createdAt)).limit(600);
  return rows.filter((r) => r.createdAt >= since).reverse();
}
