/**
 * Source adapters. Each uses an official/public access method:
 *  - GREENHOUSE: public Job Board API (boards-api.greenhouse.io)
 *  - LEVER: public Postings API (api.lever.co/v0/postings)
 *  - SMARTRECRUITERS: public Posting API (api.smartrecruiters.com/v1)
 *  - RSS: RSS/Atom feeds
 *  - PAGE_WATCH: change detection on an official program page (robots.txt respected)
 *  - CLAUDE_WEB_SEARCH: Anthropic web-search tool, results marked unverified until checked
 * `config.baseUrl` overrides the API host (used by tests with a local mock server).
 */
import { XMLParser } from "fast-xml-parser";
import type { Source } from "@/db/schema";
import { getLLM, parseJsonReply } from "@/lib/llm";
import { extractFields, extractSkills } from "@/lib/taxonomy";
import { htmlToText, sha } from "@/lib/text";
import { fetchJson, politeFetch } from "./http";
import type { RawOpportunity, SourceScanResult } from "./types";

interface Cfg {
  slug?: string;
  baseUrl?: string;
  query?: string;
  include?: string[]; // title regexes that must match (default: student roles)
  requireRelevance?: boolean; // drop postings with no target skill/field
  maxDetails?: number;
  organization?: string;
  queries?: string[];
  officialDomains?: string[];
  opportunityFingerprints?: string[];
  openPattern?: string;
  closedPattern?: string;
}

const DEFAULT_INCLUDE = ["intern", "internship", "student", "co-?op", "graduate", "trainee", "thesis", "praktikum", "werkstudent", "summer"];

function passesFilters(title: string, text: string, cfg: Cfg): boolean {
  const include = (cfg.include ?? DEFAULT_INCLUDE).map((p) => new RegExp(p, "i"));
  if (!include.some((re) => re.test(title))) return false;
  if (cfg.requireRelevance !== false) {
    const t = `${title} ${text}`;
    const relevant = extractFields(t).some((f) => f !== "Software") || extractSkills(t).some((s) => !["Web Development", "Teamwork & Communication", "Leadership", "Git", "Python", "Technical Writing"].includes(s));
    if (!relevant) return false;
  }
  return true;
}

function decodeEntities(s: string) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

async function scanGreenhouse(src: Source, cfg: Cfg): Promise<SourceScanResult> {
  const base = cfg.baseUrl ?? "https://boards-api.greenhouse.io";
  const data = await fetchJson<{ jobs: { id: number; title: string; absolute_url: string; location?: { name?: string }; updated_at?: string; content?: string }[] }>(`${base}/v1/boards/${cfg.slug}/jobs?content=true`);
  const log = [`Greenhouse board "${cfg.slug}": ${data.jobs.length} postings`];
  const items: RawOpportunity[] = [];
  for (const j of data.jobs) {
    const text = htmlToText(decodeEntities(j.content ?? ""));
    if (!passesFilters(j.title, text, cfg)) continue;
    items.push({ externalId: `gh-${j.id}`, title: j.title, organization: src.organization ?? cfg.slug!, officialUrl: j.absolute_url, location: j.location?.name, description: text, postedAt: j.updated_at ? new Date(j.updated_at) : undefined, verification: "OFFICIAL", status: "OPEN" });
  }
  log.push(`${items.length} matched filters`);
  return { items, complete: true, log };
}

async function scanLever(src: Source, cfg: Cfg): Promise<SourceScanResult> {
  const base = cfg.baseUrl ?? "https://api.lever.co";
  const data = await fetchJson<{ id: string; text: string; hostedUrl: string; categories?: { location?: string; commitment?: string }; descriptionPlain?: string; additionalPlain?: string; lists?: { text: string; content: string }[]; createdAt?: number }[]>(`${base}/v0/postings/${cfg.slug}?mode=json`);
  const log = [`Lever "${cfg.slug}": ${data.length} postings`];
  const items: RawOpportunity[] = [];
  for (const p of data) {
    const lists = (p.lists ?? []).map((l) => `${l.text}:\n${htmlToText(l.content)}`).join("\n");
    const text = [p.descriptionPlain, lists, p.additionalPlain].filter(Boolean).join("\n");
    if (!passesFilters(p.text, `${text} ${p.categories?.commitment ?? ""}`, cfg)) continue;
    items.push({ externalId: `lever-${p.id}`, title: p.text, organization: src.organization ?? cfg.slug!, officialUrl: p.hostedUrl, location: p.categories?.location, description: text, postedAt: p.createdAt ? new Date(p.createdAt) : undefined, verification: "OFFICIAL", status: "OPEN" });
  }
  log.push(`${items.length} matched filters`);
  return { items, complete: true, log };
}

