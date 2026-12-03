import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { drain, recoverStale } from "@/lib/jobs/queue";
import { handlers, scheduleDueJobs } from "@/lib/jobs/handlers";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Alternative to the long-running worker for platforms with HTTP cron
 * (e.g. Vercel Cron, GitHub Actions, cron + curl). Requires CRON_SECRET.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await recoverStale();
  const scheduled = await scheduleDueJobs();
  const processed = await drain(`cron:${process.pid}`, handlers, 50_000);
  return NextResponse.json({ scheduled, processed });
}
export const GET = POST;
