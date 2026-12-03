export type Verification = "OFFICIAL" | "SOURCE_LISTED" | "UNVERIFIED";

/** What a source adapter returns before normalisation. */
export interface RawOpportunity {
  externalId?: string;
  title: string;
  organization: string;
  officialUrl?: string;
  sourceUrl?: string;
  location?: string;
  country?: string;
  city?: string;
  remote?: boolean;
  description?: string; // plain text
  postedAt?: Date;
  deadline?: Date;
  deadlineText?: string;
  opensAt?: Date;
  category?: string;
  funding?: "FULLY_FUNDED" | "PARTIALLY_FUNDED" | "PAID" | "UNFUNDED" | "UNKNOWN";
  benefits?: string[];
  duration?: string;
  status?: "OPEN" | "UPCOMING" | "CLOSED" | "UNCLEAR";
  verification: Verification;
  /** pre-structured eligibility rules (from official text, manual entry or LLM extraction) */
  eligibility?: EligibilityRule[];
}

export type RuleStatus = "PASS" | "FAIL" | "UNKNOWN" | "WARN";

export interface EligibilityRule {
  key: "nationality" | "workAuth" | "degreeLevel" | "studyYear" | "graduation" | "gpa" | "enrollment" | "language" | "field" | "exportControl" | "other";
  label: string;
  /** what the opportunity requires, in words */
  requirement: string;
  /** quote from the source that supports the requirement (null when inferred/absent) */
  evidence?: string | null;
  /** CONFIRMED = read from the source text; UNCONFIRMED = not stated / inferred */
  confidence: "CONFIRMED" | "UNCONFIRMED";
  /** machine-checkable parameters */
  params?: Record<string, unknown>;
}

export interface EvaluatedRule extends EligibilityRule {
  status: RuleStatus;
  detail: string;
}

export interface SourceScanResult {
  items: RawOpportunity[];
  /** true when the adapter returned the full current list (enables "removed from board" detection) */
  complete: boolean;
  log: string[];
  pageChanged?: boolean;
  pageHash?: string;
}