async function scanSmartRecruiters(src: Source, cfg: Cfg): Promise<SourceScanResult> {
  const base = cfg.baseUrl ?? "https://api.smartrecruiters.com";
  const q = encodeURIComponent(cfg.query ?? "intern");
  const items: RawOpportunity[] = [];
  const log: string[] = [];
  let offset = 0;
  let total = Infinity;
  const all: { id: string; name: string; location?: { city?: string; country?: string; remote?: boolean }; releasedDate?: string; company?: { name?: string } }[] = [];
  while (offset < total && offset < 500) {
    const page = await fetchJson<{ totalFound: number; content: typeof all }>(`${base}/v1/companies/${cfg.slug}/postings?q=${q}&limit=100&offset=${offset}`);
    total = page.totalFound;
    all.push(...page.content);
    if (!page.content.length) break;
    offset += page.content.length;
  }
  log.push(`SmartRecruiters "${cfg.slug}" q=${cfg.query ?? "intern"}: ${all.length} postings`);
  // Title pre-filter first so we only fetch details for promising postings.
  const candidates = all.filter((p) => passesFilters(p.name, p.name, { ...cfg, requireRelevance: false }));
  const relevantByTitle = candidates.filter((p) => passesFilters(p.name, p.name, cfg));
  const toDetail = [...relevantByTitle, ...candidates.filter((c) => !relevantByTitle.includes(c))].slice(0, cfg.maxDetails ?? 25);
  for (const p of toDetail) {
    try {
      const d = await fetchJson<{ jobAd?: { sections?: Record<string, { text?: string }> }; postingUrl?: string; applyUrl?: string }>(`${base}/v1/companies/${cfg.slug}/postings/${p.id}`);
      const text = htmlToText(Object.values(d.jobAd?.sections ?? {}).map((s) => s.text ?? "").join("\n"));
      if (!passesFilters(p.name, text, cfg)) continue;
      items.push({ externalId: `sr-${p.id}`, title: p.name, organization: src.organization ?? p.company?.name ?? cfg.slug!, officialUrl: d.postingUrl ?? `https://jobs.smartrecruiters.com/${cfg.slug}/${p.id}`, city: p.location?.city, country: p.location?.country?.toUpperCase() === "DE" ? "Germany" : p.location?.country, remote: p.location?.remote, description: text, postedAt: p.releasedDate ? new Date(p.releasedDate) : undefined, verification: "OFFICIAL", status: "OPEN" });
    } catch (e) {
      log.push(`detail ${p.id} failed: ${(e as Error).message}`);
    }
  }
  log.push(`${items.length} relevant after detail check (${toDetail.length} inspected)`);
  // complete only if we inspected every candidate
  return { items, complete: toDetail.length === candidates.length, log };
}

