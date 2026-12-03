/**
 * Skill-development roadmap: a curated catalog of focused learning paths and a
 * transparent prioritization of gaps. Resources are well-known, mostly free.
 */
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { opportunities, skillGaps } from "@/db/schema";
import { verifiedSkillLevels, type ProfileBundle } from "@/lib/profile";
import { RUBRIC } from "./readiness";
import type { Track } from "@/lib/taxonomy";

export interface Resource { title: string; kind: "Book" | "Course" | "Practice" | "Tool" | "Certification"; url?: string; note?: string; free?: boolean }
export interface PortfolioProject { title: string; deliverable: string; level: 1 | 2 | 3 }
export interface RoadmapEntry {
  key: string; title: string; skills: string[]; tracks: Track[];
  /** curated career leverage for hardware/semiconductor roles (0-100) — the "potential benefit" factor */
  leverage: number;
  why: string; targetLevel: string; effortHours: number;
  resources: Resource[]; projects: PortfolioProject[]; criteria: string[];
}

export const ROADMAP: RoadmapEntry[] = [
  {
    key: "digital-logic", leverage: 90, title: "Digital Logic Design (solid fundamentals)", skills: ["Digital Logic Design"], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "HARDWARE", "EMBEDDED"],
    why: "Every RTL, verification and architecture interview starts here: FSMs, timing, combinational/sequential design.",
    targetLevel: "Design and debug FSMs, counters, datapaths; explain setup/hold, metastability, clock-domain crossing basics.",
    effortHours: 30,
    resources: [
      { title: "Harris & Harris — Digital Design and Computer Architecture (RISC-V edition)", kind: "Book", note: "Ch. 1–5" },
      { title: "HDLBits (practice problems with instant checking)", kind: "Practice", url: "https://hdlbits.01xz.net", free: true },
      { title: "Nand2Tetris Part I", kind: "Course", url: "https://www.nand2tetris.org", free: true },
    ],
    projects: [
      { title: "Traffic-light / vending FSM with timing diagram write-up", deliverable: "RTL + waveform screenshots + README explaining state encoding", level: 1 },
    ],
    criteria: ["Finish HDLBits 'Circuits' sections", "Explain setup/hold & metastability in your own words (write-up in repo)", "One FSM project published"],
  },
  {
    key: "verilog", leverage: 100, title: "Verilog RTL design", skills: ["Verilog", "RTL Design"], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "HARDWARE"],
    why: "Verilog/SystemVerilog is the single most frequent requirement in digital IC internship postings.",
    targetLevel: "Write synthesizable, parameterized RTL with self-checking testbenches; read synthesis warnings.",
    effortHours: 60,
    resources: [
      { title: "HDLBits — full problem set", kind: "Practice", url: "https://hdlbits.01xz.net", free: true },
      { title: "Icarus Verilog + GTKWave (free simulator & waveform viewer)", kind: "Tool", free: true },
      { title: "Verilator (fast open-source simulator, lint)", kind: "Tool", url: "https://www.veripool.org/verilator/", free: true },
      { title: "EDA Playground (browser simulators incl. commercial)", kind: "Tool", url: "https://www.edaplayground.com", free: true },
    ],
    projects: [
      { title: "UART TX/RX with parameterized baud rate", deliverable: "RTL, self-checking testbench, loopback test, README with waveforms", level: 1 },
      { title: "Synchronous + asynchronous FIFO (Gray-code pointers, CDC)", deliverable: "RTL + testbench covering full/empty corner cases, design notes on CDC", level: 2 },
      { title: "Single-cycle → 5-stage pipelined RV32I CPU", deliverable: "Passes official riscv-tests; hazard/forwarding unit documented; CI with Verilator", level: 3 },
    ],
    criteria: ["UART project public with testbench", "FIFO project with CDC write-up", "RV32I core passing riscv-tests"],
  },
  {
    key: "verification", leverage: 85, title: "SystemVerilog & design verification", skills: ["SystemVerilog", "Design Verification", "UVM"], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"],
    why: "Verification roles are the most common entry point into IC companies for interns.",
    targetLevel: "Class-based testbench with constrained-random stimulus, scoreboard, functional coverage and SVA; UVM basics.",
    effortHours: 70,
    resources: [
      { title: "Chris Spear & Greg Tumbush — SystemVerilog for Verification", kind: "Book" },
      { title: "ChipVerify (SV/UVM tutorials)", kind: "Course", url: "https://www.chipverify.com", free: true },
      { title: "Verification Academy (Siemens) — UVM basics", kind: "Course", url: "https://verificationacademy.com", free: true, note: "free registration" },
      { title: "EDA Playground (runs SV/UVM in the browser)", kind: "Tool", url: "https://www.edaplayground.com", free: true },
    ],
    projects: [
      { title: "Constrained-random testbench for your FIFO with coverage report", deliverable: "Coverage closure report + bugs found", level: 2 },
      { title: "Mini-UVM environment for the UART (agent, driver, monitor, scoreboard)", deliverable: "Runs on EDA Playground; README with architecture diagram", level: 3 },
    ],
    criteria: ["Coverage-driven TB published", "UVM env with scoreboard published", "10+ SVA assertions in a project"],
  },
  {
    key: "computer-architecture", leverage: 80, title: "Computer architecture", skills: ["Computer Architecture"], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "RESEARCH", "MASTERS"],
    why: "Core to CPU/GPU teams (NVIDIA, AMD, Apple) and to most hardware research labs.",
    targetLevel: "Pipelining, hazards, caches, branch prediction, memory hierarchy; reason about performance quantitatively.",
    effortHours: 50,
    resources: [
      { title: "Patterson & Hennessy — Computer Organization and Design (RISC-V)", kind: "Book" },
      { title: "Onur Mutlu — Digital Design & Computer Architecture lectures (ETH Zürich, YouTube)", kind: "Course", free: true },
      { title: "MIT OCW 6.004 Computation Structures", kind: "Course", url: "https://ocw.mit.edu", free: true },
    ],
    projects: [
      { title: "Cache simulator (direct-mapped → set-associative) with miss-rate experiments", deliverable: "Python/C++ simulator + plots + short report", level: 2 },
    ],
    criteria: ["Complete a full lecture series", "Cache simulator + report published", "Pipelined CPU (shared with Verilog path)"],
  },
  {
    key: "fpga", leverage: 75, title: "FPGA implementation", skills: ["FPGA"], tracks: ["DIGITAL_IC", "HARDWARE", "EMBEDDED"],
    why: "Turns simulation-only RTL into hardware that runs — strong, demonstrable portfolio evidence.",
    targetLevel: "Synthesize, constrain (clocks/pins), meet timing, debug on board.",
    effortHours: 40,
    resources: [
      { title: "Vendor free tools: AMD Vivado ML Standard / Intel Quartus Prime Lite", kind: "Tool", free: true },
      { title: "Open toolchain: Yosys + nextpnr (for Lattice iCE40/ECP5 boards)", kind: "Tool", free: true },
    ],
    projects: [
      { title: "UART + FIFO on an FPGA board talking to a PC", deliverable: "Demo video, constraints file, timing report", level: 2 },
      { title: "RV32I core running a C program on FPGA", deliverable: "Video + build scripts + resource/timing summary", level: 3 },
    ],
    criteria: ["One design running on real hardware", "Timing report documented", "Demo video published"],
  },
  {
    key: "cmos-vlsi", leverage: 70, title: "CMOS & VLSI fundamentals", skills: ["CMOS & VLSI Fundamentals", "Semiconductor Physics"], tracks: ["SEMICONDUCTOR", "DIGITAL_IC", "MASTERS"],
    why: "Expected background for semiconductor roles and VLSI master's programs; differentiates you from software-only candidates.",
    targetLevel: "MOSFET operation, CMOS gates, delay/power, sizing, basic layout and DRC concepts.",
    effortHours: 45,
    resources: [
      { title: "Weste & Harris — CMOS VLSI Design: A Circuits and Systems Perspective", kind: "Book" },
      { title: "Rabaey — Digital Integrated Circuits", kind: "Book" },
      { title: "Magic VLSI / Xschem / ngspice with the open SkyWater 130nm PDK", kind: "Tool", free: true },
    ],
    projects: [
      { title: "Inverter & NAND characterization in ngspice (sky130)", deliverable: "Schematics, VTC, delay/power vs sizing plots, report", level: 2 },
    ],
    criteria: ["Chapters on CMOS logic & delay completed", "SPICE characterization report published"],
  },
  {
    key: "ic-flow", leverage: 65, title: "Digital IC design flow (RTL → GDS)", skills: ["ASIC Design Flow", "EDA Tools", "Tcl"], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"],
    why: "Shows you understand how RTL becomes silicon — rare among undergraduates and highly valued.",
    targetLevel: "Run synthesis, place & route and STA on a small design; interpret timing reports.",
    effortHours: 40,
    resources: [
      { title: "OpenLane / OpenROAD flow with SkyWater 130nm", kind: "Tool", free: true },
      { title: "Tiny Tapeout (submit a small design to real silicon)", kind: "Practice", url: "https://tinytapeout.com" },
      { title: "Zero to ASIC course (Matt Venn)", kind: "Course", url: "https://www.zerotoasiccourse.com" },
    ],
    projects: [
      { title: "Harden a small design (e.g., your UART/FIFO) to GDS with OpenLane", deliverable: "GDS render, timing/area report, README", level: 3 },
    ],
    criteria: ["One design taken through OpenLane", "Timing report explained in README"],
  },
  {
    key: "embedded-c", leverage: 75, title: "Embedded C & microcontroller fundamentals", skills: ["C", "Embedded C", "Microcontrollers"], tracks: ["EMBEDDED", "HARDWARE"],
    why: "The baseline for every embedded internship; must go beyond Arduino libraries to register-level work.",
    targetLevel: "Pointers, bit manipulation, volatile, interrupts, register-level drivers, layered architecture (MCAL/HAL/APP).",
    effortHours: 40,
    resources: [
      { title: "Elecia White — Making Embedded Systems", kind: "Book" },
      { title: "K&R — The C Programming Language", kind: "Book" },
      { title: "Microcontroller reference manual + datasheet (read the real thing)", kind: "Practice" },
    ],
    projects: [
      { title: "Register-level GPIO/UART/timer drivers in a layered architecture", deliverable: "Repo with MCAL/HAL/APP layers, no vendor HAL, README", level: 2 },
    ],
    criteria: ["Driver set without vendor HAL published", "Interrupt-driven UART demo"],
  },
  {
    key: "arm-stm32", leverage: 70, title: "ARM Cortex-M & STM32", skills: ["ARM Cortex-M", "STM32"], tracks: ["EMBEDDED", "HARDWARE"],
    why: "STM32/ARM is the most common MCU family in embedded postings (ST, Infineon, Bosch, NXP ecosystems).",
    targetLevel: "Clock tree, NVIC, DMA, timers, low-power modes; debug with a debugger/logic analyzer.",
    effortHours: 50,
    resources: [
      { title: "ST reference manuals + STM32CubeIDE", kind: "Tool", free: true },
      { title: "Joseph Yiu — The Definitive Guide to ARM Cortex-M3/M4", kind: "Book" },
    ],
    projects: [
      { title: "DMA-based sensor logger on STM32 with low-power mode", deliverable: "Repo, power measurements, logic-analyzer captures", level: 2 },
    ],
    criteria: ["DMA + interrupt project published", "Measured power numbers documented"],
  },
  {
    key: "rtos-protocols", leverage: 55, title: "RTOS & communication protocols", skills: ["RTOS", "Communication Protocols"], tracks: ["EMBEDDED"],
    why: "Real products use RTOS tasks and SPI/I2C/CAN — frequently listed for automotive embedded roles.",
    targetLevel: "Tasks, queues, mutexes, priority inversion; implement and debug SPI/I2C/CAN.",
    effortHours: 40,
    resources: [
      { title: "FreeRTOS kernel documentation & book (free PDF)", kind: "Course", url: "https://www.freertos.org", free: true },
    ],
    projects: [
      { title: "FreeRTOS multi-sensor node with CAN or I2C bus", deliverable: "Task diagram, timing analysis, demo video", level: 3 },
    ],
    criteria: ["RTOS project with documented task design", "Protocol decoded on a logic analyzer"],
  },
  {
    key: "electronics", leverage: 60, title: "Electronics & circuit design", skills: ["Circuit Design & Electronics", "PCB Design", "Lab Instruments"], tracks: ["HARDWARE", "EMBEDDED", "SEMICONDUCTOR"],
    why: "Hardware teams expect you to read schematics, design a simple board, and use lab instruments confidently.",
    targetLevel: "Design and bring up a 2-layer PCB; measure with oscilloscope and logic analyzer.",
    effortHours: 45,
    resources: [
      { title: "Horowitz & Hill — The Art of Electronics", kind: "Book" },
      { title: "KiCad (free PCB design)", kind: "Tool", url: "https://www.kicad.org", free: true },
    ],
    projects: [
      { title: "Custom MCU breakout / sensor PCB designed in KiCad and assembled", deliverable: "Schematic, layout, BOM, bring-up notes with scope captures", level: 2 },
    ],
    criteria: ["One PCB designed, fabricated and brought up"],
  },
  {
    key: "tools", leverage: 45, title: "Linux, Python & scripting for hardware", skills: ["Linux", "Python", "Tcl", "Git"], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "EMBEDDED", "RESEARCH"],
    why: "EDA flows run on Linux and are glued together with Python/Tcl; employers expect basic automation.",
    targetLevel: "Comfortable shell, Makefiles, Git workflows; automate simulation regressions with Python.",
    effortHours: 20,
    resources: [
      { title: "MIT — The Missing Semester of Your CS Education", kind: "Course", url: "https://missing.csail.mit.edu", free: true },
    ],
    projects: [
      { title: "Python regression runner for your Verilog testbenches (+ GitHub Actions CI)", deliverable: "CI badge, pass/fail report", level: 1 },
    ],
    criteria: ["CI running your HDL tests", "Makefile-based project build"],
  },
  {
    key: "research", leverage: 80, title: "Research & technical writing", skills: ["Research Methods", "Technical Writing"], tracks: ["RESEARCH", "MASTERS"],
    why: "Funded master's and research internships select for evidence of research potential and strong letters.",
    targetLevel: "Read papers critically, reproduce a result, write a short technical report; work with a faculty member.",
    effortHours: 60,
    resources: [
      { title: "Approach a professor at your faculty for an undergraduate research project", kind: "Practice", note: "Highest-impact single action for grad applications" },
      { title: "Keshav — How to Read a Paper (3-pass method)", kind: "Practice", free: true },
    ],
    projects: [
      { title: "Reproduce a result from a hardware/architecture paper and write a 4-page report", deliverable: "Report + code; ask a professor for feedback", level: 2 },
    ],
    criteria: ["Supervisor/mentor identified", "Technical report written", "Poster/paper submitted (student conference or workshop)"],
  },
];

