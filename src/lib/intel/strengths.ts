/**
 * Strengths & weaknesses, always tied to evidence. A weakness is either
 * CONFIRMED (you marked the skill as not acquired / data shows it) or
 * NO_EVIDENCE (nothing recorded — which may just mean it isn't entered yet).
 */
import { verifiedSkillLevels, type ProfileBundle } from "@/lib/profile";
import type { ProfileItem } from "@/db/schema";

export interface Strength { area: string; level: "STRONG" | "DEVELOPING"; evidence: { text: string; itemId?: string }[]; helps: string }
export interface Weakness { area: string; kind: "CONFIRMED" | "NO_EVIDENCE"; severity: "HIGH" | "MEDIUM" | "LOW"; evidence: string; missingInfo: string; action: string }

type Def = { area: string; match: (i: ProfileItem) => boolean; helps: string; strongAt: number };

const hasSkill = (i: ProfileItem, ...s: string[]) => i.skills.some((x) => s.includes(x));

const AREAS: Def[] = [
  { area: "Hardware & Robotics Experience", strongAt: 2, match: (i) => hasSkill(i, "Robotics", "Arduino", "Microcontrollers", "Sensors & Actuators", "CAD / 3D Design", "Circuit Design & Electronics", "STM32", "Proteus"), helps: "Shows hands-on hardware intuition and system integration — a credible base for embedded and hardware internships. For IC roles, pair it with RTL/HDL evidence so it reads as hardware depth, not hobby robotics." },
  { area: "Programming Ability", strongAt: 2, match: (i) => hasSkill(i, "Python", "C", "C++", "Embedded C", "Web Development"), helps: "Scripting and C skills transfer directly to verification automation, EDA flows and firmware." },
  { area: "Digital Design / HDL", strongAt: 1, match: (i) => hasSkill(i, "Verilog", "SystemVerilog", "VHDL", "RTL Design", "FPGA", "Design Verification"), helps: "The core signal semiconductor recruiters screen for." },
  { area: "Practical Engineering Experience", strongAt: 1, match: (i) => ["INTERNSHIP", "EXPERIENCE"].includes(i.type) || (i.type === "TRAINING" && /industrial|internship/i.test(i.title)), helps: "Industry exposure shows you can work in a professional engineering environment." },
  { area: "Research Experience", strongAt: 1, match: (i) => ["RESEARCH", "PUBLICATION"].includes(i.type), helps: "Research output and a supervisor's letter are the strongest assets for funded master's programs and research internships." },
  { area: "Leadership", strongAt: 1, match: (i) => i.type === "LEADERSHIP" || hasSkill(i, "Leadership") || /lead|captain|head/i.test(`${i.title} ${i.role ?? ""}`), helps: "Leadership differentiates scholarship and fellowship applications and shows ownership in interviews." },
  { area: "Competitions & Awards", strongAt: 1, match: (i) => ["COMPETITION", "AWARD"].includes(i.type), helps: "Competitive results are external validation of skill; cite placements and scale where you have them." },
  { area: "Certifications & Training", strongAt: 2, match: (i) => ["CERTIFICATION", "COURSE", "TRAINING"].includes(i.type), helps: "Shows initiative; weighs less than projects, so convert learning into published projects." },
  { area: "Project Portfolio", strongAt: 3, match: (i) => i.type === "PROJECT", helps: "Projects are your primary evidence as an undergraduate — recruiters look for depth, testing and public code." },
  { area: "International Exposure", strongAt: 1, match: (i) => /international|world|global|abroad/i.test(`${i.title} ${i.description ?? ""}`), helps: "International competition or study experience supports applications abroad." },
];

export function analyzeStrengths(b: ProfileBundle): Strength[] {
  const out: Strength[] = [];
  const p = b.profile;
  if (p?.verification === "VERIFIED" && p.gpa != null) {
    const target = b.settings?.targetGpa ?? 3.5;
    if (p.gpa >= target) out.push({ area: "Academic Performance", level: "STRONG", evidence: [{ text: `GPA ${p.gpa}/${p.gpaScale}` }], helps: "Meets your target bar for competitive programs." });
  }
  for (const d of AREAS) {
    const items = b.verifiedItems.filter(d.match);
    if (!items.length) continue;
    out.push({ area: d.area, level: items.length >= d.strongAt ? "STRONG" : "DEVELOPING", evidence: items.map((i) => ({ text: i.title + (i.metrics.length ? ` — ${i.metrics[0]}` : ""), itemId: i.id })), helps: d.helps });
  }
  return out.sort((a, c) => (a.level === c.level ? c.evidence.length - a.evidence.length : a.level === "STRONG" ? -1 : 1));
}

