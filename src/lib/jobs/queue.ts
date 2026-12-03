/**
 * Postgres-backed job queue. Workers claim jobs with FOR UPDATE SKIP LOCKED,
 * so several workers (or the cron HTTP endpoint) can run safely in parallel.
 * Failures retry with exponential backoff, then become DEAD.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { jobRuns } from "@/db/schema";
import { log } from "@/lib/logger";

export type JobType =
  | "SCAN_SOURCE" | "RESCORE" | "DEADLINE_REMINDERS" | "EXPIRE_OPPORTUNITIES" | "WEEKLY_REPORT" | "MONTHLY_REPORT"
  | "ANALYZE_ACTIVITY" | "GITHUB_SYNC" | "READINESS_SNAPSHOT" | "RECOMPUTE_GAPS";

export interface JobContext { id: string; type: JobType; payload: Record<string, unknown>; sourceId: string | null; log: (msg: string) => void }
export type Handler = (ctx: JobContext) => Promise<Record<string, unknown> | void>;

export class NonRetryableError extends Error {}

export async function enqueue(type: JobType, opts: { payload?: Record<string, unknown>; sourceId?: string; runAfter?: Date; maxAttempts?: number; dedupe?: boolean } = {}) {
  if (opts.dedupe !== false) {
    // Don't stack identical pending jobs.
    const pending = await db.select({ id: jobRuns.id }).from(jobRuns).where(and(eq(jobRuns.type, type), inArray(jobRuns.status, ["QUEUED", "RUNNING"]), opts.sourceId ? eq(jobRuns.sourceId, opts.sourceId) : sql`${jobRuns.sourceId} is null`, opts.payload ? sql`${jobRuns.payload} = ${JSON.stringify(opts.payload)}::jsonb` : sql`true`)).limit(1);
    if (pending.length) return pending[0].id;
  }
  const [row] = await db.insert(jobRuns).values({ type, payload: opts.payload ?? null, sourceId: opts.sourceId ?? null, runAfter: opts.runAfter ?? new Date(), maxAttempts: opts.maxAttempts ?? 3 }).returning({ id: jobRuns.id });
  return row.id;
}

/** Atomically claim the next due job. */
export async function claimNext(workerId: string) {
  const res = await db.execute(sql`
    update job_runs set status = 'RUNNING', started_at = now(), attempts = attempts + 1, locked_by = ${workerId}
    where id = (
      select id from job_runs where status in ('QUEUED','FAILED') and run_after <= now() and attempts < max_attempts
      order by run_after asc for update skip locked limit 1
    ) returning id, type, payload, source_id, attempts, max_attempts`);
  const r = res.rows[0] as { id: string; type: JobType; payload: Record<string, unknown> | null; source_id: string | null; attempts: number; max_attempts: number } | undefined;
  return r ?? null;
}

/** Recover jobs left RUNNING by a crashed worker. */
export async function recoverStale(minutes = 30) {
  await db.execute(sql`update job_runs set status = 'FAILED', error = coalesce(error,'') || ' [recovered: worker died]', run_after = now()
    where status = 'RUNNING' and started_at < now() - (${minutes} || ' minutes')::interval`);
}

export async function runJob(job: NonNullable<Awaited<ReturnType<typeof claimNext>>>, handlers: Record<string, Handler>) {
  const lines: string[] = [];
  const ctx: JobContext = { id: job.id, type: job.type, payload: job.payload ?? {}, sourceId: job.source_id, log: (m) => lines.push(`[${new Date().toISOString()}] ${m}`) };
  const h = handlers[job.type];
  try {
    if (!h) throw new NonRetryableError(`No handler for ${job.type}`);
    const stats = await h(ctx);
    await db.update(jobRuns).set({ status: "SUCCEEDED", finishedAt: new Date(), log: lines, stats: stats ?? null, error: null }).where(eq(jobRuns.id, job.id));
    return { ok: true as const, stats };
  } catch (e) {
    const err = e as Error & { retryable?: boolean };
    const retryable = !(err instanceof NonRetryableError) && err.retryable !== false;
    const exhausted = job.attempts >= job.max_attempts || !retryable;
    const backoffMs = Math.min(60 * 60_000, 2 ** job.attempts * 60_000); // 2m, 4m, 8m … max 1h
    lines.push(`ERROR: ${err.message}`);
    await db.update(jobRuns).set({ status: exhausted ? "DEAD" : "FAILED", finishedAt: new Date(), log: lines, error: err.message.slice(0, 2000), runAfter: new Date(Date.now() + backoffMs) }).where(eq(jobRuns.id, job.id));
    await log(exhausted ? "error" : "warn", `job:${job.type}`, `${exhausted ? "Gave up" : `Attempt ${job.attempts} failed, retrying`}: ${err.message}`, { jobId: job.id });
    return { ok: false as const, error: err.message, exhausted };
  }
}

/** Process due jobs until none remain or the time budget is used. */
export async function drain(workerId: string, handlers: Record<string, Handler>, budgetMs = 50_000) {
  const start = Date.now();
  let processed = 0;
  while (Date.now() - start < budgetMs) {
    const job = await claimNext(workerId);
    if (!job) break;
    await runJob(job, handlers);
    processed++;
  }
  return processed;
}

export async function recentJobs(limit = 50) {
  return db.select().from(jobRuns).orderBy(desc(jobRuns.createdAt)).limit(limit);
}
