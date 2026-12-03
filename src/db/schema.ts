/**
 * AI Career Command Center — data model (Drizzle ORM / PostgreSQL)
 *
 * Integrity rule: every record that can feed a CV or an application carries a
 * verification status, so verified facts, imported-but-unverified facts,
 * AI suggestions and drafts are never mixed up.
 */
import {
  pgTable, pgEnum, text, integer, boolean, timestamp, jsonb, real, primaryKey, index, uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const created = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const updated = () =>
  timestamp("updated_at", { withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date());
const ts = (name: string) => timestamp(name, { withTimezone: true });
const strArr = (name: string) => text(name).array().notNull().default([]);

// ───────────────────────── Enums ─────────────────────────

/** VERIFIED may appear on CVs. PENDING = imported, awaiting confirmation. AI_SUGGESTED never used until approved. */
export const verificationStatus = pgEnum("verification_status", ["VERIFIED", "PENDING", "AI_SUGGESTED", "REJECTED"]);
export const recordOrigin = pgEnum("record_origin", ["SPEC_SEED", "CHAT_HISTORY", "USER", "AI", "GITHUB", "SAMPLE"]);
export const itemType = pgEnum("item_type", [
  "EDUCATION", "PROJECT", "EXPERIENCE", "INTERNSHIP", "RESEARCH", "PUBLICATION", "COMPETITION", "LEADERSHIP",
  "CERTIFICATION", "COURSE", "AWARD", "TRAINING", "EXTRACURRICULAR", "VOLUNTEERING",
]);
export const skillLevel = pgEnum("skill_level", ["DEMONSTRATED", "LEARNING", "NOT_ACQUIRED"]);
export const oppCategory = pgEnum("opportunity_category", [
  "INTERNSHIP", "RESEARCH_INTERNSHIP", "SUMMER_RESEARCH", "VISITING_STUDENT", "SCHOLARSHIP", "MASTERS_SCHOLARSHIP",
  "MASTERS_PROGRAM", "ASSISTANTSHIP", "FELLOWSHIP", "COMPETITION", "TRAINING_PROGRAM", "OTHER",
]);
export const oppStatus = pgEnum("opportunity_status", ["OPEN", "UPCOMING", "CLOSED", "UNCLEAR", "EXPIRED"]);
export const fundingType = pgEnum("funding_type", ["FULLY_FUNDED", "PARTIALLY_FUNDED", "PAID", "UNFUNDED", "UNKNOWN"]);
export const verificationLevel = pgEnum("verification_level", ["OFFICIAL", "SOURCE_LISTED", "UNVERIFIED"]);
export const eligibilityVerdict = pgEnum("eligibility_verdict", ["ELIGIBLE", "LIKELY_ELIGIBLE", "UNCONFIRMED", "INELIGIBLE"]);
export const sourceType = pgEnum("source_type", [
  "GREENHOUSE", "LEVER", "SMARTRECRUITERS", "RSS", "PAGE_WATCH", "CLAUDE_WEB_SEARCH",
]);
export const jobStatus = pgEnum("job_status", ["QUEUED", "RUNNING", "SUCCEEDED", "FAILED", "DEAD"]);
export const applicationStatus = pgEnum("application_status", [
  "INTERESTED", "PREPARING", "READY_TO_APPLY", "APPLIED", "ASSESSMENT", "INTERVIEW", "ACCEPTED", "REJECTED", "WITHDRAWN",
]);
export const cvTrack = pgEnum("cv_track", [
  "MASTER", "DIGITAL_IC", "EMBEDDED", "SEMICONDUCTOR", "HARDWARE", "RESEARCH_GRAD", "TAILORED",
]);
export const draftStatus = pgEnum("draft_status", ["DRAFT", "APPROVED", "ARCHIVED"]);
export const taskPriority = pgEnum("task_priority", ["CRITICAL", "IMPORTANT", "OPTIONAL"]);
export const taskStatus = pgEnum("task_status", ["TODO", "IN_PROGRESS", "DONE", "DROPPED"]);
export const changeStatus = pgEnum("change_status", ["PENDING", "APPROVED", "REJECTED"]);

// ───────────────────────── Identity ─────────────────────────

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name"),
  createdAt: created(),
  updatedAt: updated(),
});

