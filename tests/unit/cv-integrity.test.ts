import { describe, expect, it } from "vitest";
import { buildMasterCv } from "@/lib/cv/model";
import { checkIntegrity, tailorCv } from "@/lib/cv/tailor";
import { guardBullets } from "@/lib/activity";
import { cvToDocx, cvToPdf } from "@/lib/cv/export";
import type { ProfileBundle } from "@/lib/profile";
import type { ProfileItem } from "@/db/schema";

const item = (p: Partial<ProfileItem>): ProfileItem => ({
  id: crypto.randomUUID(), userId: "u", type: "PROJECT", title: "T", organization: null, role: null, location: null, startDate: null, endDate: null, ongoing: false,
  description: null, bullets: [], skills: [], links: [], metrics: [], status: "VERIFIED", origin: "USER", originNote: null, analysis: null, sortOrder: 0, createdAt: new Date(), updatedAt: new Date(), ...p,
});

function bundle(items: ProfileItem[]): ProfileBundle {
  return {
    userId: "u", items, verifiedItems: items.filter((i) => i.status === "VERIFIED"), skills: [], settings: null, languageTests: [], referees: [],
    profile: { id: "p", userId: "u", fullName: "Test Student", headline: null, email: "t@example.com", phone: null, website: null, githubUsername: null, linkedinUrl: null, university: "Cairo University", faculty: "Faculty of Engineering", major: "Computer and Communications Engineering", academicYear: "Third year", expectedGraduation: 2029, gpa: 3.22, gpaScale: 4, creditHours: 60, nationality: "Egyptian", location: "Egypt", interests: ["Digital IC Design"], objectives: [], summary: null, verification: "VERIFIED", updatedAt: new Date() },
  };
}

describe("CV integrity", () => {
  const uart = item({ title: "UART in Verilog", bullets: ["Wrote a UART TX in Verilog", "Verified at 115200 baud with a self-checking testbench"], skills: ["Verilog", "Design Verification"], links: ["https://github.com/x/uart"] });
  const robot = item({ type: "COMPETITION", title: "VEX robotics", description: "Robot design lead", skills: ["Robotics"] });
  const pending = item({ title: "Unverified thing", status: "PENDING", skills: ["FPGA"] });

  it("master CV contains only verified records", () => {
    const cv = buildMasterCv(bundle([uart, robot, pending]));
    const titles = cv.sections.flatMap((s) => s.entries.map((e) => e.title));
    expect(titles).toContain("UART in Verilog");
    expect(titles).not.toContain("Unverified thing");
    expect(cv.skills.flatMap((g) => g.demonstrated)).not.toContain("FPGA");
  });

  it("tailoring puts the most relevant project first and never claims missing skills", async () => {
    const b = bundle([robot, uart]);
    const r = await tailorCv(b, { kind: "track", track: "DIGITAL_IC" }, { useLLM: false });
    expect(r.cv.sections[0].entries[0].title).toBe("UART in Verilog");
    expect(r.keywords.notClaimed).toContain("FPGA");
    expect(r.cv.skills.flatMap((g) => g.demonstrated)).not.toContain("FPGA");
    expect(r.integrity.ok).toBe(true);
    expect(r.changes.length).toBeGreaterThan(0);
  });

  it("flags invented numbers and unverified skill claims", () => {
    const b = bundle([uart]);
    const cv = buildMasterCv(b);
    cv.sections[0].entries[0].bullets.push({ text: "Improved throughput by 40%", sourceItemId: uart.id, origin: "REWRITTEN" });
    cv.skills.push({ group: "X", demonstrated: ["UVM"], learning: [] });
    const rep = checkIntegrity(cv, b);
    expect(rep.ok).toBe(false);
    expect(rep.issues.join(" ")).toMatch(/40/);
    expect(rep.issues.join(" ")).toMatch(/UVM/);
  });

  it("guardBullets drops AI bullets with new numbers or skills", () => {
    const src = "Built a UART in Verilog at 115200 baud";
    expect(guardBullets(["Designed a UART in Verilog operating at 115200 baud", "Cut latency by 30%", "Implemented UVM testbench"], src)).toEqual(["Designed a UART in Verilog operating at 115200 baud"]);
  });

  it("exports valid PDF and DOCX", async () => {
    const cv = buildMasterCv(bundle([uart, robot]));
    const pdf = await cvToPdf(cv);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    const docx = await cvToDocx(cv);
    expect(docx.subarray(0, 2).toString()).toBe("PK");
  });
});