export interface GapPriority {
  entry: RoadmapEntry; priority: number; frequency: number; importance: number; limitation: number; timeScore: number; benefit: number;
  postingsWithSkill: number; missingSkills: string[]; weeksAtCurrentPace: number; reason: string;
}

/** Track weights from interest order: first interest 1.0, then -0.15 each; objective-derived tracks 0.6. */
export function trackWeights(b: ProfileBundle): Map<Track, number> {
  const w = new Map<Track, number>();
  const map: [RegExp, Track][] = [[/ic design|digital|vlsi/i, "DIGITAL_IC"], [/semiconductor/i, "SEMICONDUCTOR"], [/embedded/i, "EMBEDDED"], [/hardware/i, "HARDWARE"]];
  (b.profile?.interests ?? []).forEach((i, idx) => { for (const [re, t] of map) if (re.test(i) && !w.has(t)) w.set(t, Math.max(0.4, 1 - idx * 0.15)); });
  const obj = (b.profile?.objectives ?? []).join(" ");
  if (/research/i.test(obj) && !w.has("RESEARCH")) w.set("RESEARCH", 0.6);
  if (/master/i.test(obj) && !w.has("MASTERS")) w.set("MASTERS", 0.6);
  if (!w.size) { w.set("DIGITAL_IC", 1); w.set("EMBEDDED", 0.8); w.set("MASTERS", 0.6); }
  return w;
}

