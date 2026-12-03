/**
 * Seeds monitored sources + verified opportunities, and (optionally) creates the
 * owner account from SEED_EMAIL / SEED_PASSWORD and pre-fills its profile.
 * Normally you don't need this: the first-run /setup page does the same.
 */
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, pool } from "../src/db";
import { users } from "../src/db/schema";
import { seedForUser, seedGlobal } from "../src/lib/seed-data";

async function main() {
  console.log("global:", await seedGlobal());
  const email = process.env.SEED_EMAIL;
  const pw = process.env.SEED_PASSWORD;
  if (email && pw) {
    let u = await db.query.users.findFirst({ where: eq(users.email, email.toLowerCase()) });
    if (!u) [u] = await db.insert(users).values({ email: email.toLowerCase(), passwordHash: await bcrypt.hash(pw, 12), name: process.env.SEED_NAME ?? null }).returning();
    console.log("user:", await seedForUser(u.id, { includeChatHistory: process.env.SEED_CHAT_HISTORY !== "false", includeSamples: process.env.SEED_SAMPLES !== "false", fullName: process.env.SEED_NAME, email: email.toLowerCase() }));
  }
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
