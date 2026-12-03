import "server-only";
import { z } from "zod";

/** Parse FormData into an object; empty strings become undefined. */
export function formObj(fd: FormData): Record<string, string | undefined> {
  const o: Record<string, string | undefined> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") o[k] = v.trim() === "" ? undefined : v.trim();
  return o;
}
export const lines = (s?: string) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
export const csv = (s?: string) => (s ? s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : []);
export const optDate = z.string().optional().transform((s) => (s ? new Date(s) : null)).refine((d) => d === null || !Number.isNaN(d.getTime()), "Invalid date");
export const optNum = z.string().optional().transform((s) => (s === undefined ? null : Number(s))).refine((n) => n === null || Number.isFinite(n), "Invalid number");
export const url = z.string().url().max(2000);
