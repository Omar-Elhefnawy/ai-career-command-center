import { Client } from "pg";
import { execSync } from "node:child_process";

/** Fresh schema for every test run. Uses TEST_DATABASE_URL (never your dev DB). */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://career:career@localhost:5432/career_test";
  if (!/test/.test(url)) throw new Error("Refusing to run tests against a database whose name doesn't contain 'test'");
  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query("drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;");
  await c.end();
  execSync("npx tsx scripts/migrate.ts", { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
}
