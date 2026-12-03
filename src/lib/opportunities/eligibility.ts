/**
 * Eligibility engine. Two steps:
 *  1. extractEligibility(): read requirements from the opportunity text. Every rule
 *     carries the quote it came from; nothing is assumed.
 *  2. evaluateEligibility(): check each rule against the candidate profile.
 * Absence of a nationality statement is UNKNOWN — never "eligible".
 */
import type { Profile } from "@/db/schema";
import { evidenceSnippet } from "@/lib/text";
import type { EligibilityRule, EvaluatedRule } from "./types";

type Rule = EligibilityRule;

const R = (re: RegExp) => re;

const NATIONALITY_RESTRICT: { re: RegExp; allowed: string }[] = [
  { re: R(/\b(must be|only open to|restricted to|limited to)\b[^.]{0,40}\b(u\.?s\.? citizens?|united states citizens?|us persons?)/i), allowed: "US citizens / US persons" },
  { re: R(/\b(eu|eea|european union)[/ ]?(eea)?\s*(citizens|nationals)\s*only|\bonly\b[^.]{0,30}\b(eu|eea)\b[^.]{0,10}(citizens|nationals)/i), allowed: "EU/EEA citizens" },
  { re: R(/\b(must be|only)\b[^.]{0,30}\b(citizens?|nationals?|permanent residents?) of (canada|the uk|the united kingdom|germany|india|australia)/i), allowed: "citizens of a specific country" },
  { re: R(/security clearance/i), allowed: "security-clearance holders" },
];
const NATIONALITY_OPEN = R(/\b(open to (all|international) (students|applicants|nationalities)|all nationalities|students (from )?(all around the world|worldwide)|international (students|applicants) (are )?(welcome|eligible|encouraged))\b/i);
const EXPORT_CONTROL = R(/export control|export administration regulations|\bEAR\b|\bITAR\b|deemed export/i);
const WORK_AUTH = R(/(must (be|have)( legally)? (authorized|eligible|permitted) to work|work authori[sz]ation (is )?required|right to work in|will not (provide|offer) (visa )?sponsorship|(no|without) (visa )?sponsorship|unable to sponsor)/i);
const SPONSOR_OK = R(/(visa sponsorship (is )?(available|provided)|we (will )?sponsor|visa support)/i);
const PHD_ONLY = R(/\b(phd|doctoral) (students?|candidates?) only|currently (enrolled|pursuing) (in )?a phd/i);
const GRAD_ONLY = R(/(currently (enrolled|pursuing)[^.]{0,30}(master'?s|ms|m\.s\.|graduate) (degree|program|student))(?![^.]{0,40}(bachelor|undergraduate|bs|b\.s\.))|graduate students only/i);
const UNDERGRAD_OK = R(/bachelor|undergraduate|\bbs\b|\bb\.?s\.?c?\b|\bbsc\b|\bbeng\b|rising (junior|senior)|sophomore/i);
const ENROLLED = R(/(must be|currently) (enrolled|pursuing|a student)/i);
const ENROLLED_LOCAL = R(/enrolled (at|in) an? (accredited )?(u\.?s\.?|american|german|swiss|canadian|uk|eu) (college|university|institution)/i);
const GPA = R(/(?:minimum|min\.?|at least|cumulative)?\s*(?:gpa|grade point average)\s*(?:of|:)?\s*(?:at least\s*)?(\d\.\d{1,2})(?:\s*\/\s*(\d(?:\.\d)?))?/i);
const GPA_ALT = R(/(\d\.\d{1,2})\s*(?:\/\s*(\d(?:\.\d)?))?\s*(?:gpa|cgpa)/i);
const GRAD_YEAR = R(/graduat\w*[^.]{0,60}?(?:between|in|by|after|before|no earlier than|or later)?[^.]{0,20}?(20\d\d)(?:\s*(?:-|–|and|to)\s*(20\d\d))?(\s*or later)?/i);
const YEARS_DONE = R(/(?:completed|finished|at least)\s*(?:the )?(two|three|four|2|3|4)\s*(?:full )?years? of (?:study|university|undergraduate|bachelor)/i);
const FINAL_YEAR = R(/final[- ]year|graduating seniors?|last year of (your|their) (studies|degree)/i);
const LANGUAGE = R(/\b(ielts|toefl|cambridge english|duolingo english test|c1 level|b2 level)\b[^.]{0,60}/i);
const FIELD = R(/(?:students? (?:in|of|majoring in)|degree in|background in|pursuing a degree in)\s+([A-Za-z ,/&-]{4,120})/i);

/** Read rules from text; `explicit` rules (official seed / manual / LLM) override extracted ones by key. */
export function extractEligibility(text: string, explicit: Rule[] = []): Rule[] {
  const rules: Rule[] = [];
  const push = (r: Rule) => { if (!rules.some((x) => x.key === r.key)) rules.push(r); };
  for (const r of explicit) push(r);

  for (const n of NATIONALITY_RESTRICT) {
    if (n.re.test(text)) push({ key: "nationality", label: "Nationality", requirement: `Restricted to ${n.allowed}`, evidence: evidenceSnippet(text, n.re), confidence: "CONFIRMED", params: { restricted: true, allowed: n.allowed } });
  }
  if (NATIONALITY_OPEN.test(text)) push({ key: "nationality", label: "Nationality", requirement: "Open to international applicants", evidence: evidenceSnippet(text, NATIONALITY_OPEN), confidence: "CONFIRMED", params: { restricted: false } });
  if (EXPORT_CONTROL.test(text)) push({ key: "exportControl", label: "Export control", requirement: "Export-control screening applies; citizenship is considered", evidence: evidenceSnippet(text, EXPORT_CONTROL), confidence: "CONFIRMED" });
  if (WORK_AUTH.test(text)) push({ key: "workAuth", label: "Work authorization", requirement: SPONSOR_OK.test(text) ? "Work authorization required; sponsorship mentioned" : "Must already be authorized to work (no sponsorship stated)", evidence: evidenceSnippet(text, WORK_AUTH), confidence: "CONFIRMED", params: { sponsorship: SPONSOR_OK.test(text) } });
  else if (SPONSOR_OK.test(text)) push({ key: "workAuth", label: "Work authorization", requirement: "Visa sponsorship / support available", evidence: evidenceSnippet(text, SPONSOR_OK), confidence: "CONFIRMED", params: { sponsorship: true } });

  if (PHD_ONLY.test(text)) push({ key: "degreeLevel", label: "Degree level", requirement: "PhD students only", evidence: evidenceSnippet(text, PHD_ONLY), confidence: "CONFIRMED", params: { levels: ["PHD"] } });
  else if (GRAD_ONLY.test(text) && !/bachelor|undergrad|b\.?sc?\b/i.test(GRAD_ONLY.exec(text)?.[0] ?? "")) push({ key: "degreeLevel", label: "Degree level", requirement: "Graduate (Master's/PhD) students", evidence: evidenceSnippet(text, GRAD_ONLY), confidence: "CONFIRMED", params: { levels: ["MASTERS", "PHD"] } });
  else if (UNDERGRAD_OK.test(text) && ENROLLED.test(text)) push({ key: "degreeLevel", label: "Degree level", requirement: "Bachelor's students accepted", evidence: evidenceSnippet(text, UNDERGRAD_OK), confidence: "CONFIRMED", params: { levels: ["BACHELORS", "MASTERS", "PHD"] } });

  if (ENROLLED_LOCAL.test(text)) push({ key: "enrollment", label: "Enrollment location", requirement: "Must be enrolled at a university in a specific country", evidence: evidenceSnippet(text, ENROLLED_LOCAL), confidence: "CONFIRMED", params: { local: true } });

  const g = GPA.exec(text) ?? GPA_ALT.exec(text);
  if (g) {
    const min = Number(g[1]);
    const scale = g[2] ? Number(g[2]) : min <= 4 ? 4 : 5;
    if (min > 1 && min <= scale) push({ key: "gpa", label: "Minimum GPA", requirement: `GPA ≥ ${min}/${scale}`, evidence: evidenceSnippet(text, GPA) ?? evidenceSnippet(text, GPA_ALT), confidence: "CONFIRMED", params: { min, scale } });
  }
  const gy = GRAD_YEAR.exec(text);
  if (gy) {
    const from = Number(gy[1]);
    const to = gy[2] ? Number(gy[2]) : gy[3] ? 9999 : null;
    push({ key: "graduation", label: "Graduation date", requirement: to ? (to === 9999 ? `Graduate in ${from} or later` : `Graduate between ${from} and ${to}`) : `Graduation around ${from}`, evidence: evidenceSnippet(text, GRAD_YEAR), confidence: "CONFIRMED", params: { from, to } });
  }
  const yd = YEARS_DONE.exec(text);
  if (yd) {
    const words: Record<string, number> = { two: 2, three: 3, four: 4 };
    const n = Number(yd[1]) || words[yd[1].toLowerCase()];
    push({ key: "studyYear", label: "Years of study", requirement: `At least ${n} years of study completed`, evidence: evidenceSnippet(text, YEARS_DONE), confidence: "CONFIRMED", params: { minCompleted: n } });
  } else if (FINAL_YEAR.test(text)) {
    push({ key: "studyYear", label: "Years of study", requirement: "Final-year students", evidence: evidenceSnippet(text, FINAL_YEAR), confidence: "CONFIRMED", params: { finalYear: true } });
  }
  const lang = LANGUAGE.exec(text);
  if (lang) push({ key: "language", label: "Language test", requirement: lang[0].trim(), evidence: evidenceSnippet(text, LANGUAGE), confidence: "CONFIRMED" });
  const fld = FIELD.exec(text);
  if (fld) push({ key: "field", label: "Field of study", requirement: fld[1].trim(), evidence: evidenceSnippet(text, FIELD), confidence: "CONFIRMED", params: { text: fld[1] } });

  // Always surface nationality as an explicit unknown when the source says nothing.
  if (!rules.some((r) => r.key === "nationality")) {
    rules.push({ key: "nationality", label: "Nationality", requirement: "Not stated by the source — Egyptian eligibility unconfirmed", evidence: null, confidence: "UNCONFIRMED" });
  }
  return rules;
}

const RELATED_FIELDS = /computer|electr|communication|ece|eee|engineering|physics|hardware|semiconductor|informatics|mathematics|microelectronic|stem/i;

export interface CandidateFacts {
  nationality: string | null;
  degreeLevel: "BACHELORS" | "MASTERS" | "PHD";
  studyYear: number | null;
  expectedGraduation: number | null;
  gpa: number | null;
  gpaScale: number;
  major: string | null;
  country: string | null;
  englishTest: string | null;
}

export function candidateFromProfile(p: Profile | null, year: number | null, englishTest: string | null = null): CandidateFacts {
  return {
    nationality: p?.nationality ?? null,
    degreeLevel: "BACHELORS",
    studyYear: year,
    expectedGraduation: p?.expectedGraduation ?? null,
    gpa: p?.gpa ?? null,
    gpaScale: p?.gpaScale ?? 4,
    major: p?.major ?? null,
    country: p?.location ?? null,
    englishTest,
  };
}

export function evaluateRule(r: Rule, c: CandidateFacts, oppCountry?: string | null): EvaluatedRule {
  const p = (r.params ?? {}) as Record<string, unknown>;
  const ev = (status: EvaluatedRule["status"], detail: string): EvaluatedRule => ({ ...r, status, detail });
  switch (r.key) {
    case "nationality": {
      if (r.confidence === "UNCONFIRMED") return ev("UNKNOWN", "The source does not say whether Egyptian nationals can apply. Verify on the official page or by email before investing time.");
      if (p.restricted === false) return ev("PASS", "Source states international applicants are accepted.");
      if (p.restricted === true) {
        const allowed = String(p.allowed ?? "");
        if (c.nationality && new RegExp(c.nationality, "i").test(allowed)) return ev("PASS", `Restricted to ${allowed}; you match.`);
        return ev("FAIL", `Restricted to ${allowed}. Your nationality (${c.nationality ?? "unknown"}) does not qualify.`);
      }
      return ev("UNKNOWN", "Nationality rule unclear.");
    }
    case "exportControl":
      return ev("WARN", "Export-control screening considers citizenship. Egyptian applicants are not automatically excluded, but this adds uncertainty — ask the recruiter if unsure.");
    case "workAuth": {
      if (p.sponsorship) return ev("PASS", "Sponsorship / visa support is mentioned.");
      if (oppCountry && c.country && oppCountry.toLowerCase().includes(c.country.toLowerCase())) return ev("PASS", "The role is in your country of residence.");
      return ev("FAIL", "Requires existing work authorization and no sponsorship is stated — you would likely need a visa you do not have.");
    }
    case "degreeLevel": {
      const levels = (p.levels as string[]) ?? [];
      if (!levels.length) return ev("UNKNOWN", r.requirement);
      return levels.includes(c.degreeLevel) ? ev("PASS", "Bachelor's students are eligible.") : ev("FAIL", `Requires ${levels.join("/")} — you are an undergraduate.`);
    }
    case "graduation": {
      if (!c.expectedGraduation) return ev("UNKNOWN", "Add your expected graduation year to check this.");
      const from = Number(p.from);
      const to = p.to == null ? null : Number(p.to);
      if (to === null) return ev(Math.abs(c.expectedGraduation - from) <= 0 ? "PASS" : "WARN", `Mentions graduation around ${from}; you graduate in ${c.expectedGraduation}. Check the exact wording.`);
      return c.expectedGraduation >= from && c.expectedGraduation <= to ? ev("PASS", `You graduate in ${c.expectedGraduation}.`) : ev("FAIL", `Requires graduation ${to === 9999 ? `in ${from} or later` : `${from}–${to}`}; you graduate in ${c.expectedGraduation}.`);
    }
    case "studyYear": {
      if (c.studyYear == null) return ev("UNKNOWN", "Add your current academic year.");
      if (p.finalYear) return ev("WARN", `Targets final-year students; you are in year ${c.studyYear}. Check if earlier-year students are considered.`);
      const min = Number(p.minCompleted ?? 0);
      const completedByStart = c.studyYear; // by the following summer, current year will be complete
      return completedByStart >= min ? ev("PASS", `You will have completed ${completedByStart} years by the start.`) : ev("FAIL", `Requires ${min} completed years.`);
    }
    case "gpa": {
      if (c.gpa == null) return ev("UNKNOWN", "Add your GPA.");
      const min = Number(p.min);
      const scale = Number(p.scale ?? 4);
      const mine = (c.gpa / c.gpaScale) * scale;
      return mine >= min ? ev("PASS", `Your GPA ${c.gpa}/${c.gpaScale} meets ${min}/${scale}.`) : ev("FAIL", `Your GPA ${c.gpa}/${c.gpaScale} is below the stated minimum ${min}/${scale}.`);
    }
    case "enrollment":
      return p.local ? ev("FAIL", "Requires enrollment at a university in another country.") : ev("UNKNOWN", r.requirement);
    case "language":
      if (/no formal|not required|no certificate/i.test(r.requirement)) return ev("PASS", "No certificate required; English may be assessed at interview — prepare to discuss your work fluently.");
      return c.englishTest ? ev("PASS", `You have: ${c.englishTest}. Confirm the score meets the minimum.`) : ev("WARN", "An English test is mentioned and none is recorded in your profile.");
    case "field": {
      const t = String(p.text ?? r.requirement);
      return RELATED_FIELDS.test(t) ? ev("PASS", `Your major (${c.major ?? "—"}) fits: ${t}.`) : ev("WARN", `Field requirement: ${t}. Check whether ${c.major ?? "your major"} qualifies.`);
    }
    default:
      return ev(r.confidence === "CONFIRMED" ? "WARN" : "UNKNOWN", r.requirement);
  }
}

export function evaluateEligibility(rules: Rule[], c: CandidateFacts, oppCountry?: string | null) {
  const evaluated = rules.map((r) => evaluateRule(r, c, oppCountry));
  const fails = evaluated.filter((r) => r.status === "FAIL");
  const nat = evaluated.find((r) => r.key === "nationality");
  const deg = evaluated.find((r) => r.key === "degreeLevel");
  let verdict: "ELIGIBLE" | "LIKELY_ELIGIBLE" | "UNCONFIRMED" | "INELIGIBLE";
  if (fails.length) verdict = "INELIGIBLE";
  else if (nat?.status === "PASS" && deg?.status === "PASS" && !evaluated.some((r) => r.status === "UNKNOWN")) verdict = "ELIGIBLE";
  else if (evaluated.some((r) => r.status === "PASS")) verdict = "LIKELY_ELIGIBLE";
  else verdict = "UNCONFIRMED";
  return { verdict, rules: evaluated, blockers: fails.map((f) => f.detail) };
}
