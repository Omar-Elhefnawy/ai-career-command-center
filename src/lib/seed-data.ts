/**
 * Initial data. Provenance is explicit on every record:
 *  - SPEC_SEED     → from the project brief; PENDING until you verify it
 *  - CHAT_HISTORY  → imported from earlier conversations; PENDING until you verify it
 *  - SAMPLE        → fictional demo data, clearly labelled, deletable in one click
 * Real opportunities are seeded only with facts read from official pages on the
 * date in `VERIFIED_ON`, and are re-checked by the worker's page-watch sources.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { applications, courses, academicEvents, opportunities, opportunitySnapshots, profileItems, profiles, settings, skills, sources, tasks, skillEvidence } from "@/db/schema";
import { normalize } from "@/lib/opportunities/normalize";
import type { RawOpportunity } from "@/lib/opportunities/types";
import { opportunityFingerprint } from "@/lib/text";

export const VERIFIED_ON = new Date("2026-12-03T12:00:00Z");

const ETH_FP = opportunityFingerprint("ETH Zurich", "ETH Student Summer Research Fellowship (SSRF) 2027", "Zurich, Switzerland");
const E3_FP = opportunityFingerprint("EPFL", "EPFL Excellence in Engineering (E3) Summer Research Internship 2027", "Lausanne, Switzerland");

export async function seedGlobal() {
  const existing = await db.select({ id: sources.id }).from(sources).limit(1);
  if (existing.length) return { skipped: true };

  const real: RawOpportunity[] = [
    {
      title: "ETH Student Summer Research Fellowship (SSRF) 2027", organization: "ETH Zurich", city: "Zurich", country: "Switzerland", location: "Zurich, Switzerland",
      category: "SUMMER_RESEARCH",
      officialUrl: "https://inf.ethz.ch/studies/summer-research-fellowship/how-to-apply.html",
      sourceUrl: "https://inf.ethz.ch/studies/summer-research-fellowship.html",
      description: "Two-month research fellowship in the ETH Zurich Department of Computer Science (2 July – 27 August 2027). Fellows join a research group in a chosen area.\nEligibility (official): enrolled in a bachelor's or master's programme in computer science or a closely related field (e.g., electrical engineering, mathematics, physics); expected graduation in 2028 or later; two years of study completed by the programme start; present for July and August; good working knowledge of English (may be assessed at interview); some background in the chosen research areas through courses or projects.\nFunding (official): stipend of CHF 4,000 for housing and living expenses; travel and visa expenses covered (travel claimed against receipts).\nDocuments: CV in English (Europass preferred), official transcript, GPA on your university's scale, one-page motivation letter, one or two preferred research areas. Submitted via SiROP. Do not contact faculty directly.",
      deadline: new Date("2026-12-16T12:00:00Z"), deadlineText: "Applications 1 Nov – 16 Dec 2026, 13:00 CET (official page, checked 3 Dec 2026)",
      duration: "2 July – 27 August 2027", funding: "FULLY_FUNDED", benefits: ["Stipend (CHF 4,000)", "Travel covered", "Visa support"], status: "OPEN", verification: "OFFICIAL",
      eligibility: [
        { key: "degreeLevel", label: "Degree level", requirement: "Bachelor's or master's students", evidence: "Enrolled in a bachelor's or master's programme…", confidence: "CONFIRMED", params: { levels: ["BACHELORS", "MASTERS"] } },
        { key: "field", label: "Field of study", requirement: "Computer science or closely related (e.g., electrical engineering, mathematics, physics)", evidence: "…computer science or a closely related field (e.g., electrical engineering, mathematics, physics)", confidence: "CONFIRMED", params: { text: "computer science, electrical engineering, mathematics, physics" } },
        { key: "graduation", label: "Graduation date", requirement: "Graduate in 2028 or later", evidence: "Expected graduation from your current programme is in 2028 or later.", confidence: "CONFIRMED", params: { from: 2028, to: 9999 } },
        { key: "studyYear", label: "Years of study", requirement: "Two years completed by programme start", evidence: "Two years of study completed by the programme start", confidence: "CONFIRMED", params: { minCompleted: 2 } },
        { key: "nationality", label: "Nationality", requirement: "No nationality restriction stated; programme describes itself as open to students worldwide", evidence: "Official pages describe the fellowship for bachelor's and master's students worldwide; no nationality restriction listed.", confidence: "CONFIRMED", params: { restricted: false } },
        { key: "language", label: "English", requirement: "Good working knowledge of English; no formal certificate required (may be assessed at interview)", evidence: "The programme is conducted only in English, and this may be assessed at an interview.", confidence: "CONFIRMED" },
      ],
    },
    {
      title: "EPFL Excellence in Engineering (E3) Summer Research Internship 2027", organization: "EPFL", city: "Lausanne", country: "Switzerland", location: "Lausanne, Switzerland",
      category: "SUMMER_RESEARCH", officialUrl: "https://eee.epfl.ch", sourceUrl: "https://eee.epfl.ch",
      description: "Research internship of 8 to 12 weeks in an EPFL School of Engineering lab for BSc and MSc students worldwide.\nStatus (official, checked 3 Dec 2026): the application portal for summer 2027 is closed; results will be sent to all applicants by mid-March 2027.\nEligibility (official selection-criteria page): you must be enrolled in a Bachelor or Master program at the time of application and for the entire internship; PhD students are not eligible.\nFunding: not stated on the current official home page — verify in the official FAQ.",
      status: "CLOSED", duration: "8–12 weeks (summer)", funding: "UNKNOWN", verification: "OFFICIAL", deadlineText: "Summer 2027 portal closed; results by mid-March 2027. 2026 edition deadline was 1 Nov 2025 (EPFL news) — watch for the 2028 cycle around autumn 2027.",
      eligibility: [
        { key: "degreeLevel", label: "Degree level", requirement: "Enrolled in a Bachelor or Master program for the full internship; PhD not eligible", evidence: "You must be enrolled in a Bachelor or Master program at the time of application and for the entire summer internship duration.", confidence: "CONFIRMED", params: { levels: ["BACHELORS", "MASTERS"] } },
        { key: "nationality", label: "Nationality", requirement: "Open to students worldwide (no nationality restriction stated)", evidence: "…Bachelor and Master students from all around the world…", confidence: "CONFIRMED", params: { restricted: false } },
      ],
    },
  ];
  for (const r of real) {
    const row = normalize(r, null);
    const [o] = await db.insert(opportunities).values({ ...row, lastVerifiedAt: VERIFIED_ON, discoveredAt: VERIFIED_ON, manual: true }).onConflictDoNothing().returning();
    if (o) await db.insert(opportunitySnapshots).values({ opportunityId: o.id, changeType: "DISCOVERED", after: { title: o.title, status: o.status, note: `Verified on the official page on ${VERIFIED_ON.toISOString().slice(0, 10)}` } });
  }

  await db.insert(sources).values([
    { name: "ETH SSRF — official how-to-apply page", type: "PAGE_WATCH", organization: "ETH Zurich", url: "https://inf.ethz.ch/studies/summer-research-fellowship/how-to-apply.html", official: true, config: { opportunityFingerprints: [ETH_FP] }, notes: "Detects page changes (dates, eligibility) and open/closed signals." },
    { name: "EPFL E3 — official home page", type: "PAGE_WATCH", organization: "EPFL", url: "https://eee.epfl.ch", official: true, config: { opportunityFingerprints: [E3_FP] }, notes: "Watches for the next application cycle opening." },
    { name: "Tenstorrent — university/intern job board", type: "GREENHOUSE", organization: "Tenstorrent", url: "https://job-boards.greenhouse.io/tenstorrentuniversity", official: true, config: { slug: "tenstorrentuniversity" }, notes: "Public Greenhouse Job Board API. Many US/Canada roles mention export control — eligibility is flagged per posting." },
    { name: "Bosch Group — internships (SmartRecruiters)", type: "SMARTRECRUITERS", organization: "Bosch", url: "https://jobs.smartrecruiters.com/BoschGroup", official: true, config: { slug: "BoschGroup", query: "intern", maxDetails: 25 }, notes: "Public SmartRecruiters Posting API; filtered to hardware/embedded-relevant internships." },
    { name: "Claude web search — semiconductor & research opportunities", type: "CLAUDE_WEB_SEARCH", organization: null, url: "https://www.anthropic.com", official: false, enabled: !!process.env.ANTHROPIC_API_KEY, frequencyHours: 72,
      config: { queries: ["digital IC design or verification internship open to international students summer 2027", "semiconductor summer research program for international undergraduates 2027 Europe", "fully funded master's scholarship electrical engineering VLSI international students 2027"] },
      notes: "Requires ANTHROPIC_API_KEY. Results are stored as UNVERIFIED / SOURCE_LISTED until you confirm them on the official site." },
  ]);
  return { skipped: false };
}

const ago = (months: number) => new Date(Date.now() - months * 30 * 86_400_000);

export async function seedForUser(userId: string, opts: { includeChatHistory?: boolean; includeSamples?: boolean; fullName?: string; email?: string } = {}) {
  const has = await db.query.profiles.findFirst({ where: eq(profiles.userId, userId) });
  if (has) return { skipped: true };

  await db.insert(settings).values({ userId, priorityOrganizations: ["NVIDIA", "Apple", "Intel", "AMD", "Qualcomm", "STMicroelectronics", "Texas Instruments", "Infineon", "Bosch", "Siemens", "imec", "ETH Zurich", "EPFL", "TU Munich"] });

  await db.insert(profiles).values({
    userId, fullName: opts.fullName ?? null, email: opts.email ?? null, university: "Cairo University", faculty: "Faculty of Engineering", major: "Computer and Communications Engineering",
    academicYear: "Third year", expectedGraduation: 2029, gpa: 3.22, gpaScale: 4, creditHours: 60, nationality: "Egyptian", location: "Egypt",
    interests: ["Digital IC Design", "Semiconductor Engineering", "Embedded Systems", "Computer Hardware Engineering", "VLSI Design and Verification"],
    objectives: [
      "Secure competitive international internships, particularly in the semiconductor industry",
      "Become a competitive candidate for NVIDIA, Apple, Intel, Qualcomm, AMD, STMicroelectronics, Texas Instruments, Infineon and other leading hardware companies",
      "Gain research experience and build a strong academic profile",
      "Obtain admission to a highly ranked international master's program in Electrical Engineering, Electronics, Computer Engineering, or related fields",
      "Prioritize funded internships, research opportunities, and master's scholarships",
      "Build a strong technical portfolio and gain practical industry-relevant experience",
    ],
    verification: "PENDING",
  });

  type Item = typeof profileItems.$inferInsert;
  const spec = (i: Omit<Item, "userId" | "origin" | "status">): Item => ({ ...i, userId, origin: "SPEC_SEED", status: "PENDING", originNote: "From your project brief — add dates, your role and results, then verify." });
  const chat = (i: Omit<Item, "userId" | "origin" | "status">, note: string): Item => ({ ...i, userId, origin: "CHAT_HISTORY", status: "PENDING", originNote: `Imported from earlier conversations (${note}). Confirm accuracy and current status before verifying.` });

  const items: Item[] = [
    spec({ type: "EDUCATION", title: "B.Sc. Computer and Communications Engineering", organization: "Cairo University — Faculty of Engineering", location: "Egypt", ongoing: true, sortOrder: 0 }),
    spec({ type: "LEADERSHIP", title: "VEX IQ Robotics — Team Leadership & Competitions", description: "Led a VEX IQ team in robotics competitions, including international competition qualification and awards.", skills: ["Robotics", "Leadership"], sortOrder: 1 }),
    spec({ type: "COMPETITION", title: "VEX V5 / VRC Robotics — Robot Design Leadership", description: "VEX V5/VRC robotics experience with robot design leadership.", skills: ["Robotics", "Leadership"], sortOrder: 2 }),
    spec({ type: "PROJECT", title: "Automated Agriculture Irrigation System", description: "Automated irrigation system built with Arduino.", skills: ["Arduino"], sortOrder: 3 }),
    spec({ type: "PROJECT", title: "Underwater ROV Design", description: "Designed an underwater remotely operated vehicle (ROV) in Fusion 360.", skills: ["CAD / 3D Design"], sortOrder: 4 }),
    spec({ type: "PROJECT", title: "Smart Desk Monitor", description: "Desk monitoring system using Arduino and ultrasonic sensing, with a Python/Flask web interface.", skills: ["Arduino", "Sensors & Actuators", "Python", "Web Development"], sortOrder: 5 }),
    spec({ type: "COURSE", title: "CS50x — Introduction to Computer Science", organization: "Harvard University (online)", description: "Completed CS50x.", skills: [], sortOrder: 6 }),
    spec({ type: "TRAINING", title: "Python Programming Training", skills: ["Python"], sortOrder: 7 }),
  ];
  if (opts.includeChatHistory !== false) {
    items.push(
      chat({ type: "TRAINING", title: "Industrial Training — BEDO (Egyptian Company for Developing Education Technologies)", organization: "BEDO", location: "6th of October City, Egypt", startDate: new Date("2026-08-16"), endDate: new Date("2026-09-03"), description: "Practical summer industrial training (15 days / 120 h) for Faculty of Engineering, Cairo University – Credit Hour Programs.", bullets: ["R&D department: collected theory and equations for new rectifier and IGBT trainer manuals", "Transformer design in SolidWorks and transformer assembly", "Worked with DC/AC machine benches"], skills: ["CAD / 3D Design"], sortOrder: 8 }, "BEDO industrial training, Aug–Sep 2026"),
      chat({ type: "TRAINING", title: "Microcontroller Summer Training — NTI", organization: "National Telecommunication Institute (NTI)", description: "Microcontroller summer training using the Eta32 AVR development kit (ATmega32A, 16 MHz).", skills: ["Microcontrollers", "Proteus"], sortOrder: 9 }, "NTI training, summer 2026"),
      chat({ type: "PROJECT", title: "Reaction Duel Game (ATmega32)", organization: "NTI training graduation project", description: "Two-player reaction game with LCD, buttons, LEDs and buzzer on ATmega32A; simulated in Proteus 8.", skills: ["Microcontrollers", "Proteus"], sortOrder: 10 }, "NTI graduation project — confirm it was completed"),
      chat({ type: "PROJECT", title: "Electronic Combination Safe (ATmega32 FSM)", description: "Finite-state-machine safe with keypad, LCD, relay bolt and alarm; password stored in internal EEPROM with first-boot default and change-code flow; simulated in Proteus.", skills: ["Microcontrollers", "Proteus", "Digital Logic Design"], sortOrder: 11 }, "NTI second project — confirm it was completed"),
      chat({ type: "PROJECT", title: "Drinks Vending Machine — Microprocessor Course Project", organization: "Cairo University (team of 4)", ongoing: true, startDate: new Date("2026-09-15"), description: "Team project (4 members) for the microprocessor course: drinks vending machine. Features planned: fruit blending; drinks from fruit, coffee, milk, sugar and water; hot and cold modes.", skills: ["Microcontrollers"], sortOrder: 12 }, "in progress as of Oct 2026 — update your role and status"),
      chat({ type: "COURSE", title: "Self-directed STM32 / Embedded C Curriculum (36 days)", ongoing: true, description: "Structured STM32 and C embedded-systems curriculum with a public portfolio repository; early days covered pointers and Git/GitHub setup.", skills: ["STM32", "C", "Git"], sortOrder: 13 }, "started Aug 2026 — update progress"),
      chat({ type: "PROJECT", title: "CURT Embedded Software Pre-Interview Task (Formula Student)", organization: "Cairo University Racing Team", startDate: new Date("2026-08-15"), endDate: new Date("2026-08-27"), description: "Pre-interview task for the Embedded Software Developer role (Season 2027) after passing the filtration stage: a two-MCU system (state machine, serial link, LED/motor/temperature states) structured as MCAL/HAL/APP layers, simulated in Proteus, plus written design and SysTick datasheet answers.", skills: ["Microcontrollers", "Embedded C", "Communication Protocols", "Proteus"], sortOrder: 14 }, "CURT application, Aug 2026 — add the outcome"),
    );
  }
  const inserted = await db.insert(profileItems).values(items).returning();

  // Skills — pending until verified; levels reflect only what the records state.
  type SkillRow = typeof skills.$inferInsert;
  const sk = (name: string, category: string, level: SkillRow["level"], origin: SkillRow["origin"], notes?: string): SkillRow => ({ userId, name, category, level, origin, status: "PENDING", notes });
  const skillRows: SkillRow[] = [
    sk("Arduino", "HARDWARE", "DEMONSTRATED", "SPEC_SEED"), sk("Python", "LANGUAGE", "DEMONSTRATED", "SPEC_SEED"), sk("Web Development", "TOOL", "DEMONSTRATED", "SPEC_SEED", "Flask (Smart Desk Monitor)"),
    sk("CAD / 3D Design", "TOOL", "DEMONSTRATED", "SPEC_SEED", "Fusion 360 (ROV)"), sk("Robotics", "HARDWARE", "DEMONSTRATED", "SPEC_SEED"), sk("Leadership", "SOFT", "DEMONSTRATED", "SPEC_SEED"),
    sk("Sensors & Actuators", "HARDWARE", "DEMONSTRATED", "SPEC_SEED", "Ultrasonic sensing"),
  ];
  if (opts.includeChatHistory !== false) skillRows.push(
    sk("Microcontrollers", "HARDWARE", "DEMONSTRATED", "CHAT_HISTORY", "AVR ATmega32 (NTI)"), sk("Proteus", "TOOL", "DEMONSTRATED", "CHAT_HISTORY"),
    sk("STM32", "HARDWARE", "LEARNING", "CHAT_HISTORY"), sk("C", "LANGUAGE", "LEARNING", "CHAT_HISTORY", "Embedded C — set to DEMONSTRATED once you have a verified project"), sk("Git", "TOOL", "DEMONSTRATED", "CHAT_HISTORY"),
  );
  const insertedSkills = await db.insert(skills).values(skillRows).returning();
  for (const s of insertedSkills) for (const it of inserted.filter((i) => i.skills.includes(s.name))) await db.insert(skillEvidence).values({ skillId: s.id, itemId: it.id }).onConflictDoNothing();

  if (opts.includeChatHistory !== false) {
    const e3 = await db.query.opportunities.findFirst({ where: eq(opportunities.fingerprint, E3_FP) });
    await db.insert(applications).values({ userId, opportunityId: e3?.id ?? null, organization: "EPFL", position: "E3 Summer Research Internship 2027", link: "https://eee.epfl.ch", status: "INTERESTED", notes: "Imported from earlier conversations: you were preparing this application in Oct 2026, framed around a VLSI master's goal. The portal is now closed (results by mid-March 2027) — set the real status (Applied / Withdrawn).", requiredDocuments: [{ name: "CV", done: false }, { name: "Statement of purpose", done: false }, { name: "Transcript / GPA", done: false }, { name: "3 lab choices", done: false }] });
  }

  await db.insert(tasks).values([
    { userId, title: "Verify your profile and imported records", details: "Everything pre-filled is PENDING and excluded from CVs and scores until you verify it.", priority: "CRITICAL", source: "SYSTEM", estHours: 0.5 },
    { userId, title: "Decide on ETH SSRF 2027 (deadline 16 Dec 2026)", details: "Fully funded, verified official opportunity; eligibility checks pass on stated rules. Needs CV, official transcript, 1-page motivation letter.", priority: "CRITICAL", source: "SYSTEM", dueAt: new Date("2026-12-10T18:00:00Z"), estHours: 6, linkType: "OPPORTUNITY" },
  ]);

  if (opts.includeSamples !== false) await seedSamples(userId);
  return { skipped: false, items: inserted.length, skills: insertedSkills.length };
}

/** Fictional demo data — every title starts with [SAMPLE]. */
export async function seedSamples(_userId: string) {
  const sample: RawOpportunity[] = [
    { title: "[SAMPLE] Digital Design Verification Intern", organization: "Example Silicon Labs (fictional)", city: "Munich", country: "Germany", verification: "UNVERIFIED", status: "OPEN", externalId: "sample-1", deadline: new Date(Date.now() + 25 * 86_400_000), description: "FICTIONAL SAMPLE for demonstration — not a real posting.\nRequired qualifications: currently enrolled in a bachelor's or master's program in electrical or computer engineering; Verilog or SystemVerilog; digital logic design; Python or Tcl scripting; Linux. Preferred: UVM, FPGA experience. International students are welcome; visa support available. Paid internship, 6 months." },
    { title: "[SAMPLE] Embedded Firmware Intern", organization: "Example Mobility Systems (fictional)", city: "Cairo", country: "Egypt", verification: "UNVERIFIED", status: "OPEN", externalId: "sample-2", deadline: new Date(Date.now() + 40 * 86_400_000), description: "FICTIONAL SAMPLE for demonstration — not a real posting.\nRequirements: Embedded C, microcontrollers (STM32 or AVR), UART/SPI/I2C, Git. Nice to have: RTOS, CAN bus. Students in their third or fourth year of electrical/computer engineering. Paid, 3 months." },
    { title: "[SAMPLE] Graduate Research Fellowship — US citizens only", organization: "Example National Lab (fictional)", country: "United States", verification: "UNVERIFIED", status: "OPEN", externalId: "sample-3", deadline: new Date(Date.now() + 60 * 86_400_000), description: "FICTIONAL SAMPLE showing an ineligible case.\nApplicants must be U.S. citizens. Currently pursuing a master's or PhD degree. Minimum GPA of 3.5/4.0. Stipend provided." },
  ];
  for (const r of sample) {
    const row = normalize(r, null);
    await db.insert(opportunities).values({ ...row, isSample: true }).onConflictDoNothing();
  }
  // No sample courses/exams: they would distort real workload and crunch-period advice.
}

export async function deleteSamples(userId: string) {
  const { like } = await import("drizzle-orm");
  await db.delete(opportunities).where(eq(opportunities.isSample, true));
  await db.delete(academicEvents).where(like(academicEvents.title, "[SAMPLE]%"));
  await db.delete(courses).where(like(courses.name, "[SAMPLE]%"));
  void userId;
}

export { ETH_FP, E3_FP, ago };
