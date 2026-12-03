/**
 * Structured CV document. Every entry and bullet carries the id of the verified
 * profile item it came from, so any generated CV is traceable to the Master CV.
 */
import type { ProfileItem } from "@/db/schema";
import { verifiedSkillLevels, type ProfileBundle } from "@/lib/profile";
import { skillDef } from "@/lib/taxonomy";

export interface CvBullet { text: string; sourceItemId: string; origin: "VERBATIM" | "REWRITTEN" | "DESCRIPTION" }
export interface CvEntry { itemId: string; title: string; subtitle?: string; dates?: string; location?: string; bullets: CvBullet[]; skills: string[]; links: string[]; relevance?: number }
export interface CvSection { key: string; title: string; entries: CvEntry[] }
export interface CvDocument {
  header: { name: string; headline?: string; email?: string; phone?: string; location?: string; links: string[] };
  summary?: string;
  education: { university?: string; degree?: string; dates?: string; gpa?: string; details: string[] };
  sections: CvSection[];
  skills: { group: string; demonstrated: string[]; learning: string[] }[];
}

export const SECTION_TYPES: Record<string, { title: string; types: ProfileItem["type"][] }> = {
  research: { title: "Research Experience", types: ["RESEARCH", "PUBLICATION"] },
  experience: { title: "Experience & Industrial Training", types: ["INTERNSHIP", "EXPERIENCE"] },
  projects: { title: "Technical Projects", types: ["PROJECT"] },
  competitions: { title: "Competitions & Awards", types: ["COMPETITION", "AWARD"] },
  leadership: { title: "Leadership & Activities", types: ["LEADERSHIP", "EXTRACURRICULAR", "VOLUNTEERING"] },
  learning: { title: "Courses, Training & Certifications", types: ["COURSE", "TRAINING", "CERTIFICATION"] },
};
/** Industrial training / internships-in-disguise belong under Experience, not Courses. */
export function sectionOf(i: ProfileItem): string {
  if (i.type === "TRAINING" && /industrial|internship|in-?plant/i.test(`${i.title} ${i.description ?? ""}`)) return "experience";
  return Object.entries(SECTION_TYPES).find(([, d]) => d.types.includes(i.type))?.[0] ?? "learning";
}
export const DEFAULT_ORDER = ["research", "experience", "projects", "competitions", "leadership", "learning"];

function fmtDate(d: Date | null) {
  return d ? d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "";
}
export function itemDates(i: ProfileItem) {
  const s = fmtDate(i.startDate);
  const e = i.ongoing ? "Present" : fmtDate(i.endDate);
  return s && e ? `${s} – ${e}` : s || e || undefined;
}

export function itemToEntry(i: ProfileItem): CvEntry {
  const bullets: CvBullet[] = i.bullets.length
    ? i.bullets.map((t) => ({ text: t, sourceItemId: i.id, origin: "VERBATIM" as const }))
    : i.description ? [{ text: i.description, sourceItemId: i.id, origin: "DESCRIPTION" as const }] : [];
  for (const m of i.metrics) bullets.push({ text: m, sourceItemId: i.id, origin: "VERBATIM" });
  return { itemId: i.id, title: i.title, subtitle: [i.role, i.organization].filter(Boolean).join(", ") || undefined, dates: itemDates(i), location: i.location ?? undefined, bullets, skills: i.skills, links: i.links };
}

/** Master CV: every VERIFIED item, default order. Unverified records are excluded. */
export function buildMasterCv(b: ProfileBundle): CvDocument {
  const p = b.profile;
  const v = b.verifiedItems.filter((i) => i.type !== "EDUCATION");
  const sections: CvSection[] = DEFAULT_ORDER.map((key) => ({
    key, title: SECTION_TYPES[key].title,
    entries: v.filter((i) => sectionOf(i) === key).map(itemToEntry),
  })).filter((s) => s.entries.length);
  const edu = b.verifiedItems.find((i) => i.type === "EDUCATION");
  return {
    header: { name: p?.fullName ?? "Your Name", headline: p?.headline ?? undefined, email: p?.email ?? undefined, phone: p?.phone ?? undefined, location: p?.location ?? undefined, links: [p?.githubUsername ? `github.com/${p.githubUsername}` : "", p?.linkedinUrl ?? "", p?.website ?? ""].filter(Boolean) },
    summary: p?.summary ?? undefined,
    education: {
      university: [p?.university, p?.faculty].filter(Boolean).join(" — ") || undefined,
      degree: p?.major ? `B.Sc. ${p.major}` : undefined,
      dates: p?.expectedGraduation ? `Expected ${p.expectedGraduation}` : undefined,
      gpa: p?.verification === "VERIFIED" && p.gpa != null ? `GPA ${p.gpa.toFixed(2)}/${p.gpaScale.toFixed(2)}` : undefined,
      details: [...(edu?.bullets ?? []), ...(p?.academicYear ? [`Current: ${p.academicYear}`] : [])],
    },
    sections,
    skills: groupSkills(b),
  };
}

export function groupSkills(b: ProfileBundle) {
  const levels = verifiedSkillLevels(b);
  const groups: Record<string, { demonstrated: string[]; learning: string[] }> = {};
  const label: Record<string, string> = { HDL: "Hardware Description", LANGUAGE: "Programming", TOOL: "Tools", HARDWARE: "Hardware", CONCEPT: "Concepts", SOFT: "Professional" };
  for (const [name, lvl] of levels) {
    if (lvl === "NOT_ACQUIRED") continue;
    const cat = b.skills.find((s) => s.name === name)?.category ?? skillDef(name)?.category ?? "TOOL";
    const g = (groups[label[cat] ?? "Other"] ??= { demonstrated: [], learning: [] });
    (lvl === "DEMONSTRATED" ? g.demonstrated : g.learning).push(name);
  }
  return Object.entries(groups).map(([group, v]) => ({ group, ...v }));
}

export function cvToPlainLines(cv: CvDocument): string[] {
  const L: string[] = [cv.header.name, [cv.header.email, cv.header.phone, cv.header.location, ...cv.header.links].filter(Boolean).join(" | ")];
  if (cv.summary) L.push("", "SUMMARY", cv.summary);
  L.push("", "EDUCATION", [cv.education.university, cv.education.degree].filter(Boolean).join(" — "), [cv.education.dates, cv.education.gpa].filter(Boolean).join(" | "), ...cv.education.details);
  for (const s of cv.sections) {
    L.push("", s.title.toUpperCase());
    for (const e of s.entries) {
      L.push(`${e.title}${e.subtitle ? ` — ${e.subtitle}` : ""}${e.dates ? ` (${e.dates})` : ""}`);
      for (const b of e.bullets) L.push(`• ${b.text}`);
    }
  }
  L.push("", "SKILLS");
  for (const g of cv.skills) L.push(`${g.group}: ${[...g.demonstrated, ...g.learning.map((x) => `${x} (learning)`)].join(", ")}`);
  return L;
}
