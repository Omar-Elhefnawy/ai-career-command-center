/**
 * Skill & field taxonomy used for keyword extraction, matching, readiness and
 * gap analysis. Each skill has a canonical name, match patterns and the career
 * tracks it matters to. Extend freely — everything downstream reads from here.
 */

export type Track = "DIGITAL_IC" | "SEMICONDUCTOR" | "EMBEDDED" | "HARDWARE" | "RESEARCH" | "MASTERS";

export const TRACKS: Record<Track, { label: string; cvTrack: string }> = {
  SEMICONDUCTOR: { label: "Semiconductor Internship", cvTrack: "SEMICONDUCTOR" },
  DIGITAL_IC: { label: "Digital IC Design", cvTrack: "DIGITAL_IC" },
  EMBEDDED: { label: "Embedded Systems Internship", cvTrack: "EMBEDDED" },
  HARDWARE: { label: "Hardware Engineering", cvTrack: "HARDWARE" },
  RESEARCH: { label: "Research Internship", cvTrack: "RESEARCH_GRAD" },
  MASTERS: { label: "Master's Admission", cvTrack: "RESEARCH_GRAD" },
};

export interface SkillDef {
  name: string;
  category: "HDL" | "LANGUAGE" | "TOOL" | "HARDWARE" | "CONCEPT" | "SOFT";
  patterns: RegExp[];
  tracks: Track[];
}

const w = (s: string) => new RegExp(`(?<![a-z0-9])${s}(?![a-z0-9])`, "i");

