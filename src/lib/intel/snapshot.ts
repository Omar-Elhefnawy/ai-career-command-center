/**
 * One call that answers the three core questions — Where am I now? What am I
 * missing? What should I do next? — used by the dashboard, reports and advisor.
 */
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { applications, opportunities } from "@/db/schema";
import { loadProfileBundle } from "@/lib/profile";
import { allReadiness } from "./readiness";
import { analyzeStrengths, analyzeWeaknesses } from "./strengths";
import { prioritizeGaps } from "./roadmap";
import { academicLoad } from "./academic";
import { buildActions } from "./actions";

export async function careerSnapshot(userId: string) {
  const b = await loadProfileBundle(userId);
  const [readiness, gaps, load] = await Promise.all([allReadiness(b), prioritizeGaps(b), academicLoad(userId)]);
  const strengths = analyzeStrengths(b);
  const weaknesses = analyzeWeaknesses(b);
  const actions = await buildActions(userId, load, gaps);
  const topOpps = await db.select().from(opportunities).where(and(inArray(opportunities.status, ["OPEN", "UPCOMING", "UNCLEAR"]), ne(opportunities.eligibilityVerdict, "INELIGIBLE"))).orderBy(asc(opportunities.isSample), desc(opportunities.score)).limit(8);
  const appCounts = await db.select({ status: applications.status, n: sql<number>`count(*)::int` }).from(applications).where(eq(applications.userId, userId)).groupBy(applications.status);
  return { bundle: b, readiness, gaps, load, strengths, weaknesses, actions, topOpps, appCounts };
}
export type CareerSnapshot = Awaited<ReturnType<typeof careerSnapshot>>;