export const settings = pgTable("settings", {
  id: id(),
  userId: text("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  scanFrequencyHours: integer("scan_frequency_hours").notNull().default(24),
  emailNotifications: boolean("email_notifications").notNull().default(false),
  notificationEmail: text("notification_email"),
  weeklyStudyHours: integer("weekly_study_hours").notNull().default(35),
  weeklyCareerHours: integer("weekly_career_hours").notNull().default(8),
  deadlineReminderDays: integer("deadline_reminder_days").array().notNull().default([14, 7, 3, 1]),
  targetGpa: real("target_gpa").notNull().default(3.5),
  minScoreToNotify: integer("min_score_to_notify").notNull().default(60),
  priorityOrganizations: strArr("priority_organizations"),
  calendarToken: text("calendar_token").notNull().unique().$defaultFn(() => crypto.randomUUID().replace(/-/g, "")),
  llmEnabled: boolean("llm_enabled").notNull().default(true),
  updatedAt: updated(),
});

// ───────────────────────── Profile & Master CV ─────────────────────────

export const profiles = pgTable("profiles", {
  id: id(),
  userId: text("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  fullName: text("full_name"),
  headline: text("headline"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  githubUsername: text("github_username"),
  linkedinUrl: text("linkedin_url"),
  university: text("university"),
  faculty: text("faculty"),
  major: text("major"),
  academicYear: text("academic_year"),
  expectedGraduation: integer("expected_graduation"),
  gpa: real("gpa"),
  gpaScale: real("gpa_scale").notNull().default(4),
  creditHours: integer("credit_hours"),
  nationality: text("nationality"),
  location: text("location"),
  interests: strArr("interests"),
  objectives: strArr("objectives"),
  summary: text("summary"),
  verification: verificationStatus("verification").notNull().default("PENDING"),
  updatedAt: updated(),
});

/** One entry of the Master CV. */
export const profileItems = pgTable("profile_items", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: itemType("type").notNull(),
  title: text("title").notNull(),
  organization: text("organization"),
  role: text("role"),
  location: text("location"),
  startDate: ts("start_date"),
  endDate: ts("end_date"),
  ongoing: boolean("ongoing").notNull().default(false),
  description: text("description"),
  bullets: strArr("bullets"),
  skills: strArr("skills"),
  links: strArr("links"),
  /** measurable results confirmed by the user — never invented */
  metrics: strArr("metrics"),
  status: verificationStatus("status").notNull().default("PENDING"),
  origin: recordOrigin("origin").notNull().default("USER"),
  originNote: text("origin_note"),
  analysis: jsonb("analysis"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("profile_items_user_type").on(t.userId, t.type)]);

export const skills = pgTable("skills", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category").notNull(), // HDL, LANGUAGE, TOOL, HARDWARE, CONCEPT, SOFT
  level: skillLevel("level").notNull(),
  status: verificationStatus("status").notNull().default("PENDING"),
  origin: recordOrigin("origin").notNull().default("USER"),
  notes: text("notes"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [uniqueIndex("skills_user_name").on(t.userId, t.name)]);

export const skillEvidence = pgTable("skill_evidence", {
  skillId: text("skill_id").notNull().references(() => skills.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull().references(() => profileItems.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.skillId, t.itemId] })]);

export const referees = pgTable("referees", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  title: text("title"),
  organization: text("organization"),
  email: text("email"),
  relationship: text("relationship"),
  strength: text("strength"),
  notes: text("notes"),
  lastContact: ts("last_contact"),
  createdAt: created(),
});

export const languageTests = pgTable("language_tests", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  test: text("test").notNull(),
  status: text("status").notNull(), // PLANNED | BOOKED | TAKEN
  score: text("score"),
  date: ts("date"),
  expiresAt: ts("expires_at"),
  notes: text("notes"),
});

// ───────────────────────── Activity tracking & approvals ─────────────────────────

export const activities = pgTable("activities", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  details: text("details"),
  occurredAt: ts("occurred_at").defaultNow().notNull(),
  links: strArr("links"),
  origin: recordOrigin("origin").notNull().default("USER"),
  analysis: jsonb("analysis"),
  analyzedAt: ts("analyzed_at"),
  createdAt: created(),
});

