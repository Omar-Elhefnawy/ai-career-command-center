/**
 * Transparent opportunity ranking. Each component is 0-100 with a stated
 * weight and a human-readable reason, so the total can always be explained.
 */
import type { Opportunity } from "@/db/schema";
import { ORG_TIERS, TARGET_FIELDS } from "@/lib/taxonomy";
import { studyYear, verifiedSkillLevels, type ProfileBundle } from "@/lib/profile";
import { candidateFromProfile, evaluateEligibility } from "./eligibility";
import type { EligibilityRule, EvaluatedRule } from "./types";

export const WEIGHTS = {
  eligibility: 25,
  relevance: 20,
  reputation: 10,
  funding: 10,
  careerValue: 10,
  academicValue: 5,
  deadline: 10,
  readiness: 10,
} as const;

export interface ScoreComponent { key: keyof typeof WEIGHTS; label: string; weight: number; value: number; reason: string }
export interface Explanation {
  whyRelevant: string[];
  chances: string[];
  weaknesses: string[];
  beforeApplying: string[];
  eligibilityRules: EvaluatedRule[];
  matchedSkills: string[];
  learningSkills: string[];
  missingSkills: string[];
}

const DAY = 86_400_000;

export function orgTier(org: string, priority: string[] = []): 1 | 2 | 3 {
  const o = org.toLowerCase();
  if (priority.some((p) => p && o.includes(p.toLowerCase()))) return 1;
  for (const t of ORG_TIERS) if (t.names.some((n) => o.includes(n.toLowerCase()))) return t.tier;
  return 3;
}

