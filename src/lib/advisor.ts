/**
 * AI Career Advisor. Answers from the user's actual data. With an LLM it reasons
 * over a compact evidence context; without one it uses intent-based analysis of
 * the same data. Both return evidence references and trackable task suggestions.
 */
import { getLLM, INTEGRITY_RULES, type LLMMessage } from "@/lib/llm";
import { careerSnapshot, type CareerSnapshot } from "@/lib/intel/snapshot";
import { readinessHistory } from "@/lib/intel/readiness";
import { TRACKS, type Track } from "@/lib/taxonomy";

export interface SuggestedTask { title: string; priority: "CRITICAL" | "IMPORTANT" | "OPTIONAL"; estHours?: number; details?: string }
export interface AdvisorReply { content: string; evidence: string[]; tasks: SuggestedTask[]; generator: "LLM" | "RULES"; uncertainty?: string }

function contextText(s: CareerSnapshot, history: Awaited<ReturnType<typeof readinessHistory>>) {
  const p = s.bundle.profile;
  const day = (x: Date | null) => (x ? new Date(x).toISOString().slice(0, 10) : "none");
  const trend = Object.keys(TRACKS).map((t) => {
    const pts = history.filter((h) => h.category === t);
    return pts.length >= 2 ? `${t}: ${pts[0].score}→${pts[pts.length - 1].score} since ${day(pts[0].createdAt)}` : `${t}: no history`;
  });
  return [
    `TODAY: ${new Date().toISOString().slice(0, 10)}`,
    `PROFILE: ${p?.fullName ?? "?"}; ${p?.academicYear ?? "?"} ${p?.major ?? "?"} @ ${p?.university ?? "?"}; grad ${p?.expectedGraduation ?? "?"}; GPA ${p?.gpa ?? "?"}/${p?.gpaScale ?? 4} (${p?.verification}); nationality ${p?.nationality ?? "?"}; location ${p?.location ?? "?"}`,
    `INTERESTS: ${(p?.interests ?? []).join(", ")}`,
    `VERIFIED RECORDS:\n${s.bundle.verifiedItems.map((i) => `[item:${i.id}] ${i.type} ${i.title} | skills: ${i.skills.join(", ")} | ${[i.description, ...i.bullets].filter(Boolean).join(" ").slice(0, 220)}`).join("\n") || "(none)"}`,
    `UNVERIFIED (do not treat as facts): ${s.bundle.items.filter((i) => i.status !== "VERIFIED").map((i) => i.title).join("; ") || "none"}`,
    `SKILLS: ${s.bundle.skills.filter((x) => x.status === "VERIFIED").map((x) => `${x.name}=${x.level}`).join(", ") || "none verified"}`,
    `READINESS (evidence coverage, not probability):\n${s.readiness.map((r) => `${r.track} ${r.score}/100 — ${r.subs.map((x) => `${x.label} ${x.value}`).join("; ")}`).join("\n")}`,
    `READINESS TREND: ${trend.join(" | ")}`,
    `TOP GAPS:\n${s.gaps.slice(0, 6).map((g) => `${g.entry.title} (priority ${g.priority}): ${g.reason}`).join("\n")}`,
    `WEAKNESSES:\n${s.weaknesses.slice(0, 8).map((w) => `${w.area} [${w.kind}/${w.severity}]: ${w.evidence}`).join("\n")}`,
    `STRENGTHS:\n${s.strengths.map((x) => `${x.area} [${x.level}]: ${x.evidence.map((e) => e.text).join("; ")}`).join("\n") || "(none verified)"}`,
    `TRACKED OPPORTUNITIES:\n${s.topOpps.map((o) => `[opp:${o.id}] ${o.title} — ${o.organization} | ${o.status} | deadline ${day(o.deadline)} | score ${o.score} | eligibility ${o.eligibilityVerdict} | verification ${o.verification}${o.isSample ? " | SAMPLE (fictional)" : ""}`).join("\n") || "(none)"}`,
    `APPLICATIONS: ${s.appCounts.map((a) => `${a.status}=${a.n}`).join(", ") || "none"}`,
    `ACADEMIC LOAD: ${s.load.advice}${s.load.upcoming.length ? ` Upcoming: ${s.load.upcoming.map((e) => `${e.title} ${day(e.dueAt)}`).join("; ")}` : ""}`,
    `CAREER HOURS/WEEK: ${s.bundle.settings?.weeklyCareerHours ?? 8} (available this week ≈ ${s.load.availableCareerHours})`,
    `ACTION CENTER: ${s.actions.slice(0, 6).map((a) => `[${a.priority}] ${a.title}`).join("; ")}`,
  ].join("\n\n");
}

