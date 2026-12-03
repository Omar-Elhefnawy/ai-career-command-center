/**
 * Modular LLM layer. Providers: Anthropic (default), any OpenAI-compatible API.
 * Everything that calls an LLM has a deterministic fallback, so the app keeps
 * working with no key configured. Keys never leave the server.
 */
import Anthropic from "@anthropic-ai/sdk";

export interface LLMMessage { role: "user" | "assistant"; content: string }
export interface LLMOptions { system?: string; maxTokens?: number; temperature?: number }
export interface WebSearchResult { text: string; citations: { url: string; title?: string }[] }

export interface LLMProvider {
  name: string;
  model: string;
  complete(messages: LLMMessage[], opts?: LLMOptions): Promise<string>;
  /** Optional: provider-side web search with citations (Anthropic web_search tool). */
  webSearch?(prompt: string, opts?: LLMOptions & { maxUses?: number; allowedDomains?: string[] }): Promise<WebSearchResult>;
}

class AnthropicProvider implements LLMProvider {
  name = "anthropic";
  private client: Anthropic;
  constructor(apiKey: string, public model: string) {
    this.client = new Anthropic({ apiKey });
  }
  async complete(messages: LLMMessage[], opts: LLMOptions = {}) {
    const res = await this.client.messages.create({
      model: this.model,
      max_tokens: opts.maxTokens ?? 2000,
      system: opts.system,
      messages,
    });
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
  }
  async webSearch(prompt: string, opts: LLMOptions & { maxUses?: number; allowedDomains?: string[] } = {}) {
    const res = await this.client.messages.create({
      model: this.model,
      max_tokens: opts.maxTokens ?? 4000,
      system: opts.system,
      messages: [{ role: "user", content: prompt }],
      tools: [{
        type: "web_search_20250305",
        name: "web_search",
        max_uses: opts.maxUses ?? 5,
        ...(opts.allowedDomains?.length ? { allowed_domains: opts.allowedDomains } : {}),
      }],
    });
    const citations: { url: string; title?: string }[] = [];
    let text = "";
    for (const block of res.content) {
      if (block.type === "text") {
        text += block.text;
        for (const c of (block as { citations?: { url?: string; title?: string }[] }).citations ?? []) {
          if (c.url) citations.push({ url: c.url, title: c.title ?? undefined });
        }
      }
      if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content as { url?: string; title?: string }[]) if (r.url) citations.push({ url: r.url, title: r.title });
      }
    }
    return { text: text.trim(), citations };
  }
}

class OpenAICompatibleProvider implements LLMProvider {
  name = "openai-compatible";
  constructor(private apiKey: string, public model: string, private baseUrl: string) {}
  async complete(messages: LLMMessage[], opts: LLMOptions = {}) {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        temperature: opts.temperature ?? 0.3,
        max_tokens: opts.maxTokens ?? 2000,
        messages: [...(opts.system ? [{ role: "system", content: opts.system }] : []), ...messages],
      }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { choices: { message: { content: string } }[] };
    return json.choices[0]?.message?.content?.trim() ?? "";
  }
}

let cached: LLMProvider | null | undefined;

/** Returns the configured provider, or null when no key is set (callers fall back to rules). */
export function getLLM(): LLMProvider | null {
  if (cached !== undefined) return cached;
  const provider = (process.env.LLM_PROVIDER ?? "anthropic").toLowerCase();
  if (provider === "none") return (cached = null);
  if (provider === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    return (cached = new AnthropicProvider(process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5"));
  }
  if (provider === "openai" && process.env.OPENAI_API_KEY) {
    return (cached = new OpenAICompatibleProvider(process.env.OPENAI_API_KEY, process.env.OPENAI_MODEL ?? "gpt-4o-mini", process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"));
  }
  return (cached = null);
}

/** Test hook */
export function __setLLM(p: LLMProvider | null) {
  cached = p;
}

/** Extract the first JSON object/array from a model reply. */
export function parseJsonReply<T>(raw: string): T {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : raw;
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error("No JSON in model reply");
  const open = body[start];
  const close = open === "{" ? "}" : "]";
  const end = body.lastIndexOf(close);
  return JSON.parse(body.slice(start, end + 1)) as T;
}

export const INTEGRITY_RULES = `Integrity rules (mandatory):
- Use ONLY facts present in the provided profile data. Never invent skills, projects, employers, awards, grades, publications, metrics, dates or responsibilities.
- Never exaggerate scope ("led" only if the record says led; numbers only if present in metrics).
- Skills marked LEARNING must be described as "currently learning"; NOT_ACQUIRED skills must never be claimed.
- Records with status PENDING or AI_SUGGESTED are NOT verified and must not be used as achievements.
- If evidence is missing, say so explicitly instead of filling the gap.`;