export function analyzeWeaknesses(b: ProfileBundle): Weakness[] {
  const out: Weakness[] = [];
  const levels = verifiedSkillLevels(b);
  const declared = new Map(b.skills.filter((s) => s.status === "VERIFIED").map((s) => [s.name, s.level]));
  const v = b.verifiedItems;
  const p = b.profile;
  const pendingCount = b.items.filter((i) => i.status === "PENDING").length;

  if (p?.gpa != null) {
    const target = b.settings?.targetGpa ?? 3.5;
    if (p.gpa < target) out.push({ area: "GPA below your target bar", kind: "CONFIRMED", severity: p.gpa < target - 0.3 ? "HIGH" : "MEDIUM", evidence: `Current GPA ${p.gpa}/${p.gpaScale} vs target ${target} (Settings).${p.verification !== "VERIFIED" ? " (GPA not yet verified.)" : ""}`, missingInfo: "Top programs rarely publish hard cutoffs; check each program's stated minimum in Opportunities.", action: "Protect remaining semesters — an upward trend matters. Use the Academic Planner to keep career work from crowding out study." });
  }
  const skillGap = (area: string, skills: string[], severity: Weakness["severity"], action: string) => {
    const has = skills.some((s) => levels.get(s) === "DEMONSTRATED");
    if (has) return;
    const confirmed = skills.some((s) => declared.get(s) === "NOT_ACQUIRED");
    const learning = skills.some((s) => levels.get(s) === "LEARNING");
    out.push({ area, kind: confirmed ? "CONFIRMED" : "NO_EVIDENCE", severity: learning ? (severity === "HIGH" ? "MEDIUM" : "LOW") : severity, evidence: confirmed ? `You marked ${skills.filter((s) => declared.get(s) === "NOT_ACQUIRED").join("/")} as not yet acquired.` : learning ? `${skills.filter((s) => levels.get(s) === "LEARNING").join("/")} marked as currently learning; no verified project yet.` : `No verified project, course or skill record shows ${skills.join(" / ")}.`, missingInfo: confirmed ? "—" : "If you have done this (e.g., in a course lab), add it in Projects & Activities so it counts.", action });
  };
  skillGap("Verilog/SystemVerilog experience", ["Verilog", "SystemVerilog", "RTL Design"], "HIGH", "Start the Verilog roadmap path: UART → FIFO → RV32I.");
  skillGap("Digital logic design evidence", ["Digital Logic Design"], "HIGH", "Record your digital logic course and an FSM project.");
  skillGap("FPGA or ASIC project experience", ["FPGA", "ASIC Design Flow"], "MEDIUM", "Put one RTL design on an FPGA or through OpenLane.");
  skillGap("Hardware verification", ["Design Verification", "UVM"], "MEDIUM", "Build a coverage-driven SystemVerilog testbench.");
  skillGap("Industry-standard EDA tool experience", ["EDA Tools"], "LOW", "Use EDA Playground (commercial simulators, free) or university licenses for a project.");
  skillGap("Computer architecture depth", ["Computer Architecture"], "MEDIUM", "Follow a full architecture lecture series and build a cache simulator.");

  if (!v.some((i) => ["RESEARCH", "PUBLICATION"].includes(i.type))) out.push({ area: "Research exposure", kind: "NO_EVIDENCE", severity: "HIGH", evidence: "No verified research or publication item.", missingInfo: "If you're working on a paper or with a professor, add it as a Research item.", action: "Approach a faculty member for an undergraduate research project; apply to summer research programs." });
  if (!v.some((i) => ["INTERNSHIP", "EXPERIENCE"].includes(i.type) || (i.type === "TRAINING" && /industrial/i.test(i.title)))) out.push({ area: "Relevant internship experience", kind: "NO_EVIDENCE", severity: "MEDIUM", evidence: "No verified internship/industry experience item.", missingInfo: "Industrial training counts — add it if you completed one.", action: "Apply broadly to local semiconductor/embedded internships as stepping stones." });
  const linked = v.filter((i) => i.links.length).length;
  if (linked < 2) out.push({ area: "Public technical portfolio", kind: linked ? "CONFIRMED" : "NO_EVIDENCE", severity: "MEDIUM", evidence: `${linked} verified item(s) have a public link (GitHub, video, report).`, missingInfo: "Add repository/demo links to existing projects.", action: "Publish code + README + waveforms/demo video for each hardware project." });
  if (b.referees.length < 2) out.push({ area: "Recommendations / referees", kind: b.referees.length ? "CONFIRMED" : "NO_EVIDENCE", severity: "MEDIUM", evidence: `${b.referees.length} referee(s) recorded.`, missingInfo: "Add professors/supervisors who know your work in My Profile.", action: "Build relationships now: TA, research project, or standout course project with a professor." });
  if (!b.languageTests.some((t) => t.status === "TAKEN")) out.push({ area: "English test for master's applications", kind: "NO_EVIDENCE", severity: "LOW", evidence: "No IELTS/TOEFL result recorded.", missingInfo: "Some programs waive it; check each program.", action: "Plan the test for the summer before applying (results typically valid 2 years)." });
  if (pendingCount) out.push({ area: "Unverified profile records", kind: "CONFIRMED", severity: "LOW", evidence: `${pendingCount} imported record(s) are awaiting your verification and are excluded from scores and CVs.`, missingInfo: "—", action: "Review them in Master CV → Pending verification." });
  const sev = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  return out.sort((a, c) => sev[a.severity] - sev[c.severity]);
}
