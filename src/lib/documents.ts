/**
 * Application documents (cover/motivation letters, personal statements,
 * question drafts, interview prep, lab outreach emails). LLM drafts are bound
 * by the integrity rules; without an LLM, a structured template is produced
 * from verified facts with explicit [TO WRITE] placeholders — never filler claims.
 */
import type { Opportunity } from "@/db/schema";
import { getLLM, INTEGRITY_RULES } from "@/lib/llm";
import { verifiedSkillLevels, type ProfileBundle } from "@/lib/profile";
import { extractSkills } from "@/lib/taxonomy";

export type DocKind = "COVER_LETTER" | "MOTIVATION_LETTER" | "PERSONAL_STATEMENT" | "QUESTION_ANSWER" | "INTERVIEW_PREP" | "OUTREACH_EMAIL";
export const DOC_LABEL: Record<DocKind, string> = { COVER_LETTER: "Cover letter", MOTIVATION_LETTER: "Motivation letter", PERSONAL_STATEMENT: "Personal statement", QUESTION_ANSWER: "Application question draft", INTERVIEW_PREP: "Interview preparation", OUTREACH_EMAIL: "Lab outreach email" };

function relevantItems(b: ProfileBundle, o: Opportunity | null) {
  const req = o ? (o.requiredSkills.length ? o.requiredSkills : extractSkills(`${o.title} ${o.description ?? ""}`)) : [];
  return [...b.verifiedItems]
    .filter((i) => i.type !== "EDUCATION")
    .map((i) => ({ i, s: i.skills.filter((x) => req.includes(x)).length * 3 + (["RESEARCH", "INTERNSHIP", "PROJECT"].includes(i.type) ? 1 : 0) }))
    .sort((a, c) => c.s - a.s)
    .slice(0, 5)
    .map((x) => x.i);
}

export function profileFacts(b: ProfileBundle) {
  const p = b.profile;
  const levels = verifiedSkillLevels(b);
  return {
    name: p?.fullName ?? "[Your name]",
    education: `${p?.academicYear ?? "[year]"} ${p?.major ?? "[major]"} student at ${p?.university ?? "[university]"}${p?.expectedGraduation ? `, expected graduation ${p.expectedGraduation}` : ""}`,
    gpa: p?.verification === "VERIFIED" && p.gpa != null ? `${p.gpa}/${p.gpaScale}` : null,
    interests: p?.interests ?? [],
    demonstrated: [...levels].filter(([, l]) => l === "DEMONSTRATED").map(([s]) => s),
    learning: [...levels].filter(([, l]) => l === "LEARNING").map(([s]) => s),
  };
}

function itemsBlock(items: ReturnType<typeof relevantItems>) {
  return items.map((i) => `- [${i.id}] ${i.type}: ${i.title}${i.organization ? ` (${i.organization})` : ""} — ${[i.description, ...i.bullets, ...i.metrics].filter(Boolean).join(" ")} | skills: ${i.skills.join(", ")}`).join("\n");
}

export async function generateDocument(kind: DocKind, b: ProfileBundle, o: Opportunity | null, extra: { question?: string; labName?: string; professor?: string } = {}) {
  const f = profileFacts(b);
  const items = relevantItems(b, o);
  const target = o ? `${o.title} at ${o.organization}${o.country ? ` (${o.country})` : ""}` : "[target opportunity]";
  const llm = getLLM();
  if (llm) {
    const brief: Record<DocKind, string> = {
      COVER_LETTER: "A one-page cover letter (≤ 350 words).",
      MOTIVATION_LETTER: "A motivation letter (≤ 1 page, ~450 words) explaining research interest, fit and goals.",
      PERSONAL_STATEMENT: "A personal statement for a master's application (~700 words): motivation, preparation, research interests, goals.",
      QUESTION_ANSWER: `An answer (≤ 250 words) to the application question: "${extra.question ?? ""}"`,
      INTERVIEW_PREP: "Interview preparation: 8 likely technical questions (with what a strong answer covers) + 5 behavioral questions, each mapped to a specific record id the candidate should use as their example, + 3 questions to ask the interviewer. Mark topics where the candidate has no evidence as 'gap — prepare honestly'.",
      OUTREACH_EMAIL: `A short, specific cold email (≤ 180 words) to ${extra.professor ?? "[Professor]"} (${extra.labName ?? "[lab]"}) asking about an undergraduate research/internship position.`,
    };
    const content = await llm.complete([{ role: "user", content: `Write: ${brief[kind]}\nTarget: ${target}\nTarget description: ${(o?.description ?? "").slice(0, 3000)}\n\nCandidate facts (verified):\nName: ${f.name}\nEducation: ${f.education}\nGPA: ${f.gpa ?? "(not verified — do not mention)"}\nInterests: ${f.interests.join(", ")}\nDemonstrated skills: ${f.demonstrated.join(", ") || "none"}\nCurrently learning: ${f.learning.join(", ") || "none"}\nRelevant verified records:\n${itemsBlock(items) || "(none)"}\n\nWhere a specific detail is needed but not in the facts (e.g., why this lab), write [TO WRITE: …] instead of inventing it. Plain text, no markdown headers except for interview prep.` }], { system: `You draft application documents for an engineering student.\n${INTEGRITY_RULES}`, maxTokens: 2200, temperature: 0.4 });
    return { content, sourceItemIds: items.map((i) => i.id), generator: "LLM" as const };
  }
  return { content: templateDoc(kind, f, items, target, o, extra), sourceItemIds: items.map((i) => i.id), generator: "TEMPLATE" as const };
}