async function scanRss(src: Source, cfg: Cfg): Promise<SourceScanResult> {
  const { text } = await politeFetch(src.url, { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml", respectRobots: true });
  const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" }).parse(text);
  type Entry = { title?: string | { "#text": string }; link?: string | { "@href": string } | { "@href": string }[]; description?: string; summary?: string; content?: string | { "#text": string }; pubDate?: string; updated?: string; guid?: string | { "#text": string }; id?: string };
  const entries: Entry[] = [xml?.rss?.channel?.item ?? xml?.feed?.entry ?? []].flat();
  const items: RawOpportunity[] = [];
  const str = (v: unknown): string => (typeof v === "string" ? v : v && typeof v === "object" && "#text" in v ? String((v as { "#text": string })["#text"]) : "");
  for (const e of entries) {
    const title = htmlToText(str(e.title));
    const link = typeof e.link === "string" ? e.link : Array.isArray(e.link) ? e.link[0]?.["@href"] : e.link?.["@href"];
    const body = htmlToText(str(e.description) || str(e.summary) || str(e.content));
    if (!title || !passesFilters(title, body, { include: cfg.include ?? [".*"], requireRelevance: cfg.requireRelevance })) continue;
    const org = cfg.organization ?? title.match(/\b(?:at|by|from)\s+([A-Z][\w&.\- ]{2,60}?)(?:\s+(?:in|for|20\d\d)|[,:–-]|$)/)?.[1]?.trim() ?? src.name;
    items.push({ externalId: `rss-${sha(str(e.guid) || str(e.id) || link || title).slice(0, 16)}`, title, organization: org, sourceUrl: link, officialUrl: src.official ? link : undefined, description: body, postedAt: e.pubDate || e.updated ? new Date(String(e.pubDate ?? e.updated)) : undefined, verification: src.official ? "OFFICIAL" : "SOURCE_LISTED" });
  }
  return { items, complete: false, log: [`Feed: ${entries.length} entries, ${items.length} relevant`] };
}

async function scanPageWatch(src: Source, cfg: Cfg): Promise<SourceScanResult> {
  const { text: html } = await politeFetch(src.url, { accept: "text/html", respectRobots: true });
  const text = htmlToText(html);
  const hash = sha(text);
  const changed = !!src.pageHash && src.pageHash !== hash;
  const log = [`Fetched ${src.url} (${text.length} chars) — ${src.pageHash ? (changed ? "CHANGED since last check" : "unchanged") : "first snapshot"}`];
  const open = new RegExp(cfg.openPattern ?? "(applications?|portal|call)[^.]{0,40}\\b(is |are )?(now )?open\\b|apply now", "i").test(text);
  const closed = new RegExp(cfg.closedPattern ?? "(applications?|portal)[^.]{0,60}\\b(is |are )?(now )?closed\\b", "i").test(text);
  if (open || closed) log.push(`Status signal on page: ${closed ? "CLOSED" : "OPEN"}`);
  return { items: [], complete: false, log, pageChanged: changed, pageHash: hash, ...({ statusSignal: closed ? "CLOSED" : open ? "OPEN" : null, pageText: text } as object) };
}

async function scanClaudeSearch(src: Source, cfg: Cfg, profileSummary: string): Promise<SourceScanResult> {
  const llm = getLLM();
  if (!llm?.webSearch) throw Object.assign(new Error("CLAUDE_WEB_SEARCH requires ANTHROPIC_API_KEY (LLM_PROVIDER=anthropic)"), { retryable: false });
  const items: RawOpportunity[] = [];
  const log: string[] = [];
  for (const q of cfg.queries ?? []) {
    const res = await llm.webSearch(
      `Find currently open or upcoming opportunities for this candidate.\nSearch focus: ${q}\nCandidate: ${profileSummary}\n\nReturn ONLY a JSON array (max 8) of objects: {"title","organization","officialUrl","category","location","deadline" (ISO date or null if not stated),"funding" (FULLY_FUNDED|PARTIALLY_FUNDED|PAID|UNFUNDED|UNKNOWN),"eligibilityQuote" (verbatim sentence about who can apply, or null),"description" (2-4 factual sentences from the page)}.\nRules: only include items you actually found in search results; prefer the organisation's own website for officialUrl; never guess deadlines or eligibility — use null.`,
      { maxUses: 6, maxTokens: 4000, allowedDomains: cfg.officialDomains },
    );
    let parsed: { title: string; organization: string; officialUrl?: string; category?: string; location?: string; deadline?: string | null; funding?: RawOpportunity["funding"]; eligibilityQuote?: string | null; description?: string }[] = [];
    try { parsed = parseJsonReply(res.text); } catch { log.push(`"${q}": could not parse model output`); continue; }
    const cited = new Set(res.citations.map((c) => c.url.replace(/[#?].*$/, "")));
    for (const p of parsed) {
      if (!p.title || !p.organization) continue;
      const url = p.officialUrl?.replace(/[#?].*$/, "");
      const inCitations = !!url && cited.has(url);
      items.push({
        title: p.title, organization: p.organization, officialUrl: p.officialUrl, sourceUrl: p.officialUrl, location: p.location,
        description: [p.description, p.eligibilityQuote].filter(Boolean).join("\n"),
        deadline: p.deadline ? new Date(p.deadline) : undefined, deadlineText: p.deadline ? "Reported by web search — verify on the official page" : undefined,
        funding: p.funding, status: "UNCLEAR",
        // Web-search findings are never auto-trusted: at best SOURCE_LISTED when the URL appeared in search citations.
        verification: inCitations ? "SOURCE_LISTED" : "UNVERIFIED",
      });
    }
    log.push(`"${q}": ${parsed.length} results (${res.citations.length} citations)`);
  }
  return { items, complete: false, log };
}

export async function scanSource(src: Source, profileSummary = ""): Promise<SourceScanResult & { statusSignal?: string | null; pageText?: string }> {
  const cfg = (src.config ?? {}) as Cfg;
  switch (src.type) {
    case "GREENHOUSE": return scanGreenhouse(src, cfg);
    case "LEVER": return scanLever(src, cfg);
    case "SMARTRECRUITERS": return scanSmartRecruiters(src, cfg);
    case "RSS": return scanRss(src, cfg);
    case "PAGE_WATCH": return scanPageWatch(src, cfg);
    case "CLAUDE_WEB_SEARCH": return scanClaudeSearch(src, cfg, profileSummary);
  }
}
