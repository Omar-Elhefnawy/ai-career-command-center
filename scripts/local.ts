/**
 * No-Docker local mode (Windows, macOS, Linux): `npm run local`
 *
 * 1. Creates `.env` on first run (random AUTH_SECRET / CRON_SECRET).
 * 2. Runs a private PostgreSQL from npm (embedded-postgres) with data in ./.local-pg
 * 3. Applies migrations, seeds sources + verified opportunities.
 * 4. Builds the app if needed, then runs the web server AND the background worker.
 * Ctrl+C stops everything cleanly. Your data stays in ./.local-pg.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";

const ROOT = path.resolve(__dirname, "..");
const PG_DIR = path.join(ROOT, ".local-pg");
const PG_PORT = Number(process.env.LOCAL_PG_PORT ?? 54329);
const PG_USER = "career";
const PG_PASS = "career-local";
const DB_NAME = "career";
const LOCAL_URL = `postgresql://${PG_USER}:${PG_PASS}@127.0.0.1:${PG_PORT}/${DB_NAME}`;
const isWin = process.platform === "win32";
const npm = isWin ? "npm.cmd" : "npm";
const npx = isWin ? "npx.cmd" : "npx";

function log(msg: string) {
  console.log(`\x1b[36m[local]\x1b[0m ${msg}`);
}

function ensureEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!existsSync(envPath)) {
    const example = readFileSync(path.join(ROOT, ".env.example"), "utf8");
    const env = example
      .replace(/^DATABASE_URL=.*$/m, `DATABASE_URL="${LOCAL_URL}"`)
      .replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET="${randomBytes(48).toString("base64url")}"`)
      .replace(/^CRON_SECRET=.*$/m, `CRON_SECRET="${randomBytes(24).toString("base64url")}"`);
    writeFileSync(envPath, env);
    log("Created .env with fresh secrets (add ANTHROPIC_API_KEY there to enable AI features).");
  }
  // Load .env into this process (simple KEY="value" parser).
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
  // Local mode always uses the embedded database unless USE_EXTERNAL_DB=1.
  if (process.env.USE_EXTERNAL_DB !== "1") process.env.DATABASE_URL = LOCAL_URL;
}

function run(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv } = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...opts.env }, shell: isWin });
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`))));
  });
}

async function main() {
  ensureEnv();
  let pg: EmbeddedPostgres | null = null;
  if (process.env.USE_EXTERNAL_DB !== "1") {
    pg = new EmbeddedPostgres({ databaseDir: PG_DIR, user: PG_USER, password: PG_PASS, port: PG_PORT, persistent: true, createPostgresUser: process.env.LOCAL_PG_CREATE_USER === "1", onLog: () => {}, onError: (e) => console.error("[postgres]", e) });
    if (!existsSync(path.join(PG_DIR, "PG_VERSION"))) {
      log("First run: initialising a private PostgreSQL in .local-pg …");
      await pg.initialise();
    }
    await pg.start();
    const c = new Client({ connectionString: `postgresql://${PG_USER}:${PG_PASS}@127.0.0.1:${PG_PORT}/postgres` });
    await c.connect();
    const exists = await c.query("select 1 from pg_database where datname = $1", [DB_NAME]);
    if (!exists.rowCount) await c.query(`create database ${DB_NAME}`);
    await c.end();
    log(`PostgreSQL running on 127.0.0.1:${PG_PORT}`);
  }

  log("Applying migrations and seed data …");
  await run(npx, ["tsx", "scripts/migrate.ts"]);
  await run(npx, ["tsx", "scripts/seed.ts"]);

  if (!existsSync(path.join(ROOT, ".next", "BUILD_ID")) || process.argv.includes("--rebuild")) {
    log("Building the app (first run takes a minute) …");
    await run(npm, ["run", "build"]);
  }

  const port = process.env.PORT ?? "3000";
  log(`Starting web on http://localhost:${port} and the background worker …`);
  // Launch Node directly (no npx/shell wrappers) so stopping a child really stops it.
  const nextBin = require.resolve("next/dist/bin/next", { paths: [ROOT] });
  const children: ChildProcess[] = [
    spawn(process.execPath, [nextBin, "start", "-p", port], { cwd: ROOT, stdio: "inherit", env: process.env }),
    spawn(process.execPath, ["--import", "tsx", "src/worker/index.ts"], { cwd: ROOT, stdio: "inherit", env: process.env }),
  ];

  // Open the browser once the app answers its health check.
  if (!process.env.NO_BROWSER) void (async () => {
    const url = `http://localhost:${port}`;
    for (let i = 0; i < 90; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const res = await fetch(`${url}/api/health`);
        if (res.ok) {
          log(`Ready → ${url}`);
          const opener = isWin ? spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }) : spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { detached: true, stdio: "ignore" });
          opener.on("error", () => {});
          opener.unref();
          return;
        }
      } catch { /* not up yet */ }
    }
  })();

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    log("Stopping … (your data is kept in .local-pg)");
    await Promise.all(children.map((ch) => new Promise<void>((res) => {
      if (ch.exitCode !== null || ch.signalCode !== null) return res();
      ch.once("exit", () => res());
      ch.kill("SIGTERM");
      setTimeout(() => { if (ch.exitCode === null) ch.kill("SIGKILL"); res(); }, 8000);
    })));
    if (pg) await pg.stop().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  for (const ch of children) ch.on("exit", (code) => { if (!stopping) { log(`A process exited (code ${code}); shutting down.`); void stop(); } });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