export function scoreOpportunity(o: Opportunity, b: ProfileBundle, now = new Date()) {
  const english = b.languageTests.find((t) => t.status === "TAKEN" && /ielts|toefl|duolingo|cambridge/i.test(t.test));
  const cand = candidateFromProfile(b.profile, studyYear(b.profile), english ? `${english.test} ${english.score ?? ""}` : null);
  const elig = evaluateEligibility((o.eligibility as EligibilityRule[] | null) ?? [], cand, o.country);
  const levels = verifiedSkillLevels(b);
  const comps: ScoreComponent[] = [];
  const add = (key: keyof typeof WEIGHTS, label: string, value: number, reason: string) =>
    comps.push({ key, label, weight: WEIGHTS[key], value: Math.max(0, Math.min(100, Math.round(value))), reason });

  // Eligibility
  const eligVal = { ELIGIBLE: 100, LIKELY_ELIGIBLE: 75, UNCONFIRMED: 45, INELIGIBLE: 0 }[elig.verdict];
  add("eligibility", "Eligibility", eligVal, elig.verdict === "INELIGIBLE" ? `Blocked: ${elig.blockers[0]}` : `${elig.verdict.replace("_", " ").toLowerCase()} — ${elig.rules.filter((r) => r.status === "PASS").length} criteria met, ${elig.rules.filter((r) => r.status === "UNKNOWN").length} unconfirmed`);

  // Relevance
  const targetFields = o.fields.filter((f) => TARGET_FIELDS.has(f));
  const interestHits = (b.profile?.interests ?? []).filter((i) => new RegExp(i.split(" ")[0], "i").test(`${o.title} ${o.fields.join(" ")} ${o.description ?? ""}`));
  const relevance = Math.min(100, targetFields.length * 30 + interestHits.length * 20 + (o.requiredSkills.length ? 10 : 0));
  add("relevance", "Technical relevance", relevance, targetFields.length ? `Fields: ${targetFields.join(", ")}` : "No target field detected in the description");

  // Reputation
  const tier = orgTier(o.organization, b.settings?.priorityOrganizations ?? []);
  add("reputation", "Organization reputation", tier === 1 ? 100 : tier === 2 ? 75 : 40, tier === 3 ? "Not on your priority/tier lists" : `Tier ${tier} organization`);

  // Funding
  const fundVal = { FULLY_FUNDED: 100, PAID: 85, PARTIALLY_FUNDED: 60, UNKNOWN: 35, UNFUNDED: 10 }[o.funding];
  add("funding", "Funding", fundVal, o.funding === "UNKNOWN" ? "Funding not stated" : `${o.funding.replace("_", " ").toLowerCase()}${o.benefits.length ? ` (${o.benefits.join(", ")})` : ""}`);

  // Career & academic value by category
  const industry = ["INTERNSHIP"].includes(o.category);
  const research = ["RESEARCH_INTERNSHIP", "SUMMER_RESEARCH", "VISITING_STUDENT", "ASSISTANTSHIP", "FELLOWSHIP"].includes(o.category);
  const grad = ["MASTERS_SCHOLARSHIP", "MASTERS_PROGRAM", "SCHOLARSHIP"].includes(o.category);
  const semi = o.fields.some((f) => ["Digital IC Design", "Design Verification", "Semiconductor", "VLSI", "Computer Architecture"].includes(f));
  add("careerValue", "Career value", industry ? (semi ? 100 : 75) : research ? 80 : grad ? 75 : 50, industry ? (semi ? "Industry experience in your core field" : "Industry experience") : research ? "Research experience — strong signal for grad school" : grad ? "Funds your master's path" : "Indirect value");
  add("academicValue", "Academic value", research ? 100 : grad ? 90 : industry ? 50 : 40, research ? "Research output + recommendation letter potential" : grad ? "Directly supports master's admission" : "Limited academic signal");

  // Deadline
  let dl = 50;
  let dlReason = "No deadline stated";
  if (o.status === "CLOSED" || o.status === "EXPIRED") { dl = 0; dlReason = "Closed — track for the next cycle"; }
  else if (o.status === "UPCOMING") { dl = 55; dlReason = "Upcoming cycle"; }
  else if (o.deadline) {
    const days = Math.ceil((new Date(o.deadline).getTime() - now.getTime()) / DAY);
    if (days < 0) { dl = 0; dlReason = "Deadline passed"; }
    else if (days <= 3) { dl = 60; dlReason = `Due in ${days} day(s) — only if documents are ready`; }
    else if (days <= 45) { dl = 100; dlReason = `Due in ${days} days — act now`; }
    else { dl = 75; dlReason = `Due in ${days} days`; }
  } else if (o.status === "OPEN") { dl = 65; dlReason = "Open, rolling/no deadline stated — earlier is better"; }
  add("deadline", "Deadline timing", dl, dlReason);

  // Readiness (skill coverage on verified evidence only)
  const req = o.requiredSkills;
  const matched = req.filter((s) => levels.get(s) === "DEMONSTRATED");
  const learning = req.filter((s) => levels.get(s) === "LEARNING");
  const missing = req.filter((s) => !matched.includes(s) && !learning.includes(s));
  const readiness = req.length ? ((matched.length + 0.4 * learning.length) / req.length) * 100 : 50;
  add("readiness", "Current readiness", readiness, req.length ? `${matched.length}/${req.length} required skills evidenced${learning.length ? `, ${learning.length} in progress` : ""}` : "No explicit skill list — readiness unknown");

  let total = Math.round(comps.reduce((s, c) => s + (c.value * c.weight) / 100, 0));
  if (elig.verdict === "INELIGIBLE") total = Math.min(total, 25);
  if (o.status === "CLOSED" || o.status === "EXPIRED") total = Math.min(total, 20);

  const explanation: Explanation = {
    whyRelevant: [
      ...(targetFields.length ? [`Matches your target areas: ${targetFields.join(", ")}.`] : []),
      ...(interestHits.length ? [`Aligns with your stated interests: ${interestHits.join(", ")}.`] : []),
      ...(research ? ["Research experience is one of the strongest signals for funded master's admissions."] : []),
      ...(industry && semi ? ["Semiconductor industry experience directly supports your target employers."] : []),
      ...(tier < 3 ? [`${o.organization} is a ${tier === 1 ? "top-tier" : "well-regarded"} organization in your field.`] : []),
    ],
    chances: [
      ...elig.rules.filter((r) => r.status === "PASS").map((r) => `✔ ${r.label}: ${r.detail}`),
      ...elig.rules.filter((r) => r.status === "UNKNOWN").map((r) => `? ${r.label}: ${r.detail}`),
      req.length ? `Skills: ${matched.length} of ${req.length} required skills are backed by verified evidence.` : "The posting lists no explicit skills; readiness can't be measured from it.",
    ],
    weaknesses: [
      ...elig.rules.filter((r) => r.status === "FAIL" || r.status === "WARN").map((r) => `${r.label}: ${r.detail}`),
      ...(missing.length ? [`No verified evidence yet for: ${missing.join(", ")}.`] : []),
      ...(b.profile?.gpa != null && b.settings?.targetGpa && b.profile.gpa < b.settings.targetGpa && (research || grad) ? [`GPA ${b.profile.gpa} is below your own target (${b.settings.targetGpa}); selective research/graduate programs weigh it heavily.`] : []),
    ],
    beforeApplying: [
      ...(elig.rules.some((r) => r.key === "nationality" && r.status === "UNKNOWN") ? ["Confirm Egyptian applicants are accepted (official FAQ or email the program)."] : []),
      ...(missing.length ? [`Strengthen or evidence: ${missing.slice(0, 3).join(", ")} — or address them honestly in your motivation letter.`] : []),
      "Generate a tailored CV from your verified Master CV and review every change.",
      ...(research ? ["Identify 2–3 labs/supervisors whose work matches your interests and reference them specifically."] : []),
      ...(o.deadline ? [`Set a personal deadline at least 5 days before ${new Date(o.deadline).toDateString()}.`] : []),
    ],
    eligibilityRules: elig.rules,
    matchedSkills: matched,
    learningSkills: learning,
    missingSkills: missing,
  };

  return { score: total, verdict: elig.verdict, breakdown: comps, explanation };
}
