/**
 * Integration tests against a real PostgreSQL and a local mock HTTP server that
 * imitates the Greenhouse Job Board API, an official program page and robots.txt.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { and, eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, pool } from "@/db";
import { jobRuns, notifications, opportunities, opportunitySnapshots, sources, users } from "@/db/schema";
import { seedForUser } from "@/lib/seed-data";
import { claimNext, enqueue, runJob, drain, NonRetryableError } from "@/lib/jobs/queue";
import { handlers, scheduleDueJobs } from "@/lib/jobs/handlers";
import { signSession, verifySession } from "@/lib/session";
import { rulesAdvice } from "@/lib/advisor";
import { careerSnapshot } from "@/lib/intel/snapshot";
import { decideChange } from "@/lib/activity";
import { activities, proposedChanges, profileItems } from "@/db/schema";
import { analyzeActivity } from "@/lib/activity";

let server: http.Server;
let base = "";
let uid = "";
const state = { jobs: [] as object[], page: "<html><body><h1>Program</h1><p>The application portal is closed.</p></body></html>", robots: "User-agent: *\nDisallow: /secret\n" };

const posting = (id: number, title: string, extra = "", body?: string) => ({
  id, title, absolute_url: `https://example.test/jobs/${id}`, location: { name: "Munich, Germany" }, updated_at: "2026-11-30T00:00:00Z",
  content: `&lt;p&gt;${body ?? "Required qualifications: Verilog, digital logic design, Python. Currently enrolled in a bachelor's or master's program. International students are welcome; visa support available."} ${extra}&lt;/p&gt;`,
});

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url?.startsWith("/v1/boards/acme/jobs")) { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ jobs: state.jobs })); return; }
    if (req.url === "/robots.txt") { res.end(state.robots); return; }
    if (req.url === "/program") { res.setHeader("content-type", "text/html"); res.end(state.page); return; }
    if (req.url === "/secret") { res.end("nope"); return; }
    if (req.url?.startsWith("/users/octo/repos")) { res.setHeader("content-type", "application/json"); res.end(JSON.stringify([
      { name: "riscv-core", full_name: "octo/riscv-core", html_url: "https://github.com/octo/riscv-core", description: "5-stage RV32I pipeline in Verilog", language: "Verilog", fork: false, pushed_at: new Date().toISOString(), stargazers_count: 1 },
      { name: "old-fork", full_name: "octo/old-fork", html_url: "x", description: null, language: "C", fork: true, pushed_at: new Date().toISOString(), stargazers_count: 0 },
    ])); return; }
    if (req.url?.startsWith("/repos/octo/riscv-core/commits")) { res.setHeader("content-type", "application/json"); res.end(JSON.stringify([{}, {}, {}])); return; }
    if (req.url?.startsWith("/v0/postings/leverco")) { res.setHeader("content-type", "application/json"); res.end(JSON.stringify([
      { id: "lv1", text: "Embedded Firmware Intern", hostedUrl: "https://jobs.lever.co/leverco/lv1", categories: { location: "Eindhoven, Netherlands", commitment: "Internship" }, descriptionPlain: "Join our firmware team.", lists: [{ text: "Requirements", content: "<li>Embedded C and STM32</li><li>UART, SPI, I2C</li>" }], additionalPlain: "Students in electrical engineering.", createdAt: Date.now() },
      { id: "lv2", text: "Senior Sales Manager", hostedUrl: "x", categories: {}, descriptionPlain: "Sales.", lists: [] },
    ])); return; }
    if (req.url?.startsWith("/v1/companies/srco/postings?")) { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ totalFound: 2, content: [
      { id: "sr1", name: "Internship ASIC Verification", location: { city: "Reutlingen", country: "de" }, releasedDate: "2026-11-20T00:00:00Z", company: { name: "SRCo" } },
      { id: "sr2", name: "Internship Accounting", location: { city: "Stuttgart", country: "de" } },
    ] })); return; }
    if (req.url === "/v1/companies/srco/postings/sr1") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ postingUrl: "https://jobs.smartrecruiters.com/srco/sr1", jobAd: { sections: { jobDescription: { text: "<p>Verify ASIC blocks using SystemVerilog and UVM.</p>" }, qualifications: { text: "<p>Studies in electrical engineering; Python scripting.</p>" } } } })); return; }
    if (req.url === "/v1/companies/srco/postings/sr2") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ jobAd: { sections: { jobDescription: { text: "<p>Bookkeeping and invoices.</p>" } } } })); return; }
    if (req.url === "/feed.xml") { res.setHeader("content-type", "application/rss+xml"); res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Opps</title>
      <item><title>Fully Funded Master's Scholarship in Nanoelectronics at Example University 2027</title><link>https://example.test/sch</link><description>Fully funded scholarship covering tuition and a monthly stipend for international students in electrical engineering and VLSI. Deadline: February 1, 2099.</description><pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate></item>
      <item><title>Photography contest</title><link>https://example.test/photo</link><description>Win a camera.</description></item>
    </channel></rss>`); return; }
    if (req.url === "/fail") { res.statusCode = 503; res.end("down"); return; }
    res.statusCode = 404; res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const [u] = await db.insert(users).values({ email: "it@test.local", passwordHash: await bcrypt.hash("pw-123456789", 4), name: "IT" }).returning();
  uid = u.id;
  await seedForUser(uid, { includeChatHistory: true, includeSamples: false, fullName: "IT User" });
});

afterAll(async () => {
  server.close();
  await pool.end();
});

describe("auth session", () => {
  it("signs and verifies; rejects tampering", async () => {
    const t = await signSession("abc");
    expect((await verifySession(t))?.sub).toBe("abc");
    expect(await verifySession(t.slice(0, -2) + "xx")).toBeNull();
  });
});

describe("job queue", () => {
  it("retries with backoff, then marks DEAD; non-retryable fails immediately", async () => {
    let calls = 0;
    const hs = { RESCORE: async () => { calls++; throw new Error("boom"); }, EXPIRE_OPPORTUNITIES: async () => { throw new NonRetryableError("bad input"); } } as never;
    const id = await enqueue("RESCORE", { maxAttempts: 2 });
    const j1 = await claimNext("w1");
    expect(j1?.id).toBe(id);
    expect(await claimNext("w2")).toBeNull(); // locked / not due for anyone else
    await runJob(j1!, hs);
    let row = await db.query.jobRuns.findFirst({ where: eq(jobRuns.id, id) });
    expect(row?.status).toBe("FAILED");
    expect(row!.runAfter.getTime()).toBeGreaterThan(Date.now()); // backoff
    await db.update(jobRuns).set({ runAfter: new Date(Date.now() - 1000) }).where(eq(jobRuns.id, id));
    await runJob((await claimNext("w1"))!, hs);
    row = await db.query.jobRuns.findFirst({ where: eq(jobRuns.id, id) });
    expect(row?.status).toBe("DEAD");
    expect(calls).toBe(2);
    const id2 = await enqueue("EXPIRE_OPPORTUNITIES");
    await runJob((await claimNext("w1"))!, hs);
    expect((await db.query.jobRuns.findFirst({ where: eq(jobRuns.id, id2) }))?.status).toBe("DEAD");
  });
});

describe("opportunity pipeline (Greenhouse mock)", () => {
  let srcId = "";
  it("discovers, dedupes, scores and notifies", async () => {
    state.jobs = [posting(1, "Digital Design Intern"), posting(1, "Digital Design Intern"), posting(2, "Marketing Intern", "", "Support social media campaigns and brand events. Excellent communication skills.")];
    const [s] = await db.insert(sources).values({ name: "Acme", type: "GREENHOUSE", organization: "Acme Silicon", url: base, config: { slug: "acme", baseUrl: base } }).returning();
    srcId = s.id;
    await enqueue("SCAN_SOURCE", { sourceId: s.id });
    await drain("t", handlers, 20_000);
    const rows = await db.select().from(opportunities).where(eq(opportunities.sourceId, s.id));
    expect(rows).toHaveLength(1); // duplicate collapsed, irrelevant marketing role filtered
    expect(rows[0].verification).toBe("OFFICIAL");
    expect(rows[0].requiredSkills).toContain("Verilog");
    expect(rows[0].score).toBeGreaterThan(0);
    expect(rows[0].lastVerifiedAt).not.toBeNull();
    const snaps = await db.select().from(opportunitySnapshots).where(eq(opportunitySnapshots.opportunityId, rows[0].id));
    expect(snaps.map((x) => x.changeType)).toContain("DISCOVERED");
  });

  it("detects changes (deadline) and keeps history", async () => {
    state.jobs = [posting(1, "Digital Design Intern", "Applications close March 1, 2099.")];
    await enqueue("SCAN_SOURCE", { sourceId: srcId });
    await drain("t", handlers, 20_000);
    const [o] = await db.select().from(opportunities).where(eq(opportunities.sourceId, srcId));
    expect(o.deadline?.toISOString().slice(0, 10)).toBe("2099-03-01");
    const snaps = await db.select().from(opportunitySnapshots).where(eq(opportunitySnapshots.opportunityId, o.id));
    expect(snaps.map((x) => x.changeType)).toContain("DEADLINE_CHANGED");
  });

  it("closes postings removed from the board (history preserved) and reopens them", async () => {
    state.jobs = [];
    await enqueue("SCAN_SOURCE", { sourceId: srcId });
    await drain("t", handlers, 20_000);
    let [o] = await db.select().from(opportunities).where(eq(opportunities.sourceId, srcId));
    expect(o.status).toBe("CLOSED");
    state.jobs = [posting(1, "Digital Design Intern", "Applications close March 1, 2099.")];
    await enqueue("SCAN_SOURCE", { sourceId: srcId });
    await drain("t", handlers, 20_000);
    [o] = await db.select().from(opportunities).where(eq(opportunities.sourceId, srcId));
    expect(o.status).toBe("OPEN");
    const types = (await db.select().from(opportunitySnapshots).where(eq(opportunitySnapshots.opportunityId, o.id))).map((x) => x.changeType);
    expect(types).toContain("REOPENED");
  });

  it("Lever, SmartRecruiters and RSS adapters parse documented API shapes and filter irrelevant roles", async () => {
    const [lv] = await db.insert(sources).values({ name: "LeverCo", type: "LEVER", organization: "LeverCo", url: base, config: { slug: "leverco", baseUrl: base } }).returning();
    const [sr] = await db.insert(sources).values({ name: "SRCo", type: "SMARTRECRUITERS", organization: "SRCo", url: base, config: { slug: "srco", baseUrl: base, query: "intern" } }).returning();
    const [rss] = await db.insert(sources).values({ name: "Scholarship feed", type: "RSS", url: `${base}/feed.xml`, official: false, config: { requireRelevance: true } }).returning();
    for (const s of [lv, sr, rss]) await enqueue("SCAN_SOURCE", { sourceId: s.id });
    await drain("t", handlers, 30_000);
    const lvRows = await db.select().from(opportunities).where(eq(opportunities.sourceId, lv.id));
    expect(lvRows.map((r) => r.title)).toEqual(["Embedded Firmware Intern"]);
    expect(lvRows[0].requiredSkills).toEqual(expect.arrayContaining(["STM32", "Communication Protocols"]));
    const srRows = await db.select().from(opportunities).where(eq(opportunities.sourceId, sr.id));
    expect(srRows.map((r) => r.title)).toEqual(["Internship ASIC Verification"]);
    expect(srRows[0].country).toBe("Germany");
    const rssRows = await db.select().from(opportunities).where(eq(opportunities.sourceId, rss.id));
    expect(rssRows).toHaveLength(1);
    expect(rssRows[0].verification).toBe("SOURCE_LISTED"); // aggregator, not official
    expect(rssRows[0].category).toBe("MASTERS_SCHOLARSHIP");
    expect(rssRows[0].funding).toBe("FULLY_FUNDED");
    expect(rssRows[0].deadline?.toISOString().slice(0, 10)).toBe("2099-02-01");
  });

  it("records source failures and retries", async () => {
    const [bad] = await db.insert(sources).values({ name: "Down", type: "RSS", url: `${base}/fail`, official: false }).returning();
    await enqueue("SCAN_SOURCE", { sourceId: bad.id });
    await drain("t", handlers, 20_000);
    const s = await db.query.sources.findFirst({ where: eq(sources.id, bad.id) });
    expect(s?.lastStatus).toBe("ERROR");
    expect(s?.failureCount).toBe(1);
    const job = await db.query.jobRuns.findFirst({ where: and(eq(jobRuns.sourceId, bad.id)) });
    expect(job?.status).toBe("FAILED"); // will retry
  });

  it("page watch: respects robots.txt and detects page changes", async () => {
    const [blocked] = await db.insert(sources).values({ name: "Secret", type: "PAGE_WATCH", url: `${base}/secret` }).returning();
    await enqueue("SCAN_SOURCE", { sourceId: blocked.id });
    await drain("t", handlers, 20_000);
    expect((await db.query.jobRuns.findFirst({ where: eq(jobRuns.sourceId, blocked.id) }))?.status).toBe("DEAD"); // robots disallow is not retried

    const [pw] = await db.insert(sources).values({ name: "Program page", type: "PAGE_WATCH", url: `${base}/program` }).returning();
    await enqueue("SCAN_SOURCE", { sourceId: pw.id });
    await drain("t", handlers, 20_000);
    state.page = "<html><body><h1>Program</h1><p>Applications are now open until 1 Feb 2099.</p></body></html>";
    await db.update(sources).set({ lastRunAt: null }).where(eq(sources.id, pw.id));
    await enqueue("SCAN_SOURCE", { sourceId: pw.id });
    await drain("t", handlers, 20_000);
    const n = await db.select().from(notifications).where(eq(notifications.userId, uid));
    expect(n.some((x) => x.title.includes("Official page changed: Program page"))).toBe(true);
  });

  it("scheduler enqueues due sources and daily jobs once", async () => {
    await db.update(sources).set({ enabled: false });
    await db.update(sources).set({ enabled: true, lastRunAt: null }).where(eq(sources.id, srcId));
    const first = await scheduleDueJobs();
    expect(first.some((x) => x.startsWith("SCAN_SOURCE:Acme"))).toBe(true);
    expect(first).toContain("DEADLINE_REMINDERS");
    await drain("t", handlers, 30_000);
    const second = await scheduleDueJobs();
    expect(second).not.toContain("DEADLINE_REMINDERS");
    expect(second.some((x) => x.startsWith("SCAN_SOURCE:Acme"))).toBe(false);
  });
});

describe("github integration (mocked REST API)", () => {
  it("turns recent non-fork repos into suggestions that need confirmation (never auto-verified)", async () => {
    process.env.GITHUB_API_URL = base;
    const { profiles } = await import("@/db/schema");
    await db.update(profiles).set({ githubUsername: "octo" }).where(eq(profiles.userId, uid));
    const { syncGithub } = await import("@/lib/github");
    const r = await syncGithub(uid);
    expect(r).toMatchObject({ repos: 2, proposed: 1 });
    const ch = await db.select().from(proposedChanges).where(and(eq(proposedChanges.userId, uid), eq(proposedChanges.origin, "GITHUB")));
    expect(ch).toHaveLength(1);
    expect(ch[0].status).toBe("PENDING");
    expect((ch[0].payload as { skills: string[] }).skills).toContain("Verilog");
    expect(ch[0].rationale).toMatch(/3 commit/);
    expect((await syncGithub(uid)) as object).toMatchObject({ proposed: 0 }); // idempotent
  });
});

describe("email notifications", () => {
  it("emails when enabled (SMTP JSON transport in tests) and dedupes", async () => {
    const { settings } = await import("@/db/schema");
    const { notify } = await import("@/lib/notify");
    await db.update(settings).set({ emailNotifications: true, notificationEmail: "me@test.local" }).where(eq(settings.userId, uid));
    expect(await notify({ userId: uid, type: "SYSTEM", title: "Hello", dedupeKey: "email-test" })).toBe(true);
    expect(await notify({ userId: uid, type: "SYSTEM", title: "Hello", dedupeKey: "email-test" })).toBe(false);
    const n = await db.query.notifications.findFirst({ where: eq(notifications.dedupeKey, "email-test") });
    expect(n?.emailedAt).not.toBeNull();
  });
});

describe("profile updates & advisor", () => {
  it("activity → analysis → approval creates a verified record", async () => {
    const [a] = await db.insert(activities).values({ userId: uid, kind: "PROJECT", title: "FIFO in Verilog", details: "Designed a synchronous FIFO in Verilog with a self-checking testbench in Icarus." }).returning();
    const an = await analyzeActivity(a.id);
    expect(an.skills).toContain("Verilog");
    const ch = await db.select().from(proposedChanges).where(and(eq(proposedChanges.activityId, a.id), eq(proposedChanges.target, "PROFILE_ITEM")));
    await decideChange(uid, ch[0].id, true);
    const it = await db.query.profileItems.findFirst({ where: and(eq(profileItems.userId, uid), eq(profileItems.title, "FIFO in Verilog")) });
    expect(it?.status).toBe("VERIFIED");
  });

  it("rule-based advisor answers from data and proposes tasks", async () => {
    const s = await careerSnapshot(uid);
    const r = rulesAdvice("Which three skills should I prioritize this month?", s, []);
    expect(r.content).toMatch(/skills to prioritize/);
    expect(r.tasks.length).toBeGreaterThan(0);
    const w = rulesAdvice("What are my biggest weaknesses right now?", s, []);
    expect(w.content).toMatch(/weaknesses/i);
  });
});
