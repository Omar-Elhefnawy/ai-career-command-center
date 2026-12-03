import { createHash } from "node:crypto";

export function sha(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function normalizeSpace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function slug(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

/** Strip HTML to readable text (no dependency; good enough for job descriptions). */
export function htmlToText(html: string): string {
  return normalizeSpace(
    html
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h\d|tr)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))),
  );
}

/** Dedupe key: same org + normalized title + location collapses repeats across sources. */
export function opportunityFingerprint(org: string, title: string, location?: string | null, externalId?: string | null): string {
  const t = title.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").replace(/\b(20\d\d|summer|winter|fall|spring|intern(ship)?|m\/f\/d|f\/m\/d|all genders)\b/g, (m) => (/(20\d\d)/.test(m) ? m : m.startsWith("intern") ? "intern" : m)).trim();
  const key = [org.toLowerCase().replace(/[^a-z0-9]/g, ""), normalizeSpace(t), (location ?? "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 24), externalId ?? ""].join("|");
  return sha(key).slice(0, 32);
}

export function truncate(s: string | null | undefined, n: number): string {
  if (!s) return "";
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

/** Find a short sentence around a regex match to show as evidence. */
export function evidenceSnippet(text: string, re: RegExp, radius = 110): string | null {
  const m = re.exec(text);
  if (!m) return null;
  const start = Math.max(0, m.index - radius);
  const end = Math.min(text.length, m.index + m[0].length + radius);
  return (start > 0 ? "…" : "") + text.slice(start, end).trim() + (end < text.length ? "…" : "");
}
