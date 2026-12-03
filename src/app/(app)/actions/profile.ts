"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { languageTests, profileItems, profiles, referees, skills, skillEvidence } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canonicalSkill, skillDef } from "@/lib/taxonomy";
import { decideChange, linkSkillEvidence } from "@/lib/activity";
import { rescoreAll } from "@/lib/opportunities/ingest";
import { csv, formObj, lines, optDate, optNum } from "./common";

const ITEM_TYPES = ["EDUCATION", "PROJECT", "EXPERIENCE", "INTERNSHIP", "RESEARCH", "PUBLICATION", "COMPETITION", "LEADERSHIP", "CERTIFICATION", "COURSE", "AWARD", "TRAINING", "EXTRACURRICULAR", "VOLUNTEERING"] as const;

const ProfileSchema = z.object({
  fullName: z.string().max(120).optional(), headline: z.string().max(200).optional(), email: z.string().email().optional(), phone: z.string().max(40).optional(),
  website: z.string().max(300).optional(), githubUsername: z.string().regex(/^[A-Za-z0-9-]{1,39}$/, "Invalid GitHub username").optional(), linkedinUrl: z.string().max(300).optional(),
  university: z.string().max(200).optional(), faculty: z.string().max(200).optional(), major: z.string().max(200).optional(), academicYear: z.string().max(60).optional(),
  expectedGraduation: optNum, gpa: optNum, gpaScale: optNum, creditHours: optNum, nationality: z.string().max(80).optional(), location: z.string().max(120).optional(),
  interests: z.string().optional(), objectives: z.string().optional(), summary: z.string().max(2000).optional(),
});

export async function saveProfile(fd: FormData) {
  const u = await requireUser();
  const d = ProfileSchema.parse(formObj(fd));
  if (d.gpa != null && (d.gpa < 0 || d.gpa > (d.gpaScale ?? 4))) throw new Error("GPA out of range");
  await db.update(profiles).set({
    ...d, expectedGraduation: d.expectedGraduation, gpa: d.gpa, gpaScale: d.gpaScale ?? 4, creditHours: d.creditHours,
    interests: lines(d.interests), objectives: lines(d.objectives),
    // editing keeps the profile in its current state; verification is explicit
  }).where(eq(profiles.userId, u.id));
  await rescoreAll(u.id);
  revalidatePath("/", "layout");
}

export async function verifyProfile() {
  const u = await requireUser();
  await db.update(profiles).set({ verification: "VERIFIED" }).where(eq(profiles.userId, u.id));
  await rescoreAll(u.id);
  revalidatePath("/", "layout");
}

const ItemSchema = z.object({
  id: z.string().optional(), type: z.enum(ITEM_TYPES), title: z.string().min(1).max(200), organization: z.string().max(200).optional(), role: z.string().max(120).optional(),
  location: z.string().max(120).optional(), startDate: optDate, endDate: optDate, ongoing: z.string().optional(), description: z.string().max(4000).optional(),
  bullets: z.string().optional(), skills: z.string().optional(), links: z.string().optional(), metrics: z.string().optional(), verify: z.string().optional(),
});

export async function saveItem(fd: FormData) {
  const u = await requireUser();
  const d = ItemSchema.parse(formObj(fd));
  const skillNames = [...new Set(csv(d.skills).map(canonicalSkill))];
  const links = lines(d.links);
  for (const l of links) if (!/^(https?:\/\/|[\w.-]+\.[a-z]{2,})/i.test(l)) throw new Error(`Invalid link: ${l}`);
  const values = {
    type: d.type, title: d.title, organization: d.organization ?? null, role: d.role ?? null, location: d.location ?? null, startDate: d.startDate, endDate: d.endDate,
    ongoing: d.ongoing === "on", description: d.description ?? null, bullets: lines(d.bullets), skills: skillNames, links, metrics: lines(d.metrics),
  };
  let id = d.id;
  if (id) {
    const existing = await db.query.profileItems.findFirst({ where: and(eq(profileItems.id, id), eq(profileItems.userId, u.id)) });
    if (!existing) throw new Error("Not found");
    await db.update(profileItems).set({ ...values, ...(d.verify === "on" ? { status: "VERIFIED" as const } : {}) }).where(eq(profileItems.id, id));
  } else {
    const [row] = await db.insert(profileItems).values({ ...values, userId: u.id, origin: "USER", status: d.verify === "on" ? "VERIFIED" : "PENDING" }).returning();
    id = row.id;
  }
  // ensure skill records exist (pending until the user verifies them) and link evidence
  for (const s of skillNames) await db.insert(skills).values({ userId: u.id, name: s, category: skillDef(s)?.category ?? "TOOL", level: "DEMONSTRATED", status: d.verify === "on" ? "VERIFIED" : "PENDING", origin: "USER" }).onConflictDoNothing();
  await db.delete(skillEvidence).where(eq(skillEvidence.itemId, id!));
  await linkSkillEvidence(u.id, id!, skillNames);
  await rescoreAll(u.id);
  revalidatePath("/", "layout");
  redirect("/cv?tab=records");
}