/** A change to the official profile that waits for the user's approval. */
export const proposedChanges = pgTable("proposed_changes", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  activityId: text("activity_id").references(() => activities.id, { onDelete: "set null" }),
  target: text("target").notNull(), // PROFILE_ITEM | SKILL | PROFILE
  action: text("action").notNull(), // CREATE | UPDATE
  targetId: text("target_id"),
  payload: jsonb("payload").notNull(),
  rationale: text("rationale").notNull(),
  origin: recordOrigin("origin").notNull(),
  status: changeStatus("status").notNull().default("PENDING"),
  createdAt: created(),
  decidedAt: ts("decided_at"),
});

// ───────────────────────── Opportunity intelligence ─────────────────────────

export const sources = pgTable("sources", {
  id: id(),
  name: text("name").notNull(),
  type: sourceType("type").notNull(),
  organization: text("organization"),
  url: text("url").notNull(),
  config: jsonb("config"),
  official: boolean("official").notNull().default(true),
  enabled: boolean("enabled").notNull().default(true),
  frequencyHours: integer("frequency_hours").notNull().default(24),
  lastRunAt: ts("last_run_at"),
  lastSuccessAt: ts("last_success_at"),
  lastStatus: text("last_status"),
  lastError: text("last_error"),
  failureCount: integer("failure_count").notNull().default(0),
  pageHash: text("page_hash"),
  notes: text("notes"),
  createdAt: created(),
});

export const opportunities = pgTable("opportunities", {
  id: id(),
  fingerprint: text("fingerprint").notNull().unique(),
  externalId: text("external_id"),
  title: text("title").notNull(),
  organization: text("organization").notNull(),
  category: oppCategory("category").notNull().default("OTHER"),
  fields: strArr("fields"),
  country: text("country"),
  city: text("city"),
  remote: boolean("remote").notNull().default(false),
  description: text("description"),
  requirementsText: text("requirements_text"),
  requiredSkills: strArr("required_skills"),
  preferredSkills: strArr("preferred_skills"),
  /** structured eligibility rules, each with status + evidence quote */
  eligibility: jsonb("eligibility"),
  funding: fundingType("funding").notNull().default("UNKNOWN"),
  benefits: strArr("benefits"),
  deadline: ts("deadline"),
  deadlineText: text("deadline_text"),
  opensAt: ts("opens_at"),
  duration: text("duration"),
  status: oppStatus("status").notNull().default("UNCLEAR"),
  officialUrl: text("official_url"),
  sourceUrl: text("source_url"),
  sourceId: text("source_id").references(() => sources.id, { onDelete: "set null" }),
  verification: verificationLevel("verification").notNull().default("UNVERIFIED"),
  contentHash: text("content_hash"),
  discoveredAt: ts("discovered_at").defaultNow().notNull(),
  lastSeenAt: ts("last_seen_at").defaultNow().notNull(),
  lastVerifiedAt: ts("last_verified_at"),
  lastChangedAt: ts("last_changed_at"),
  isSample: boolean("is_sample").notNull().default(false),
  manual: boolean("manual").notNull().default(false),
  eligibilityVerdict: eligibilityVerdict("eligibility_verdict").notNull().default("UNCONFIRMED"),
  score: integer("score").notNull().default(0),
  scoreBreakdown: jsonb("score_breakdown"),
  explanation: jsonb("explanation"),
  scoredAt: ts("scored_at"),
}, (t) => [index("opp_status_score").on(t.status, t.score)]);

export const opportunitySnapshots = pgTable("opportunity_snapshots", {
  id: id(),
  opportunityId: text("opportunity_id").notNull().references(() => opportunities.id, { onDelete: "cascade" }),
  changeType: text("change_type").notNull(),
  changedFields: strArr("changed_fields"),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: created(),
});

export const userOpportunities = pgTable("user_opportunities", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  opportunityId: text("opportunity_id").notNull().references(() => opportunities.id, { onDelete: "cascade" }),
  saved: boolean("saved").notNull().default(false),
  dismissed: boolean("dismissed").notNull().default(false),
  seen: boolean("seen").notNull().default(false),
  note: text("note"),
}, (t) => [primaryKey({ columns: [t.userId, t.opportunityId] })]);

// ───────────────────────── Jobs, logs ─────────────────────────

