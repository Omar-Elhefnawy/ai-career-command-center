/**
 * Polite HTTP client for source monitoring: identifies itself, respects
 * robots.txt for page/RSS sources, rate-limits per host and times out.
 * It never sends cookies or credentials, so it cannot bypass access controls.
 */
const UA = process.env.CRAWLER_USER_AGENT ?? "CareerCommandCenter/1.0 (personal opportunity monitor; respects robots.txt)";
const MIN_GAP_MS = Number(process.env.CRAWLER_MIN_GAP_MS ?? 1500);
const lastHit = new Map<string, number>();
const robotsCache = new Map<string, { disallow: string[]; allow: string[]; fetchedAt: number }>();

export class FetchError extends Error {
  constructor(message: string, public status?: number, public retryable = true) {
    super(message);
  }
}

async function throttle(host: string) {
  const last = lastHit.get(host) ?? 0;
  const wait = last + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHit.set(host, Date.now());
}

export function parseRobots(txt: string): { disallow: string[]; allow: string[] } {
  const disallow: string[] = [];
  const allow: string[] = [];
  let applies = false;
  let sawAgentBlock = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    const key = k.trim().toLowerCase();
    const val = rest.join(":").trim();
    if (key === "user-agent") {
      if (sawAgentBlock && !applies) { /* new group */ }
      applies = val === "*" || UA.toLowerCase().includes(val.toLowerCase());
      sawAgentBlock = true;
    } else if (applies && key === "disallow" && val) disallow.push(val);
    else if (applies && key === "allow" && val) allow.push(val);
  }
  return { disallow, allow };
}

export function robotsAllows(rules: { disallow: string[]; allow: string[] }, path: string): boolean {
  const match = (p: string) => {
    const re = new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    return re.test(path);
  };
  const a = rules.allow.filter(match).sort((x, y) => y.length - x.length)[0];
  const d = rules.disallow.filter(match).sort((x, y) => y.length - x.length)[0];
  if (!d) return true;
  return !!a && a.length >= d.length;
}

async function checkRobots(url: URL): Promise<boolean> {
  const key = url.origin;
  let rules = robotsCache.get(key);
  if (!rules || Date.now() - rules.fetchedAt > 6 * 3600_000) {
    try {
      const res = await fetch(`${url.origin}/robots.txt`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10_000) });
      const parsed = res.ok ? parseRobots(await res.text()) : { disallow: [], allow: [] };
      rules = { ...parsed, fetchedAt: Date.now() };
    } catch {
      rules = { disallow: [], allow: [], fetchedAt: Date.now() }; // unreachable robots.txt → treat as allowed
    }
    robotsCache.set(key, rules);
  }
  return robotsAllows(rules, url.pathname + url.search);
}

export async function politeFetch(
  rawUrl: string,
  opts: { accept?: string; respectRobots?: boolean; timeoutMs?: number } = {},
): Promise<{ status: number; text: string; url: string }> {
  const url = new URL(rawUrl);
  if (!["http:", "https:"].includes(url.protocol)) throw new FetchError("Only http(s) URLs are allowed", undefined, false);
  if (opts.respectRobots && !(await checkRobots(url))) throw new FetchError(`robots.txt disallows ${url.pathname}`, undefined, false);
  await throttle(url.host);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "user-agent": UA, accept: opts.accept ?? "*/*" },
      redirect: "follow",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
    });
  } catch (e) {
    throw new FetchError(`Network error for ${url.host}: ${(e as Error).message}`);
  }
  const text = await res.text();
  if (res.status === 429 || res.status >= 500) throw new FetchError(`HTTP ${res.status} from ${url.host}`, res.status, true);
  if (res.status >= 400) throw new FetchError(`HTTP ${res.status} from ${url.host}`, res.status, res.status === 408);
  return { status: res.status, text, url: res.url || rawUrl };
}

export async function fetchJson<T>(url: string): Promise<T> {
  const { text } = await politeFetch(url, { accept: "application/json" });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new FetchError(`Invalid JSON from ${new URL(url).host}`, undefined, false);
  }
}
