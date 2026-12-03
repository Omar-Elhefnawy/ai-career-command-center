"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, hashPassword, hasAnyUser, verifyPassword } from "@/lib/auth";
import { seedForUser, seedGlobal } from "@/lib/seed-data";
import { clearFailures, recordFailure, throttled } from "../api/auth/route-helpers";

async function ip() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export async function login(_: unknown, form: FormData) {
  const parsed = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Enter a valid email and password." };
  const who = await ip();
  if (throttled(who)) return { error: "Too many attempts. Try again in 15 minutes." };
  const u = await db.query.users.findFirst({ where: eq(users.email, parsed.data.email.toLowerCase()) });
  if (!u || !(await verifyPassword(parsed.data.password, u.passwordHash))) {
    recordFailure(who);
    return { error: "Invalid email or password." };
  }
  clearFailures(who);
  await createSession(u.id);
  redirect("/");
}

const SetupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email(),
  password: z.string().min(10, "Use at least 10 characters"),
  importChat: z.string().optional(),
  samples: z.string().optional(),
});

export async function setup(_: unknown, form: FormData) {
  if (await hasAnyUser()) return { error: "Setup already completed. Sign in instead." };
  const parsed = SetupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const [u] = await db.insert(users).values({ name: parsed.data.name, email: parsed.data.email.toLowerCase(), passwordHash: await hashPassword(parsed.data.password) }).returning();
  await seedGlobal();
  await seedForUser(u.id, { includeChatHistory: parsed.data.importChat === "on", includeSamples: parsed.data.samples === "on", fullName: parsed.data.name, email: parsed.data.email.toLowerCase() });
  await createSession(u.id);
  redirect("/");
}