export const jobRuns = pgTable("job_runs", {
  id: id(),
  type: text("type").notNull(),
  sourceId: text("source_id").references(() => sources.id, { onDelete: "set null" }),
  payload: jsonb("payload"),
  status: jobStatus("status").notNull().default("QUEUED"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  runAfter: ts("run_after").defaultNow().notNull(),
  startedAt: ts("started_at"),
  finishedAt: ts("finished_at"),
  lockedBy: text("locked_by"),
  log: strArr("log"),
  error: text("error"),
  stats: jsonb("stats"),
  createdAt: created(),
}, (t) => [index("job_status_run_after").on(t.status, t.runAfter)]);

export const appLogs = pgTable("app_logs", {
  id: id(),
  level: text("level").notNull(),
  scope: text("scope").notNull(),
  message: text("message").notNull(),
  meta: jsonb("meta"),
  createdAt: created(),
}, (t) => [index("app_logs_created").on(t.createdAt)]);

// ───────────────────────── CVs & documents ─────────────────────────

export const cvVersions = pgTable("cv_versions", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  track: cvTrack("track").notNull(),
  opportunityId: text("opportunity_id").references(() => opportunities.id, { onDelete: "set null" }),
  parentId: text("parent_id"),
  version: integer("version").notNull().default(1),
  /** structured CV; every bullet carries its source item id */
  content: jsonb("content").notNull(),
  changes: jsonb("changes"),
  keywords: jsonb("keywords"),
  integrity: jsonb("integrity"),
  generator: text("generator").notNull(),
  status: draftStatus("status").notNull().default("DRAFT"),
  createdAt: created(),
  approvedAt: ts("approved_at"),
});

export const applications = pgTable("applications", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  opportunityId: text("opportunity_id").references(() => opportunities.id, { onDelete: "set null" }),
  kind: text("kind").notNull().default("APPLICATION"), // APPLICATION | LAB_OUTREACH
  organization: text("organization").notNull(),
  position: text("position").notNull(),
  link: text("link"),
  deadline: ts("deadline"),
  requiredDocuments: jsonb("required_documents").$type<{ name: string; done: boolean }[]>(),
  cvVersionId: text("cv_version_id").references(() => cvVersions.id, { onDelete: "set null" }),
  coverLetterId: text("cover_letter_id"),
  appliedAt: ts("applied_at"),
  status: applicationStatus("status").notNull().default("INTERESTED"),
  interviewDates: timestamp("interview_dates", { withTimezone: true }).array().notNull().default([]),
  followUpAt: ts("follow_up_at"),
  result: text("result"),
  feedback: text("feedback"),
  feedbackConfirmed: boolean("feedback_confirmed").notNull().default(false),
  lessons: text("lessons"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  notes: text("notes"),
  createdAt: created(),
  updatedAt: updated(),
});

export const appDocuments = pgTable("app_documents", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  applicationId: text("application_id").references(() => applications.id, { onDelete: "set null" }),
  opportunityId: text("opportunity_id").references(() => opportunities.id, { onDelete: "set null" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  sourceItemIds: strArr("source_item_ids"),
  generator: text("generator").notNull(),
  status: draftStatus("status").notNull().default("DRAFT"),
  createdAt: created(),
  updatedAt: updated(),
});

// ───────────────────────── Career intelligence ─────────────────────────

export const readinessSnapshots = pgTable("readiness_snapshots", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  score: integer("score").notNull(),
  breakdown: jsonb("breakdown").notNull(),
  createdAt: created(),
}, (t) => [index("readiness_user_cat").on(t.userId, t.category, t.createdAt)]);

export const skillGaps = pgTable("skill_gaps", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  title: text("title").notNull(),
  priorityScore: integer("priority_score").notNull().default(0),
  priorityBreakdown: jsonb("priority_breakdown"),
  progress: integer("progress").notNull().default(0),
  criteriaDone: strArr("criteria_done"),
  projectsDone: strArr("projects_done"),
  status: taskStatus("status").notNull().default("TODO"),
  startedAt: ts("started_at"),
  completedAt: ts("completed_at"),
  updatedAt: updated(),
}, (t) => [uniqueIndex("skill_gaps_user_key").on(t.userId, t.key)]);

// ───────────────────────── Academic planner & tasks ─────────────────────────

export const courses = pgTable("courses", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  code: text("code"),
  name: text("name").notNull(),
  creditHours: integer("credit_hours").notNull().default(3),
  semester: text("semester").notNull(),
  targetGrade: text("target_grade"),
  currentMark: real("current_mark"),
  finalGrade: text("final_grade"),
  difficulty: integer("difficulty").notNull().default(3),
  weeklyHours: integer("weekly_hours").notNull().default(6),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
});

