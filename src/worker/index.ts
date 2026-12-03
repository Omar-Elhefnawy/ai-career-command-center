/**
 * Background worker: every minute it schedules due recurring jobs and drains
 * the queue. Run with `npm run worker` (Docker service "worker").
 */
import os from "node:os";
import { drain, recoverStale } from "@/lib/jobs/queue";
import { handlers, scheduleDueJobs } from "@/lib/jobs/handlers";
import { log } from "@/lib/logger";
import { pool } from "@/db";

const WORKER_ID = `${os.hostname()}:${process.pid}`;
const TICK_MS = Number(process.env.WORKER_TICK_MS ?? 60_000);
let stopping = false;
let wake: (() => void) | null = null;

async function tick() {
  try {
    await recoverStale();
    const scheduled = await scheduleDueJobs();
    if (scheduled.length) await log("info", "worker", `Scheduled: ${scheduled.join(", ")}`);
    const n = await drain(WORKER_ID, handlers, TICK_MS - 5_000);
    if (n) await log("info", "worker", `Processed ${n} job(s)`);
  } catch (e) {
    await log("error", "worker", "Tick failed", e);
  }
}

async function main() {
  await log("info", "worker", `Worker ${WORKER_ID} started (tick ${TICK_MS / 1000}s)`);
  if (process.argv.includes("--once")) {
    await tick();
    await pool.end();
    return;
  }
  while (!stopping) {
    const started = Date.now();
    await tick();
    const wait = Math.max(1_000, TICK_MS - (Date.now() - started));
    await new Promise<void>((r) => { const t = setTimeout(r, wait); wake = () => { clearTimeout(t); r(); }; });
    wake = null;
  }
  await pool.end();
}

for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopping = true; console.log(`Worker stopping (${sig})…`); wake?.(); });
main().catch((e) => { console.error(e); process.exit(1); });
