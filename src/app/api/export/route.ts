import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { currentUserId } from "@/lib/auth";

export const runtime = "nodejs";

/** Full personal-data export (everything owned by the user, minus the password hash). */
export async function GET() {
  const uid = await currentUserId();
  if (!uid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const by = <T extends { userId: unknown }>(t: T) => eq(t.userId as never, uid);
  const user = await db.query.users.findFirst({ where: eq(s.users.id, uid) });
  const convs = await db.select().from(s.conversations).where(by(s.conversations));
  const data = {
    exportedAt: new Date().toISOString(),
    user: { id: user?.id, email: user?.email, name: user?.name, createdAt: user?.createdAt },
    profile: await db.select().from(s.profiles).where(by(s.profiles)),
    settings: await db.select().from(s.settings).where(by(s.settings)),
    profileItems: await db.select().from(s.profileItems).where(by(s.profileItems)),
    skills: await db.select().from(s.skills).where(by(s.skills)),
    referees: await db.select().from(s.referees).where(by(s.referees)),
    languageTests: await db.select().from(s.languageTests).where(by(s.languageTests)),
    activities: await db.select().from(s.activities).where(by(s.activities)),
    proposedChanges: await db.select().from(s.proposedChanges).where(by(s.proposedChanges)),
    cvVersions: await db.select().from(s.cvVersions).where(by(s.cvVersions)),
    applications: await db.select().from(s.applications).where(by(s.applications)),
    documents: await db.select().from(s.appDocuments).where(by(s.appDocuments)),
    courses: await db.select().from(s.courses).where(by(s.courses)),
    academicEvents: await db.select().from(s.academicEvents).where(by(s.academicEvents)),
    tasks: await db.select().from(s.tasks).where(by(s.tasks)),
    skillGaps: await db.select().from(s.skillGaps).where(by(s.skillGaps)),
    readinessSnapshots: await db.select().from(s.readinessSnapshots).where(by(s.readinessSnapshots)),
    notifications: await db.select().from(s.notifications).where(by(s.notifications)),
    reports: await db.select().from(s.reports).where(by(s.reports)),
    savedOpportunities: await db.select().from(s.userOpportunities).where(by(s.userOpportunities)),
    conversations: await Promise.all(convs.map(async (c) => ({ ...c, messages: await db.select().from(s.chatMessages).where(eq(s.chatMessages.conversationId, c.id)) }))),
  };
  return new NextResponse(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="career-data-${new Date().toISOString().slice(0, 10)}.json"`, "cache-control": "no-store" } });
}