export async function setItemStatus(id: string, status: "VERIFIED" | "REJECTED" | "PENDING") {
  const u = await requireUser();
  await db.update(profileItems).set({ status }).where(and(eq(profileItems.id, id), eq(profileItems.userId, u.id)));
  if (status === "VERIFIED") {
    // verifying an item verifies the skills it evidences
    const it = await db.query.profileItems.findFirst({ where: eq(profileItems.id, id) });
    if (it?.skills.length) await db.update(skills).set({ status: "VERIFIED" }).where(and(eq(skills.userId, u.id), inArray(skills.name, it.skills), eq(skills.status, "PENDING")));
  }
  await rescoreAll(u.id);
  revalidatePath("/", "layout");
}

export async function deleteItem(id: string) {
  const u = await requireUser();
  await db.delete(profileItems).where(and(eq(profileItems.id, id), eq(profileItems.userId, u.id)));
  revalidatePath("/", "layout");
}

export async function decide(changeId: string, approve: boolean) {
  const u = await requireUser();
  await decideChange(u.id, changeId, approve);
  await rescoreAll(u.id);
  revalidatePath("/", "layout");
}

const SkillSchema = z.object({ name: z.string().min(1).max(80), level: z.enum(["DEMONSTRATED", "LEARNING", "NOT_ACQUIRED"]), category: z.string().optional(), notes: z.string().max(500).optional() });
export async function saveSkill(fd: FormData) {
  const u = await requireUser();
  const d = SkillSchema.parse(formObj(fd));
  const name = canonicalSkill(d.name);
  await db.insert(skills).values({ userId: u.id, name, level: d.level, category: d.category ?? skillDef(name)?.category ?? "TOOL", notes: d.notes, status: "VERIFIED", origin: "USER" })
    .onConflictDoUpdate({ target: [skills.userId, skills.name], set: { level: d.level, notes: d.notes, status: "VERIFIED" } });
  await rescoreAll(u.id);
  revalidatePath("/", "layout");
}
export async function setSkillStatus(id: string, status: "VERIFIED" | "REJECTED") {
  const u = await requireUser();
  await db.update(skills).set({ status }).where(and(eq(skills.id, id), eq(skills.userId, u.id)));
  revalidatePath("/", "layout");
}
export async function deleteSkill(id: string) {
  const u = await requireUser();
  await db.delete(skills).where(and(eq(skills.id, id), eq(skills.userId, u.id)));
  revalidatePath("/", "layout");
}

export async function addReferee(fd: FormData) {
  const u = await requireUser();
  const d = z.object({ name: z.string().min(1).max(120), title: z.string().max(120).optional(), organization: z.string().max(160).optional(), email: z.string().email().optional(), relationship: z.string().max(200).optional(), strength: z.string().max(300).optional() }).parse(formObj(fd));
  await db.insert(referees).values({ ...d, userId: u.id });
  revalidatePath("/profile");
}
export async function deleteReferee(id: string) {
  const u = await requireUser();
  await db.delete(referees).where(and(eq(referees.id, id), eq(referees.userId, u.id)));
  revalidatePath("/profile");
}
export async function addLanguageTest(fd: FormData) {
  const u = await requireUser();
  const d = z.object({ test: z.string().min(1).max(40), status: z.enum(["PLANNED", "BOOKED", "TAKEN"]), score: z.string().max(40).optional(), date: optDate }).parse(formObj(fd));
  await db.insert(languageTests).values({ ...d, userId: u.id });
  revalidatePath("/profile");
}
export async function deleteLanguageTest(id: string) {
  const u = await requireUser();
  await db.delete(languageTests).where(and(eq(languageTests.id, id), eq(languageTests.userId, u.id)));
  revalidatePath("/profile");
}

export async function verifyAllFromBrief() {
  const u = await requireUser();
  const items = await db.select().from(profileItems).where(and(eq(profileItems.userId, u.id), eq(profileItems.origin, "SPEC_SEED"), eq(profileItems.status, "PENDING")));
  for (const it of items) await setItemStatus(it.id, "VERIFIED");
  await db.update(skills).set({ status: "VERIFIED" }).where(and(eq(skills.userId, u.id), eq(skills.origin, "SPEC_SEED"), eq(skills.status, "PENDING")));
  revalidatePath("/", "layout");
}
