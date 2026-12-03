// Simple in-memory login throttle (per IP). Adequate for a single-owner app.
const attempts = new Map<string, { n: number; until: number }>();

export function throttled(ip: string): boolean {
  const a = attempts.get(ip);
  return !!a && a.n >= 5 && Date.now() < a.until;
}
export function recordFailure(ip: string) {
  const a = attempts.get(ip) ?? { n: 0, until: 0 };
  a.n += 1;
  a.until = Date.now() + 15 * 60_000;
  attempts.set(ip, a);
}
export function clearFailures(ip: string) {
  attempts.delete(ip);
}
