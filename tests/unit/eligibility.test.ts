import { describe, expect, it } from "vitest";
import { evaluateEligibility, extractEligibility, type CandidateFacts } from "@/lib/opportunities/eligibility";

const me: CandidateFacts = { nationality: "Egyptian", degreeLevel: "BACHELORS", studyYear: 3, expectedGraduation: 2029, gpa: 3.22, gpaScale: 4, major: "Computer and Communications Engineering", country: "Egypt", englishTest: null };
const run = (text: string) => evaluateEligibility(extractEligibility(text), me, "Germany");

describe("eligibility extraction & evaluation", () => {
  it("never assumes nationality eligibility when the text is silent", () => {
    const r = run("Digital design intern. Currently enrolled in a bachelor's or master's program in electrical engineering. Verilog required.");
    const nat = r.rules.find((x) => x.key === "nationality")!;
    expect(nat.status).toBe("UNKNOWN");
    expect(nat.confidence).toBe("UNCONFIRMED");
    expect(r.verdict).not.toBe("ELIGIBLE");
  });

  it("flags citizenship restrictions as ineligible with the quoted evidence", () => {
    const r = run("Applicants must be U.S. citizens. Stipend provided.");
    expect(r.verdict).toBe("INELIGIBLE");
    const nat = r.rules.find((x) => x.key === "nationality")!;
    expect(nat.status).toBe("FAIL");
    expect(nat.evidence).toMatch(/U\.S\. citizens/);
  });

  it("accepts programs open to international students", () => {
    const r = run("The program is open to international students. Currently enrolled in a bachelor's program in electrical engineering.");
    expect(r.rules.find((x) => x.key === "nationality")!.status).toBe("PASS");
    expect(r.rules.find((x) => x.key === "degreeLevel")!.status).toBe("PASS");
  });

  it("does not mistake 'bachelor's or master's' for graduate-only", () => {
    const r = run("Requirements: currently enrolled in a bachelor's or master's program in electrical or computer engineering.");
    expect(r.rules.find((x) => x.key === "degreeLevel")!.status).toBe("PASS");
  });

  it("rejects PhD-only and graduate-only roles for an undergraduate", () => {
    expect(run("PhD students only. Research in VLSI.").verdict).toBe("INELIGIBLE");
    expect(run("Currently pursuing a master's degree in EE.").verdict).toBe("INELIGIBLE");
  });

  it("checks minimum GPA against the profile (scale-aware)", () => {
    expect(run("Minimum GPA of 3.5/4.0 required.").rules.find((x) => x.key === "gpa")!.status).toBe("FAIL");
    expect(run("Minimum GPA of 3.0/4.0 required.").rules.find((x) => x.key === "gpa")!.status).toBe("PASS");
  });

  it("evaluates graduation windows", () => {
    expect(run("Expected graduation in 2028 or later.").rules.find((x) => x.key === "graduation")!.status).toBe("PASS");
    expect(run("Must graduate between 2026 and 2027.").rules.find((x) => x.key === "graduation")!.status).toBe("FAIL");
  });

  it("treats 'no sponsorship' work-authorization rules abroad as a blocker", () => {
    const r = run("Candidates must be legally authorized to work in the United States. We will not provide visa sponsorship.");
    expect(r.rules.find((x) => x.key === "workAuth")!.status).toBe("FAIL");
  });

  it("warns (not fails) on export-control language", () => {
    const r = run("Due to U.S. Export Control laws, citizenship information will be required.");
    expect(r.rules.find((x) => x.key === "exportControl")!.status).toBe("WARN");
  });

  it("explicit official rules override text extraction", () => {
    const rules = extractEligibility("Applicants must be U.S. citizens.", [{ key: "nationality", label: "Nationality", requirement: "Open", confidence: "CONFIRMED", params: { restricted: false } }]);
    expect(evaluateEligibility(rules, me).rules.find((x) => x.key === "nationality")!.status).toBe("PASS");
  });
});
