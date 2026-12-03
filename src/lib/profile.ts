import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { profiles, profileItems, skills, settings, skillEvidence, languageTests, referees } from "@/db/schema";
import type { Profile, ProfileItem, Skill, Settings } from "@/db/schema";

export interface ProfileBundle {
  userId: string;
  profile: Profile | null;
  items: ProfileItem[]; // all non-rejected items
  verifiedItems: ProfileItem[];
  skills: (Skill & { evidenceItemIds: string[] })[];
  settings: Settings | null;
  languageTests: (typeof languageTests.$inferSelect)[];
  referees: (typeof referees.$inferSelect)[];
}

export async function loadProfileBundle(userId: string): Promise<ProfileBundle> {
  const [profile, items, skillRows, ev, st, lt, refs] = await Promise.all([
    db.query.profiles.findFirst({ where: eq(profiles.userId, userId) }),
    db.select().from(profileItems).where(and(eq(profileItems.userId, userId), ne(profileItems.status, "REJECTED"))).orderBy(profileItems.sortOrder, profileItems.createdAt),
    db.select().from(skills).where(and(eq(skills.userId, userId), ne(skills.status, "REJECTED"))),
    db.select({ skillId: skillEvidence.skillId, itemId: skillEvidence.itemId }).from(skillEvidence).innerJoin(skills, eq(skills.id, skillEvidence.skillId)).where(eq(skills.userId, userId)),
    db.query.settings.findFirst({ where: eq(settings.userId, userId) }),
    db.select().from(languageTests).where(eq(languageTests.userId, userId)),
    db.select().from(referees).where(eq(referees.userId, userId)),
  ]);
  const evMap = new Map<string, string[]>();
  for (const e of ev) evMap.set(e.skillId, [...(evMap.get(e.skillId) ?? []), e.itemId]);
  return {
    userId,
    profile: profile ?? null,
    items,
    verifiedItems: items.filter((i) => i.status === "VERIFIED"),
    skills: skillRows.map((s) => ({ ...s, evidenceItemIds: evMap.get(s.id) ?? [] })),
    settings: st ?? null,
    languageTests: lt,
    referees: refs,
  };
}

/** Verified skill levels only — unverified skills never count as evidence. */
export function verifiedSkillLevels(b: ProfileBundle): Map<string, "DEMONSTRATED" | "LEARNING" | "NOT_ACQUIRED"> {
  const m = new Map<string, "DEMONSTRATED" | "LEARNING" | "NOT_ACQUIRED">();
  for (const s of b.skills) if (s.status === "VERIFIED") m.set(s.name, s.level);
  // A skill listed on a verified item is demonstrated even if not in the skills table
  for (const i of b.verifiedItems) for (const sk of i.skills) if (!m.has(sk)) m.set(sk, "DEMONSTRATED");
  return m;
}

/** Academic year as a number (1-5) when derivable from the profile text. */
export function studyYear(p: Profile | null): number | null {
  if (!p?.academicYear) return null;
  const words: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
  const m = p.academicYear.toLowerCase().match(/(\d)|first|second|third|fourth|fifth/);
  if (!m) return null;
  return m[1] ? Number(m[1]) : words[m[0]];
}
