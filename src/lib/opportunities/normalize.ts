import { extractFields, extractSkills } from "@/lib/taxonomy";
import { opportunityFingerprint, sha } from "@/lib/text";
import type { NewOpportunity } from "@/db/schema";
import type { RawOpportunity } from "./types";
import { extractEligibility } from "./eligibility";

const CATEGORY_RULES: [RegExp, NewOpportunity["category"]][] = [
  [/master'?s?\s+(scholarship|fellowship)|scholarship.*master|erasmus mundus|graduate scholarship/i, "MASTERS_SCHOLARSHIP"],
  [/(research|teaching) assistantship|graduate assistant/i, "ASSISTANTSHIP"],
  [/summer (undergraduate )?research|research fellowship|\bsurf\b|\breu\b|\bssrf\b|summer research/i, "SUMMER_RESEARCH"],
  [/research (intern|internship)|research assistant intern/i, "RESEARCH_INTERNSHIP"],
  [/visiting student|exchange student/i, "VISITING_STUDENT"],
  [/scholarship|bursary|grant/i, "SCHOLARSHIP"],
  [/fellowship/i, "FELLOWSHIP"],
  [/master'?s (program|programme|degree)|\bm\.?sc\.? program/i, "MASTERS_PROGRAM"],
  [/competition|challenge|hackathon|olympiad|contest/i, "COMPETITION"],
  [/intern|internship|co-?op|working student|werkstudent|praktikum|placement|trainee/i, "INTERNSHIP"],
  [/bootcamp|training program|summer school|academy/i, "TRAINING_PROGRAM"],
];

export function classifyCategory(title: string, text = ""): NewOpportunity["category"] {
  for (const [re, cat] of CATEGORY_RULES) if (re.test(title)) return cat;
  for (const [re, cat] of CATEGORY_RULES) if (re.test(text.slice(0, 600))) return cat;
  return "OTHER";
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

/** Find an application deadline stated in text. Returns null when none is explicit (never guesses). */
export function extractDeadline(text: string): { date: Date; quote: string } | null {
  const patterns = [
    new RegExp(`(?:deadline|apply (?:by|before|until)|applications? (?:close|due|accepted until)|closing date)[^.\\n]{0,40}?((?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+20\\d\\d|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?,?\\s+20\\d\\d|20\\d\\d-\\d\\d-\\d\\d)`, "i"),
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const d = parseLooseDate(m[1]);
      if (d) return { date: d, quote: m[0].trim() };
    }
  }
  return null;
}

export function parseLooseDate(s: string): Date | null {
  const cleaned = s.replace(/(\d)(st|nd|rd|th)/i, "$1").replace(",", "");
  if (/^\d{4}-\d\d-\d\d$/.test(cleaned)) return new Date(cleaned + "T23:59:00Z");
  const t = Date.parse(cleaned + " 23:59 UTC");
  if (!Number.isNaN(t)) return new Date(t);
  const m = cleaned.match(/(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})/i);
  if (m) {
    const t2 = Date.parse(`${m[2]} ${m[1]} ${m[3]} 23:59 UTC`);
    if (!Number.isNaN(t2)) return new Date(t2);
  }
  return null;
}

export function detectFunding(text: string): { funding: NewOpportunity["funding"]; benefits: string[] } {
  const benefits: string[] = [];
  const add = (re: RegExp, label: string) => { if (re.test(text)) benefits.push(label); };
  add(/stipend|monthly allowance|living allowance/i, "Stipend");
  add(/tuition (fee )?(waiver|covered|paid)|full tuition/i, "Tuition covered");
  add(/accommodation|housing (is )?(provided|covered)|housing allowance/i, "Accommodation support");
  add(/travel (costs|expenses)?\s*(are )?(covered|reimbursed|paid)|flight|travel allowance/i, "Travel covered");
  add(/relocation/i, "Relocation support");
  add(/visa (costs|expenses|fees)?\s*(are )?(covered|support)/i, "Visa support");
  add(/health insurance/i, "Health insurance");
  let funding: NewOpportunity["funding"] = "UNKNOWN";
  if (/fully[- ]funded|full scholarship|full fellowship|all expenses (are )?covered/i.test(text)) funding = "FULLY_FUNDED";
  else if (/unpaid|no (stipend|compensation|salary)|self[- ]funded/i.test(text)) funding = "UNFUNDED";
  else if (/partial(ly)?[- ]funded|partial scholarship|tuition waiver only/i.test(text)) funding = "PARTIALLY_FUNDED";
  else if (/\$\s?\d+|€\s?\d+|chf\s?\d|salary|compensation|paid internship|hourly rate|per hour|\/hr/i.test(text) || benefits.includes("Stipend")) funding = "PAID";
  return { funding, benefits };
}

/** Split description into required vs preferred sections when headings exist. */
export function splitRequirements(text: string): { required: string; preferred: string } {
  const prefIdx = text.search(/(preferred|nice to have|bonus|desired|plus) (qualifications|skills|experience)?:?|nice-to-have/i);
  const reqIdx = text.search(/(required|minimum|basic) (qualifications|skills)|requirements:?|what you('ll)? (need|bring)|who you are|qualifications:?/i);
  if (prefIdx > -1 && reqIdx > -1 && prefIdx > reqIdx) return { required: text.slice(reqIdx, prefIdx), preferred: text.slice(prefIdx) };
  if (reqIdx > -1) return { required: text.slice(reqIdx), preferred: "" };
  return { required: text, preferred: "" };
}

export function normalize(raw: RawOpportunity, sourceId?: string | null): NewOpportunity {
  const text = `${raw.title}\n${raw.description ?? ""}`;
  const { required, preferred } = splitRequirements(raw.description ?? "");
  const requiredSkills = extractSkills(required);
  const preferredSkills = extractSkills(preferred).filter((s) => !requiredSkills.includes(s));
  const fund = raw.funding && raw.funding !== "UNKNOWN" ? { funding: raw.funding, benefits: raw.benefits ?? [] } : detectFunding(text);
  const dl = raw.deadline ? { date: raw.deadline, quote: raw.deadlineText ?? "" } : extractDeadline(raw.description ?? "");
  const now = Date.now();
  let status = raw.status ?? (raw.verification === "OFFICIAL" && raw.externalId ? "OPEN" : "UNCLEAR");
  if (dl && dl.date.getTime() < now) status = "CLOSED";
  if (raw.opensAt && raw.opensAt.getTime() > now) status = "UPCOMING";
  const eligibility = extractEligibility(text, raw.eligibility);
  const location = raw.location ?? [raw.city, raw.country].filter(Boolean).join(", ");
  const row: NewOpportunity = {
    fingerprint: opportunityFingerprint(raw.organization, raw.title, location, raw.externalId),
    externalId: raw.externalId,
    title: raw.title.trim(),
    organization: raw.organization.trim(),
    category: (raw.category as NewOpportunity["category"]) ?? classifyCategory(raw.title, raw.description),
    fields: extractFields(text),
    country: raw.country ?? guessCountry(location),
    city: raw.city ?? (location ? location.split(",")[0].trim() : null),
    remote: raw.remote ?? /remote/i.test(location ?? ""),
    description: raw.description?.slice(0, 20000),
    requirementsText: required.slice(0, 6000),
    requiredSkills,
    preferredSkills,
    eligibility,
    funding: fund.funding,
    benefits: fund.benefits,
    deadline: dl?.date ?? null,
    deadlineText: raw.deadlineText ?? dl?.quote ?? null,
    opensAt: raw.opensAt ?? null,
    duration: raw.duration ?? matchDuration(text),
    status,
    officialUrl: raw.officialUrl ?? null,
    sourceUrl: raw.sourceUrl ?? raw.officialUrl ?? null,
    sourceId: sourceId ?? null,
    verification: raw.verification,
  };
  row.contentHash = contentHash(row);
  return row;
}

/** Hash of the fields whose change matters to the user (drives change detection). */
export function contentHash(o: Partial<NewOpportunity>): string {
  const elig = ((o.eligibility as { key: string; requirement: string; params?: unknown }[] | null) ?? []).map((r) => [r.key, r.requirement, r.params ?? null]);
  return sha(JSON.stringify([o.title, o.deadline ? new Date(o.deadline).toISOString() : null, o.status, o.funding, elig, o.description?.length, o.requiredSkills]));
}

function matchDuration(text: string): string | null {
  const m = text.match(/(\d{1,2})\s*(?:-|to|–)?\s*(\d{1,2})?\s*(weeks|months)/i);
  return m ? m[0] : null;
}

const COUNTRY_HINTS: [RegExp, string][] = [
  [/united states|usa|\b(CA|TX|MA|WA|OR|NY|AZ|CO|NC)\b|california|texas|massachusetts/i, "United States"],
  [/germany|deutschland|munich|münchen|stuttgart|dresden|berlin|renningen|karlsruhe|schwieberdingen|reutlingen/i, "Germany"],
  [/switzerland|zurich|zürich|lausanne|geneva/i, "Switzerland"],
  [/canada|toronto|ontario|vancouver|montreal/i, "Canada"],
  [/belgium|leuven|brussels/i, "Belgium"],
  [/netherlands|delft|eindhoven|amsterdam/i, "Netherlands"],
  [/france|paris|grenoble|crolles/i, "France"],
  [/italy|milan|milano|agrate|catania/i, "Italy"],
  [/austria|villach|graz|vienna/i, "Austria"],
  [/egypt|cairo|giza|alexandria/i, "Egypt"],
  [/united kingdom|\buk\b|london|cambridge|bristol|edinburgh/i, "United Kingdom"],
  [/india|bangalore|bengaluru|hyderabad/i, "India"],
  [/saudi|kaust|thuwal|riyadh/i, "Saudi Arabia"],
];
export function guessCountry(loc?: string | null): string | null {
  if (!loc) return null;
  for (const [re, c] of COUNTRY_HINTS) if (re.test(loc)) return c;
  return null;
}