export function targetTracks(b: ProfileBundle): Track[] {
  const txt = [...(b.profile?.interests ?? []), ...(b.profile?.objectives ?? [])].join(" ").toLowerCase();
  const t = new Set<Track>();
  if (/ic design|vlsi|digital/i.test(txt)) t.add("DIGITAL_IC");
  if (/semiconductor/i.test(txt)) t.add("SEMICONDUCTOR");
  if (/embedded/i.test(txt)) t.add("EMBEDDED");
  if (/hardware/i.test(txt)) t.add("HARDWARE");
  if (/research/i.test(txt)) t.add("RESEARCH");
  if (/master/i.test(txt)) t.add("MASTERS");
  return t.size ? [...t] : ["DIGITAL_IC", "EMBEDDED", "MASTERS"];
}

export async function prioritizeGaps(b: ProfileBundle): Promise<GapPriority[]> {
  const levels = verifiedSkillLevels(b);
  const active = await db.select({ requiredSkills: opportunities.requiredSkills }).from(opportunities).where(and(inArray(opportunities.status, ["OPEN", "UPCOMING", "UNCLEAR"]), ne(opportunities.eligibilityVerdict, "INELIGIBLE"), eq(opportunities.isSample, false)));
  const tracks = targetTracks(b);
  const weights = trackWeights(b);
  const pace = Math.max(1, b.settings?.weeklyCareerHours ?? 8);
  const out: GapPriority[] = [];
  for (const e of ROADMAP) {
    const withSkill = active.filter((o) => o.requiredSkills.some((s) => e.skills.includes(s))).length;
    const frequency = active.length ? Math.round((withSkill / active.length) * 100) : 0;
    const relevantTracks = e.tracks.filter((t) => tracks.includes(t));
    const importance = Math.round(Math.min(1, e.tracks.reduce((s, t) => s + (weights.get(t) ?? 0), 0) / 2) * 100);
    const missing = e.skills.filter((s) => levels.get(s) !== "DEMONSTRATED");
    const lim = e.skills.reduce((s, sk) => s + (levels.get(sk) === "DEMONSTRATED" ? 0 : levels.get(sk) === "LEARNING" ? 0.5 : 1), 0) / e.skills.length;
    const limitation = Math.round(lim * 100);
    const timeScore = Math.round(100 - Math.min(90, e.effortHours));
    const inRubric = relevantTracks.some((t) => RUBRIC[t].skills.some((x) => e.skills.includes(x)));
    const benefit = Math.round(e.leverage * (inRubric ? 1 : 0.8));
    const raw = active.length
      ? 0.3 * frequency + 0.2 * importance + 0.25 * limitation + 0.05 * timeScore + 0.2 * benefit
      : 0.3 * importance + 0.3 * limitation + 0.05 * timeScore + 0.35 * benefit;
    const priority = Math.round(limitation === 0 ? raw * 0.2 : raw);
    out.push({
      entry: e, priority, frequency, importance, limitation, timeScore, benefit, postingsWithSkill: withSkill, missingSkills: missing,
      weeksAtCurrentPace: Math.ceil(e.effortHours / pace),
      reason: [
        active.length ? `Required in ${withSkill}/${active.length} active postings you track` : "No active postings tracked yet — ranked by your targets",
        `Relevant to ${relevantTracks.length} of your ${tracks.length} target track(s)`,
        `career leverage ${e.leverage}/100`,
        limitation === 0 ? "Already evidenced" : `${missing.length}/${e.skills.length} skill(s) without verified evidence`,
        `~${e.effortHours}h (~${Math.ceil(e.effortHours / pace)} weeks at ${pace}h/week)`,
      ].join(" · "),
    });
  }
  return out.sort((a, c) => c.priority - a.priority);
}

/** Persist priorities so progress tracking survives recomputation. */
export async function syncGaps(b: ProfileBundle) {
  const ranked = await prioritizeGaps(b);
  for (const g of ranked) {
    await db.insert(skillGaps).values({ userId: b.userId, key: g.entry.key, title: g.entry.title, priorityScore: g.priority, priorityBreakdown: { frequency: g.frequency, importance: g.importance, limitation: g.limitation, timeScore: g.timeScore, benefit: g.benefit, reason: g.reason } })
      .onConflictDoUpdate({ target: [skillGaps.userId, skillGaps.key], set: { priorityScore: g.priority, priorityBreakdown: { frequency: g.frequency, importance: g.importance, limitation: g.limitation, timeScore: g.timeScore, benefit: g.benefit, reason: g.reason }, title: g.entry.title } });
  }
  return ranked;
}