export const SKILLS: SkillDef[] = [
  { name: "Verilog", category: "HDL", patterns: [w("verilog")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "HARDWARE"] },
  { name: "SystemVerilog", category: "HDL", patterns: [w("systemverilog"), w("system verilog"), w("sv")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"] },
  { name: "VHDL", category: "HDL", patterns: [w("vhdl")], tracks: ["DIGITAL_IC", "HARDWARE"] },
  { name: "UVM", category: "HDL", patterns: [w("uvm")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"] },
  { name: "RTL Design", category: "CONCEPT", patterns: [w("rtl"), w("register transfer level")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "HARDWARE"] },
  { name: "Digital Logic Design", category: "CONCEPT", patterns: [w("digital logic"), w("digital design"), w("logic design"), w("combinational"), w("sequential logic")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "HARDWARE", "EMBEDDED"] },
  { name: "Computer Architecture", category: "CONCEPT", patterns: [w("computer architecture"), w("microarchitecture"), w("pipelin(e|ing|ed)"), w("cache coherence"), w("risc-?v")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "HARDWARE", "RESEARCH"] },
  { name: "FPGA", category: "HARDWARE", patterns: [w("fpgas?"), w("xilinx"), w("vivado"), w("quartus"), w("intel fpga"), w("altera")], tracks: ["DIGITAL_IC", "HARDWARE", "EMBEDDED"] },
  { name: "ASIC Design Flow", category: "CONCEPT", patterns: [w("asic"), w("synthesis"), w("place and route"), w("p&r"), w("static timing analysis"), w("sta"), w("timing closure"), w("openlane")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"] },
  { name: "Design Verification", category: "CONCEPT", patterns: [w("verification"), w("testbench(es)?"), w("functional coverage"), w("constrained random"), w("assertions?"), w("sva")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"] },
  { name: "CMOS & VLSI Fundamentals", category: "CONCEPT", patterns: [w("cmos"), w("vlsi"), w("transistor"), w("mosfet"), w("layout"), w("physical design")], tracks: ["SEMICONDUCTOR", "DIGITAL_IC", "MASTERS"] },
  { name: "Analog/Mixed-Signal", category: "CONCEPT", patterns: [w("analog"), w("mixed-signal"), w("ams"), w("spice"), w("cadence virtuoso")], tracks: ["SEMICONDUCTOR"] },
  { name: "Semiconductor Physics", category: "CONCEPT", patterns: [w("semiconductor physics"), w("device physics"), w("process technology"), w("fabrication"), w("lithography")], tracks: ["SEMICONDUCTOR", "MASTERS"] },
  { name: "EDA Tools", category: "TOOL", patterns: [w("eda"), w("cadence"), w("synopsys"), w("mentor"), w("siemens eda"), w("questa"), w("modelsim"), w("vcs"), w("xcelium"), w("design compiler")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"] },
  { name: "C", category: "LANGUAGE", patterns: [/(?<![a-z0-9+#])c(?![a-z0-9+#])(?=\s*(\/|,|\)|and|or|programming|language|\.))/i, w("embedded c"), w("ansi c")], tracks: ["EMBEDDED", "HARDWARE"] },
  { name: "C++", category: "LANGUAGE", patterns: [/c\+\+/i, w("cpp")], tracks: ["EMBEDDED", "HARDWARE", "RESEARCH"] },
  { name: "Embedded C", category: "LANGUAGE", patterns: [w("embedded c"), w("firmware"), w("bare[- ]metal")], tracks: ["EMBEDDED"] },
  { name: "Python", category: "LANGUAGE", patterns: [w("python")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "EMBEDDED", "RESEARCH", "HARDWARE"] },
  { name: "Tcl", category: "LANGUAGE", patterns: [w("tcl")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR"] },
  { name: "Perl", category: "LANGUAGE", patterns: [w("perl")], tracks: ["DIGITAL_IC"] },
  { name: "MATLAB", category: "TOOL", patterns: [w("matlab"), w("simulink")], tracks: ["RESEARCH", "MASTERS", "HARDWARE"] },
  { name: "Linux", category: "TOOL", patterns: [w("linux"), w("unix"), w("bash"), w("shell scripting")], tracks: ["DIGITAL_IC", "SEMICONDUCTOR", "EMBEDDED", "RESEARCH"] },
  { name: "Git", category: "TOOL", patterns: [w("git"), w("github"), w("version control")], tracks: ["EMBEDDED", "DIGITAL_IC", "RESEARCH"] },
  { name: "Microcontrollers", category: "HARDWARE", patterns: [w("microcontrollers?"), w("mcus?"), w("avr"), w("atmega\\d*"), w("pic"), w("esp32"), w("esp8266")], tracks: ["EMBEDDED", "HARDWARE"] },
  { name: "Arduino", category: "HARDWARE", patterns: [w("arduino")], tracks: ["EMBEDDED", "HARDWARE"] },
  { name: "ARM Cortex-M", category: "HARDWARE", patterns: [w("arm"), w("cortex-?m\\d*"), w("cortex")], tracks: ["EMBEDDED", "HARDWARE", "DIGITAL_IC"] },
  { name: "STM32", category: "HARDWARE", patterns: [w("stm32")], tracks: ["EMBEDDED"] },
  { name: "RTOS", category: "CONCEPT", patterns: [w("rtos"), w("freertos"), w("zephyr"), w("real-time operating")], tracks: ["EMBEDDED"] },
  { name: "Communication Protocols", category: "CONCEPT", patterns: [w("uart"), w("spi"), w("i2c"), w("can bus"), w("can"), w("usb"), w("ethernet"), w("axi"), w("ahb"), w("apb")], tracks: ["EMBEDDED", "DIGITAL_IC", "HARDWARE"] },
  { name: "Circuit Design & Electronics", category: "HARDWARE", patterns: [w("circuit design"), w("electronics"), w("schematics?"), w("analog circuits?"), w("power electronics")], tracks: ["HARDWARE", "SEMICONDUCTOR", "EMBEDDED"] },
  { name: "PCB Design", category: "TOOL", patterns: [w("pcb"), w("altium"), w("kicad"), w("eagle")], tracks: ["HARDWARE", "EMBEDDED"] },
  { name: "Lab Instruments", category: "HARDWARE", patterns: [w("oscilloscopes?"), w("logic analy[sz]ers?"), w("multimeters?"), w("lab equipment")], tracks: ["HARDWARE", "EMBEDDED", "SEMICONDUCTOR"] },
  { name: "Proteus", category: "TOOL", patterns: [w("proteus")], tracks: ["EMBEDDED"] },
  { name: "CAD / 3D Design", category: "TOOL", patterns: [w("fusion 360"), w("solidworks"), w("cad")], tracks: ["HARDWARE"] },
  { name: "Robotics", category: "HARDWARE", patterns: [w("robotics?"), w("robots?"), w("vex")], tracks: ["HARDWARE", "EMBEDDED"] },
  { name: "Sensors & Actuators", category: "HARDWARE", patterns: [w("sensors?"), w("actuators?"), w("ultrasonic"), w("motors?")], tracks: ["EMBEDDED", "HARDWARE"] },
  { name: "Signal Processing", category: "CONCEPT", patterns: [w("signal processing"), w("dsp")], tracks: ["RESEARCH", "MASTERS", "HARDWARE"] },
  { name: "Machine Learning", category: "CONCEPT", patterns: [w("machine learning"), w("deep learning"), w("tinyml"), w("neural network")], tracks: ["RESEARCH"] },
  { name: "Web Development", category: "TOOL", patterns: [w("flask"), w("react"), w("next\\.?js"), w("javascript"), w("typescript"), w("html"), w("node\\.?js")], tracks: [] },
  { name: "Research Methods", category: "CONCEPT", patterns: [w("research experience"), w("publications?"), w("literature review"), w("scientific writing"), w("paper")], tracks: ["RESEARCH", "MASTERS"] },
  { name: "Technical Writing", category: "SOFT", patterns: [w("technical writing"), w("documentation"), w("reports?")], tracks: ["RESEARCH", "MASTERS"] },
  { name: "Leadership", category: "SOFT", patterns: [w("leadership"), w("team lead"), w("led a team"), w("captain")], tracks: ["MASTERS", "RESEARCH"] },
  { name: "Teamwork & Communication", category: "SOFT", patterns: [w("communication skills"), w("teamwork"), w("collaborat(e|ion)")], tracks: [] },
];

const SKILL_BY_NAME = new Map(SKILLS.map((s) => [s.name.toLowerCase(), s]));

export function skillDef(name: string): SkillDef | undefined {
  return SKILL_BY_NAME.get(name.toLowerCase());
}

/** Returns canonical skill names found in free text. */
export function extractSkills(text: string | null | undefined): string[] {
  if (!text) return [];
  const found = new Set<string>();
  for (const s of SKILLS) if (s.patterns.some((p) => p.test(text))) found.add(s.name);
  // "SV" alone is too ambiguous unless SystemVerilog context exists
  if (found.has("SystemVerilog") && !/systemverilog|system verilog/i.test(text) && !found.has("Verilog")) found.delete("SystemVerilog");
  return [...found];
}

/** Map a user-entered skill string to a canonical name when possible. */
export function canonicalSkill(raw: string): string {
  const direct = SKILL_BY_NAME.get(raw.trim().toLowerCase());
  if (direct) return direct.name;
  const hits = extractSkills(raw);
  return hits.length === 1 ? hits[0] : raw.trim();
}

export const FIELD_PATTERNS: { field: string; patterns: RegExp[] }[] = [
  { field: "Digital IC Design", patterns: [w("digital design"), w("rtl"), w("asic"), w("verilog"), w("ic design"), w("chip design"), w("soc")] },
  { field: "Design Verification", patterns: [w("verification"), w("uvm"), w("dv engineer")] },
  { field: "Semiconductor", patterns: [w("semiconductors?"), w("silicon"), w("wafer"), w("fab"), w("process engineer"), w("device")] },
  { field: "VLSI", patterns: [w("vlsi"), w("physical design"), w("layout")] },
  { field: "Embedded Systems", patterns: [w("embedded"), w("firmware"), w("microcontroller"), w("rtos")] },
  { field: "Hardware Engineering", patterns: [w("hardware"), w("board design"), w("pcb"), w("electronics")] },
  { field: "Computer Architecture", patterns: [w("computer architecture"), w("cpu"), w("gpu architecture"), w("microarchitecture")] },
  { field: "Electrical Engineering", patterns: [w("electrical engineering"), w("electronic engineering"), w("eee"), w("ece")] },
  { field: "Computer Engineering", patterns: [w("computer engineering")] },
  { field: "Software", patterns: [w("software engineer"), w("backend"), w("frontend"), w("full[- ]stack")] },
];

export function extractFields(text: string): string[] {
  return FIELD_PATTERNS.filter((f) => f.patterns.some((p) => p.test(text))).map((f) => f.field);
}

/** Fields considered on-target for this candidate (drives relevance scoring). */
export const TARGET_FIELDS = new Set([
  "Digital IC Design", "Design Verification", "Semiconductor", "VLSI", "Embedded Systems",
  "Hardware Engineering", "Computer Architecture", "Electrical Engineering", "Computer Engineering",
]);

/** Default reputation tiers (editable in Settings via priority organizations). */
export const ORG_TIERS: { tier: 1 | 2; names: string[] }[] = [
  { tier: 1, names: ["NVIDIA", "Apple", "Intel", "AMD", "Qualcomm", "Arm", "Broadcom", "TSMC", "Samsung", "imec", "ETH Zurich", "EPFL", "TU Munich", "Technical University of Munich", "MIT", "Stanford", "Cambridge", "Oxford", "KAUST", "Max Planck"] },
  { tier: 2, names: ["STMicroelectronics", "Texas Instruments", "Infineon", "NXP", "Bosch", "Siemens", "Analog Devices", "Microchip", "Synopsys", "Cadence", "Marvell", "MediaTek", "Renesas", "Micron", "KU Leuven", "TU Delft", "Politecnico di Milano", "RWTH Aachen", "KTH", "Chalmers", "DAAD", "Erasmus Mundus", "Mitacs", "Valeo", "Si-Vision", "Siemens EDA"] },
];
