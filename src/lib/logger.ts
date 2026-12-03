import { db } from "@/db";
import { appLogs } from "@/db/schema";

type Level = "info" | "warn" | "error";

/** Writes to stdout and to the app_logs table (best-effort). */
export async function log(level: Level, scope: string, message: string, meta?: unknown) {
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${scope}: ${message}`;
  if (level === "error") console.error(line, meta ?? "");
  else if (process.env.NODE_ENV !== "test") console.log(line);
  try {
    await db.insert(appLogs).values({ level, scope, message: message.slice(0, 2000), meta: meta === undefined ? null : JSON.parse(JSON.stringify(meta, errReplacer)) });
  } catch {
    /* logging must never throw */
  }
}

function errReplacer(_k: string, v: unknown) {
  if (v instanceof Error) return { name: v.name, message: v.message, stack: v.stack?.split("\n").slice(0, 5).join("\n") };
  return v;
}
