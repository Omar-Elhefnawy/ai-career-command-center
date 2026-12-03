/**
 * GitHub integration via the official REST API (public data; optional token
 * for higher rate limits). Repos become *candidate evidence* that the user must
 * confirm — a commit alone is never an achievement.
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, proposedChanges } from "@/db/schema";
import { extractSkills } from "@/lib/taxonomy";


async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`${process.env.GITHUB_API_URL ?? "https://api.github.com"}${path}`, {
    headers: { accept: "application/vnd.github+json", "user-agent": "career-command-center", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) throw Object.assign(new Error(`GitHub: not found (${path})`), { retryable: false });
  if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

interface Repo { name: string; full_name: string; html_url: string; description: string | null; language: string | null; fork: boolean; pushed_at: string; stargazers_count: number; topics?: string[] }

export async function syncGithub(userId: string) {
  const p = await db.query.profiles.findFirst({ where: eq(profiles.userId, userId) });
  if (!p?.githubUsername) return { skipped: "No GitHub username in profile" };
  const repos = await gh<Repo[]>(`/users/${encodeURIComponent(p.githubUsername)}/repos?sort=pushed&per_page=30`);
  const since = new Date(Date.now() - 90 * 86_400_000);
  let proposed = 0;
  for (const r of repos.filter((x) => !x.fork && new Date(x.pushed_at) > since).slice(0, 10)) {
    const dup = await db.select({ id: proposedChanges.id }).from(proposedChanges).where(and(eq(proposedChanges.userId, userId), eq(proposedChanges.origin, "GITHUB"), sql`${proposedChanges.payload}->>'repo' = ${r.full_name}`)).limit(1);
    if (dup.length) continue;
    let commits = 0;
    try {
      const c = await gh<unknown[]>(`/repos/${r.full_name}/commits?since=${since.toISOString()}&author=${encodeURIComponent(p.githubUsername)}&per_page=100`);
      commits = c.length;
    } catch { /* empty repos return 409 */ }
    const text = `${r.name} ${r.description ?? ""} ${r.language ?? ""} ${(r.topics ?? []).join(" ")}`;
    await db.insert(proposedChanges).values({
      userId, target: "PROFILE_ITEM", action: "CREATE", origin: "GITHUB",
      rationale: `GitHub activity detected: ${commits} commit(s) by you in the last 90 days${r.language ? `, mainly ${r.language}` : ""}. Is this a meaningful project for your CV? Approve only if it is; add what you built and how you tested it.`,
      payload: { repo: r.full_name, type: "PROJECT", title: r.name.replace(/[-_]/g, " "), description: r.description, links: [r.html_url], skills: extractSkills(text), bullets: [] },
    });
    proposed++;
  }
  return { repos: repos.length, proposed };
}