function templateDoc(kind: DocKind, f: ReturnType<typeof profileFacts>, items: ReturnType<typeof relevantItems>, target: string, o: Opportunity | null, extra: { question?: string; labName?: string; professor?: string }) {
  const ev = items.slice(0, 3).map((i) => `• ${i.title}${i.organization ? ` (${i.organization})` : ""}: ${i.bullets[0] ?? i.description ?? "[TO WRITE: what you did and what you learned]"}`).join("\n");
  const skills = f.demonstrated.slice(0, 6).join(", ");
  switch (kind) {
    case "COVER_LETTER":
    case "MOTIVATION_LETTER":
      return `Dear Hiring Committee,\n\nI am ${f.education}, applying for ${target}. [TO WRITE: one sentence on why this specific organization/team — reference something concrete from their work.]\n\nRelevant experience:\n${ev || "[TO WRITE: your most relevant verified project]"}\n\n${skills ? `Through this work I have applied ${skills}.` : ""}${f.learning.length ? ` I am currently learning ${f.learning.slice(0, 3).join(", ")}.` : ""}\n\n[TO WRITE: how this opportunity connects to your goal of ${f.interests[0] ?? "your target field"} and what you hope to contribute.]\n\nThank you for your consideration.\n\nSincerely,\n${f.name}`;
    case "PERSONAL_STATEMENT":
      return `[Opening — TO WRITE: the moment/problem that drew you to ${f.interests[0] ?? "your field"}.]\n\nPreparation\nI am ${f.education}${f.gpa ? ` (GPA ${f.gpa})` : ""}. Key experiences:\n${ev || "[TO WRITE]"}\n\nResearch interests\n[TO WRITE: 2–3 specific topics, and faculty/labs at the program that work on them.]\n\nGoals\n[TO WRITE: short- and long-term goals; why this program is the right next step.]`;
    case "QUESTION_ANSWER":
      return `Question: ${extra.question ?? "[paste question]"}\n\nDraft structure (fill with your own words):\n1. Direct answer in one sentence. [TO WRITE]\n2. Evidence — pick one:\n${ev || "   [no verified records yet]"}\n3. What it shows about you + link to ${target}. [TO WRITE]`;
    case "INTERVIEW_PREP": {
      const req = o?.requiredSkills ?? [];
      const bank: Record<string, string[]> = {
        "Verilog": ["Blocking vs non-blocking assignments — when and why?", "How would you design a parameterized FIFO? How do you detect full/empty?"],
        "Digital Logic Design": ["Explain setup and hold time; what happens on a violation?", "Design an FSM that detects the sequence 1011."],
        "SystemVerilog": ["Difference between logic and wire/reg?", "What is constrained-random verification and functional coverage?"],
        "Design Verification": ["How do you know you've verified a design enough?", "What would you put in a scoreboard?"],
        "Computer Architecture": ["Explain pipeline hazards and how forwarding works.", "How does a set-associative cache work?"],
        "C": ["What does volatile mean and when is it needed?", "Explain pointers to functions and a use case."],
        "Embedded C": ["How do you write an interrupt service routine safely?", "Polling vs interrupts vs DMA?"],
        "Microcontrollers": ["Walk me through configuring a timer to generate PWM.", "How does UART framing work?"],
        "Python": ["How would you automate running 100 simulations and collecting results?"],
      };
      const tech = (req.length ? req : f.demonstrated).flatMap((s) => (bank[s] ?? []).map((q) => `• [${s}] ${q}${f.demonstrated.includes(s) ? "" : "  ← gap — prepare honestly"}`));
      return `INTERVIEW PREP — ${target}\n\nTechnical (from the role's requirements):\n${tech.join("\n") || "• Review the posting's core topics."}\n\nBehavioral — use these records as STAR examples:\n${items.slice(0, 4).map((i) => `• "Tell me about a technical challenge" → ${i.title}`).join("\n") || "• Add verified projects first."}\n• "A time you led a team" → ${items.find((i) => /lead/i.test(`${i.title} ${i.role ?? ""}`))?.title ?? "[pick a leadership record]"}\n• "Why ${o?.organization ?? "this company"}?" → [TO WRITE]\n\nQuestions to ask:\n• What does a successful intern deliver by the end?\n• Which tools/flows would I use day to day?\n• How is the intern's work reviewed and mentored?`;
    }
    case "OUTREACH_EMAIL":
      return `Subject: Undergraduate research interest — ${extra.labName ?? "[lab/topic]"}\n\nDear ${extra.professor ?? "Professor [Name]"},\n\nI am ${f.education}. I read [TO WRITE: specific paper/project of the lab] and was particularly interested in [TO WRITE: specific idea].\n\nRelevant background:\n${ev || "[TO WRITE]"}\n\nWould you have availability for an undergraduate student to contribute to your group [remotely / over the summer]? I have attached my CV.\n\nKind regards,\n${f.name}`;
  }
}