export const academicEvents = pgTable("academic_events", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: text("course_id").references(() => courses.id, { onDelete: "set null" }),
  kind: text("kind").notNull(), // EXAM | MIDTERM | ASSIGNMENT | PROJECT | QUIZ | STUDY_BLOCK | EXTRACURRICULAR
  title: text("title").notNull(),
  dueAt: ts("due_at").notNull(),
  hours: real("hours").notNull().default(2),
  weight: real("weight"),
  done: boolean("done").notNull().default(false),
  createdAt: created(),
});

export const tasks = pgTable("tasks", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  details: text("details"),
  priority: taskPriority("priority").notNull().default("IMPORTANT"),
  status: taskStatus("status").notNull().default("TODO"),
  source: text("source").notNull().default("USER"),
  dueAt: ts("due_at"),
  estHours: real("est_hours"),
  linkType: text("link_type"),
  linkId: text("link_id"),
  createdAt: created(),
  completedAt: ts("completed_at"),
});

// ───────────────────────── Notifications, reports, advisor ─────────────────────────

export const notifications = pgTable("notifications", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  link: text("link"),
  dedupeKey: text("dedupe_key").unique(),
  read: boolean("read").notNull().default(false),
  emailedAt: ts("emailed_at"),
  createdAt: created(),
});

export const reports = pgTable("reports", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // WEEKLY | MONTHLY
  periodStart: ts("period_start").notNull(),
  periodEnd: ts("period_end").notNull(),
  data: jsonb("data").notNull(),
  markdown: text("markdown").notNull(),
  createdAt: created(),
});

export const conversations = pgTable("conversations", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  createdAt: created(),
  updatedAt: updated(),
});

export const chatMessages = pgTable("chat_messages", {
  id: id(),
  conversationId: text("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  meta: jsonb("meta"),
  createdAt: created(),
});

// ───────────────────────── Relations (for relational queries) ─────────────────────────

export const skillsRelations = relations(skills, ({ many }) => ({ evidence: many(skillEvidence) }));
export const skillEvidenceRelations = relations(skillEvidence, ({ one }) => ({
  skill: one(skills, { fields: [skillEvidence.skillId], references: [skills.id] }),
  item: one(profileItems, { fields: [skillEvidence.itemId], references: [profileItems.id] }),
}));
export const profileItemsRelations = relations(profileItems, ({ many }) => ({ skillEvidence: many(skillEvidence) }));
export const opportunitiesRelations = relations(opportunities, ({ one, many }) => ({
  source: one(sources, { fields: [opportunities.sourceId], references: [sources.id] }),
  snapshots: many(opportunitySnapshots),
}));
export const snapshotsRelations = relations(opportunitySnapshots, ({ one }) => ({
  opportunity: one(opportunities, { fields: [opportunitySnapshots.opportunityId], references: [opportunities.id] }),
}));
export const applicationsRelations = relations(applications, ({ one, many }) => ({
  opportunity: one(opportunities, { fields: [applications.opportunityId], references: [opportunities.id] }),
  cvVersion: one(cvVersions, { fields: [applications.cvVersionId], references: [cvVersions.id] }),
  documents: many(appDocuments),
}));
export const appDocumentsRelations = relations(appDocuments, ({ one }) => ({
  application: one(applications, { fields: [appDocuments.applicationId], references: [applications.id] }),
}));
export const academicEventsRelations = relations(academicEvents, ({ one }) => ({
  course: one(courses, { fields: [academicEvents.courseId], references: [courses.id] }),
}));
export const conversationsRelations = relations(conversations, ({ many }) => ({ messages: many(chatMessages) }));
export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  conversation: one(conversations, { fields: [chatMessages.conversationId], references: [conversations.id] }),
}));

export type ProfileItem = typeof profileItems.$inferSelect;
export type Skill = typeof skills.$inferSelect;
export type Opportunity = typeof opportunities.$inferSelect;
export type NewOpportunity = typeof opportunities.$inferInsert;
export type Profile = typeof profiles.$inferSelect;
export type Source = typeof sources.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type AcademicEvent = typeof academicEvents.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type CvVersion = typeof cvVersions.$inferSelect;
export type SkillGapRow = typeof skillGaps.$inferSelect;
