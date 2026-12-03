import { describe, expect, it } from "vitest";
import { classifyCategory, detectFunding, extractDeadline, normalize } from "@/lib/opportunities/normalize";
import { opportunityFingerprint } from "@/lib/text";
import { extractSkills } from "@/lib/taxonomy";
import { parseRobots, robotsAllows } from "@/lib/opportunities/http";

describe("normalization", () => {
  it("classifies categories", () => {
    expect(classifyCategory("Design Verification Engineer, Intern")).toBe("INTERNSHIP");
    expect(classifyCategory("Summer Undergraduate Research Fellowship")).toBe("SUMMER_RESEARCH");
    expect(classifyCategory("Erasmus Mundus Joint Master scholarship in nanoelectronics")).toBe("MASTERS_SCHOLARSHIP");
  });

  it("extracts explicit deadlines only", () => {
    expect(extractDeadline("Applications close March 1, 2027 at noon.")?.date.toISOString().slice(0, 10)).toBe("2027-03-01");
    expect(extractDeadline("Deadline: 15 January 2027")?.date.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(extractDeadline("We review applications on a rolling basis.")).toBeNull();
  });

  it("detects funding and benefits", () => {
    expect(detectFunding("This is a fully funded program; travel costs are covered and a monthly stipend is paid.").funding).toBe("FULLY_FUNDED");
    expect(detectFunding("Compensation: $50/hr - $70/hr").funding).toBe("PAID");
    expect(detectFunding("This internship is unpaid.").funding).toBe("UNFUNDED");
    expect(detectFunding("Nothing about money").funding).toBe("UNKNOWN");
  });

  it("extracts canonical skills", () => {
    const s = extractSkills("Experience with SystemVerilog/UVM, FPGA (Vivado), Python and Linux. Knowledge of RISC-V pipelines.");
    expect(s).toEqual(expect.arrayContaining(["SystemVerilog", "UVM", "FPGA", "Python", "Linux", "Computer Architecture"]));
  });

  it("fingerprints dedupe the same posting and separate different ones", () => {
    expect(opportunityFingerprint("Intel", "Digital Design Intern", "Munich, Germany")).toBe(opportunityFingerprint("Intel ", "Digital  Design Intern", "Munich, Germany"));
    expect(opportunityFingerprint("Intel", "Digital Design Intern", "Munich")).not.toBe(opportunityFingerprint("Intel", "Analog Design Intern", "Munich"));
  });

  it("past deadlines become CLOSED; required vs preferred skills are split", () => {
    const row = normalize({ title: "RTL Intern", organization: "X", description: "Required qualifications: Verilog, digital logic.\nPreferred qualifications: UVM.\nDeadline: January 5, 2020", verification: "OFFICIAL", externalId: "1" });
    expect(row.status).toBe("CLOSED");
    expect(row.requiredSkills).toContain("Verilog");
    expect(row.preferredSkills).toContain("UVM");
    expect(row.requiredSkills).not.toContain("UVM");
  });
});

describe("robots.txt", () => {
  it("respects disallow and longest-match allow", () => {
    const r = parseRobots("User-agent: *\nDisallow: /private\nAllow: /private/public\n\nUser-agent: OtherBot\nDisallow: /");
    expect(robotsAllows(r, "/jobs")).toBe(true);
    expect(robotsAllows(r, "/private/x")).toBe(false);
    expect(robotsAllows(r, "/private/public/page")).toBe(true);
  });
});