const SYSTEM = `You are a candid career advisor for an undergraduate engineering student targeting semiconductor/IC design, embedded systems, research internships and funded master's programs.
Rules:
- Base every claim on the CONTEXT. Cite evidence inline as [item:ID] or [opp:ID] where relevant.
- Explain reasoning briefly; state uncertainty explicitly (e.g., unverified eligibility, missing data).
- Respect academic load: never recommend more weekly hours than available; GPA protection matters.
- No generic motivation. Be specific and prioritized. Challenge poor decisions directly and say why.
- Readiness scores are evidence coverage, not hiring/admission probability — never present them as odds.
- Opportunities marked SAMPLE are fictional; never recommend applying to them.
${INTEGRITY_RULES}
End your reply with a block:
<tasks>[{"title": "...", "priority": "CRITICAL|IMPORTANT|OPTIONAL", "estHours": number, "details": "..."}]</tasks>
(0-4 concrete tasks; empty array if none.)`;

export async function advise(userId: string, question: string, history: LLMMessage[] = []): Promise<AdvisorReply> {
  const s = await careerSnapshot(userId);
  const hist = await readinessHistory(userId);
  const llm = getLLM();
  if (llm && s.bundle.settings?.llmEnabled !== false) {
    const raw = await llm.complete([...history.slice(-8), { role: "user", content: `CONTEXT:\n${contextText(s, hist)}\n\nQUESTION: ${question}` }], { system: SYSTEM, maxTokens: 1800, temperature: 0.3 });
    const m = raw.match(/<tasks>([\s\S]*?)<\/tasks>/);
    let tasks: SuggestedTask[] = [];
    try { tasks = m ? JSON.parse(m[1]) : []; } catch { tasks = []; }
    const content = raw.replace(/<tasks>[\s\S]*?<\/tasks>/, "").trim();
    const evidence = [...new Set(content.match(/\[(item|opp):[\w-]+\]/g) ?? [])];
    return { content, evidence, tasks: tasks.slice(0, 4), generator: "LLM" };
  }
  return rulesAdvice(question, s, hist);
}

function trackFromText(q: string): Track | null {
  if (/digital ic|rtl|asic|verilog|ic design|nvidia|amd|apple|qualcomm/i.test(q)) return "DIGITAL_IC";
  if (/semiconductor|intel|infineon|st(micro)?|texas instruments|\bti\b/i.test(q)) return "SEMICONDUCTOR";
  if (/embedded|firmware|stm32|bosch/i.test(q)) return "EMBEDDED";
  if (/master|epfl|eth|tum|msc|graduate/i.test(q)) return "MASTERS";
  if (/research/i.test(q)) return "RESEARCH";
  if (/hardware/i.test(q)) return "HARDWARE";
  return null;
}

export function rulesAdvice(q: string, s: CareerSnapshot, hist: Awaited<ReturnType<typeof readinessHistory>>): AdvisorReply {
  const L: string[] = [];
  const tasks: SuggestedTask[] = [];
  const evidence: string[] = [];
  const crunchNote = s.load.crunch ? `\n\n⚠️ ${s.load.advice}` : "";
  const gapTask = (n: number) => s.gaps.filter((g) => g.limitation > 0).slice(0, n).forEach((g) => tasks.push({ title: `${g.entry.title}: ${g.entry.projects[0]?.title ?? g.entry.criteria[0]}`, priority: s.load.crunch ? "OPTIONAL" : "IMPORTANT", estHours: Math.min(g.entry.effortHours, s.load.availableCareerHours || 4), details: g.reason }));

  if (/weak|missing|gap/i.test(q) && !/skill.*priorit/i.test(q)) {
    L.push("**Your most important weaknesses right now** (each tied to evidence):");
    s.weaknesses.slice(0, 5).forEach((w, i) => L.push(`${i + 1}. **${w.area}** — ${w.kind === "NO_EVIDENCE" ? "no evidence recorded" : "confirmed"} (${w.severity.toLowerCase()}). ${w.evidence} → ${w.action}`));
    L.push("\n_'No evidence recorded' can mean you haven't entered it yet — add it in Projects & Activities if it exists._");
    gapTask(2);
  } else if (/priorit|focus|this month|which skills/i.test(q)) {
    const top = s.gaps.filter((g) => g.limitation > 0).slice(0, 3);
    L.push(`**Top ${top.length} skills to prioritize** (ranked by posting frequency, target importance, current limitation, effort):`);
    top.forEach((g, i) => L.push(`${i + 1}. **${g.entry.title}** (priority ${g.priority}) — ${g.reason}. First deliverable: ${g.entry.projects[0]?.title ?? g.entry.criteria[0]}.`));
    L.push(`\nAt ${s.bundle.settings?.weeklyCareerHours ?? 8}h/week, do these **sequentially**, not in parallel.`);
    gapTask(3);
  } else if (/ready|chance|competitive for/i.test(q) && trackFromText(q)) {
    const t = trackFromText(q)!;
    const r = s.readiness.find((x) => x.track === t)!;
    L.push(`**${r.label} readiness: ${r.score}/100** (evidence coverage — not a hiring probability).`);
    r.subs.forEach((x) => L.push(`- ${x.label}: ${x.value}/100 (weight ${x.weight}) — ${x.reason}${x.missing.length ? `. Missing: ${x.missing.slice(0, 3).join("; ")}` : ""}`));
    L.push(r.score >= 65 ? "\n**Verdict:** apply — your evidence covers most of the rubric." : r.score >= 40 ? "\n**Verdict:** apply selectively to roles matching your strongest evidence, while closing the top gap." : "\n**Verdict:** not yet competitive on evidence. Applying costs little, but expect low response — prioritize building one strong project first.");
    gapTask(2);
  } else if (/apply|this week|opportunit|deadline/i.test(q)) {
    const soon = s.topOpps.filter((o) => !o.isSample && o.status === "OPEN").slice(0, 5);
    L.push(soon.length ? "**Opportunities to act on**, ranked by score (eligibility, relevance, funding, timing, readiness):" : "No open, eligible tracked opportunities right now. Add sources in Settings or run a scan.");
    soon.forEach((o) => { evidence.push(`[opp:${o.id}]`); L.push(`- **${o.title}** — ${o.organization} · score ${o.score} · ${o.eligibilityVerdict.replace("_", " ").toLowerCase()}${o.deadline ? ` · due ${new Date(o.deadline).toISOString().slice(0, 10)}` : ""} [opp:${o.id}]`); });
    soon.filter((o) => o.deadline && new Date(o.deadline).getTime() - Date.now() < 21 * 86_400_000).slice(0, 2).forEach((o) => tasks.push({ title: `Prepare application: ${o.title} — ${o.organization}`, priority: "CRITICAL", estHours: 6, details: "Tailored CV + motivation letter + documents checklist" }));
  } else if (/project|stronger|portfolio|nvidia|apple|amd|intel|qualcomm/i.test(q)) {
    const t = trackFromText(q) ?? "DIGITAL_IC";
    const g = s.gaps.filter((x) => x.entry.tracks.includes(t)).slice(0, 3);
    L.push(`**Projects that would most strengthen your profile for ${TRACKS[t].label} roles** (in order):`);
    g.forEach((x) => x.entry.projects.forEach((p) => L.push(`- **${p.title}** (level ${p.level}) → deliverable: ${p.deliverable}`)));
    L.push("\nRecruiters look for: synthesizable RTL, self-checking testbenches, documented design decisions and public code. One deep project beats five shallow ones.");
    gapTask(1);
  } else if (/changed|progress|trend|last (three|3) months/i.test(q)) {
    L.push("**Readiness trend** (from stored snapshots):");
    for (const t of Object.keys(TRACKS) as Track[]) {
      const pts = hist.filter((h) => h.category === t);
      L.push(pts.length >= 2 ? `- ${TRACKS[t].label}: ${pts[0].score} → ${pts[pts.length - 1].score} (since ${pts[0].createdAt.toISOString().slice(0, 10)})` : `- ${TRACKS[t].label}: not enough history yet (snapshots are taken daily by the worker).`);
    }
  } else if (/course|worth/i.test(q)) {
    L.push("To judge a course, I compare it to your ranked gaps. Tell me the course name and syllabus topics. Current top gaps:");
    s.gaps.slice(0, 4).forEach((g) => L.push(`- ${g.entry.title} (priority ${g.priority})`));
    L.push("\nA course is worth it if it (1) closes one of these, (2) ends in a project you can publish, and (3) fits your available hours without hurting coursework. Certificates alone carry little weight with semiconductor recruiters.");
  } else if (/research|internship|focus on/i.test(q) && /or|vs|versus/i.test(q)) {
    const res = s.readiness.find((r) => r.track === "RESEARCH")!;
    const ic = s.readiness.find((r) => r.track === "DIGITAL_IC")!;
    L.push(`Research readiness ${res.score}, Digital IC readiness ${ic.score}.`);
    L.push("Given your goals (funded master's + semiconductor industry), the highest-leverage order is usually: **(1) one strong RTL/hardware project now** (it feeds every application), **(2) a research relationship with a professor** (letters + research evidence for master's), **(3) internships** as the projects make you competitive. Don't run all three at once during the semester.");
    gapTask(1);
  } else {
    L.push(`**Where you are:** ${s.readiness.map((r) => `${r.label} ${r.score}`).join(" · ")} (evidence coverage).`);
    L.push(`**What's missing:** ${s.weaknesses.slice(0, 3).map((w) => w.area).join("; ")}.`);
    L.push(`**What to do next:** ${s.actions.slice(0, 3).map((a) => a.title).join("; ")}.`);
    L.push("\nAsk me about weaknesses, priorities, readiness for a role, opportunities to apply to, or projects for a company.");
  }
  return { content: L.join("\n") + crunchNote, evidence, tasks: tasks.slice(0, 4), generator: "RULES", uncertainty: "Rule-based mode (no LLM key configured): answers are computed from your data with fixed logic." };
}
