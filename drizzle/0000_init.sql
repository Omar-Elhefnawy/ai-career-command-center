CREATE TYPE "public"."application_status" AS ENUM('INTERESTED', 'PREPARING', 'READY_TO_APPLY', 'APPLIED', 'ASSESSMENT', 'INTERVIEW', 'ACCEPTED', 'REJECTED', 'WITHDRAWN');--> statement-breakpoint
CREATE TYPE "public"."change_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."cv_track" AS ENUM('MASTER', 'DIGITAL_IC', 'EMBEDDED', 'SEMICONDUCTOR', 'HARDWARE', 'RESEARCH_GRAD', 'TAILORED');--> statement-breakpoint
CREATE TYPE "public"."draft_status" AS ENUM('DRAFT', 'APPROVED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."eligibility_verdict" AS ENUM('ELIGIBLE', 'LIKELY_ELIGIBLE', 'UNCONFIRMED', 'INELIGIBLE');--> statement-breakpoint
CREATE TYPE "public"."funding_type" AS ENUM('FULLY_FUNDED', 'PARTIALLY_FUNDED', 'PAID', 'UNFUNDED', 'UNKNOWN');--> statement-breakpoint
CREATE TYPE "public"."item_type" AS ENUM('EDUCATION', 'PROJECT', 'EXPERIENCE', 'INTERNSHIP', 'RESEARCH', 'PUBLICATION', 'COMPETITION', 'LEADERSHIP', 'CERTIFICATION', 'COURSE', 'AWARD', 'TRAINING', 'EXTRACURRICULAR', 'VOLUNTEERING');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'DEAD');--> statement-breakpoint
CREATE TYPE "public"."opportunity_category" AS ENUM('INTERNSHIP', 'RESEARCH_INTERNSHIP', 'SUMMER_RESEARCH', 'VISITING_STUDENT', 'SCHOLARSHIP', 'MASTERS_SCHOLARSHIP', 'MASTERS_PROGRAM', 'ASSISTANTSHIP', 'FELLOWSHIP', 'COMPETITION', 'TRAINING_PROGRAM', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."opportunity_status" AS ENUM('OPEN', 'UPCOMING', 'CLOSED', 'UNCLEAR', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."record_origin" AS ENUM('SPEC_SEED', 'CHAT_HISTORY', 'USER', 'AI', 'GITHUB', 'SAMPLE');--> statement-breakpoint
CREATE TYPE "public"."skill_level" AS ENUM('DEMONSTRATED', 'LEARNING', 'NOT_ACQUIRED');--> statement-breakpoint
CREATE TYPE "public"."source_type" AS ENUM('GREENHOUSE', 'LEVER', 'SMARTRECRUITERS', 'RSS', 'PAGE_WATCH', 'CLAUDE_WEB_SEARCH');--> statement-breakpoint
CREATE TYPE "public"."task_priority" AS ENUM('CRITICAL', 'IMPORTANT', 'OPTIONAL');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('TODO', 'IN_PROGRESS', 'DONE', 'DROPPED');--> statement-breakpoint
CREATE TYPE "public"."verification_level" AS ENUM('OFFICIAL', 'SOURCE_LISTED', 'UNVERIFIED');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('VERIFIED', 'PENDING', 'AI_SUGGESTED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "academic_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"course_id" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"hours" real DEFAULT 2 NOT NULL,
	"weight" real,
	"done" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "activities" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"links" text[] DEFAULT '{}' NOT NULL,
	"origin" "record_origin" DEFAULT 'USER' NOT NULL,
	"analysis" jsonb,
	"analyzed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"application_id" text,
	"opportunity_id" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"source_item_ids" text[] DEFAULT '{}' NOT NULL,
	"generator" text NOT NULL,
	"status" "draft_status" DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"scope" text NOT NULL,
	"message" text NOT NULL,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"opportunity_id" text,
	"kind" text DEFAULT 'APPLICATION' NOT NULL,
	"organization" text NOT NULL,
	"position" text NOT NULL,
	"link" text,
	"deadline" timestamp with time zone,
	"required_documents" jsonb,
	"cv_version_id" text,
	"cover_letter_id" text,
	"applied_at" timestamp with time zone,
	"status" "application_status" DEFAULT 'INTERESTED' NOT NULL,
	"interview_dates" timestamp with time zone[] DEFAULT '{}' NOT NULL,
	"follow_up_at" timestamp with time zone,
	"result" text,
	"feedback" text,
	"feedback_confirmed" boolean DEFAULT false NOT NULL,
	"lessons" text,
	"contact_name" text,
	"contact_email" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation_id" text NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"credit_hours" integer DEFAULT 3 NOT NULL,
	"semester" text NOT NULL,
	"target_grade" text,
	"current_mark" real,
	"final_grade" text,
	"difficulty" integer DEFAULT 3 NOT NULL,
	"weekly_hours" integer DEFAULT 6 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cv_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"track" "cv_track" NOT NULL,
	"opportunity_id" text,
	"parent_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	"content" jsonb NOT NULL,
	"changes" jsonb,
	"keywords" jsonb,
	"integrity" jsonb,
	"generator" text NOT NULL,
	"status" "draft_status" DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"source_id" text,
	"payload" jsonb,
	"status" "job_status" DEFAULT 'QUEUED' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"locked_by" text,
	"log" text[] DEFAULT '{}' NOT NULL,
	"error" text,
	"stats" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "language_tests" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"test" text NOT NULL,
	"status" text NOT NULL,
	"score" text,
	"date" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"link" text,
	"dedupe_key" text,
	"read" boolean DEFAULT false NOT NULL,
	"emailed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "opportunities" (
	"id" text PRIMARY KEY NOT NULL,
	"fingerprint" text NOT NULL,
	"external_id" text,
	"title" text NOT NULL,
	"organization" text NOT NULL,
	"category" "opportunity_category" DEFAULT 'OTHER' NOT NULL,
	"fields" text[] DEFAULT '{}' NOT NULL,
	"country" text,
	"city" text,
	"remote" boolean DEFAULT false NOT NULL,
	"description" text,
	"requirements_text" text,
	"required_skills" text[] DEFAULT '{}' NOT NULL,
	"preferred_skills" text[] DEFAULT '{}' NOT NULL,
	"eligibility" jsonb,
	"funding" "funding_type" DEFAULT 'UNKNOWN' NOT NULL,
	"benefits" text[] DEFAULT '{}' NOT NULL,
	"deadline" timestamp with time zone,
	"deadline_text" text,
	"opens_at" timestamp with time zone,
	"duration" text,
	"status" "opportunity_status" DEFAULT 'UNCLEAR' NOT NULL,
	"official_url" text,
	"source_url" text,
	"source_id" text,
	"verification" "verification_level" DEFAULT 'UNVERIFIED' NOT NULL,
	"content_hash" text,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_verified_at" timestamp with time zone,
	"last_changed_at" timestamp with time zone,
	"is_sample" boolean DEFAULT false NOT NULL,
	"manual" boolean DEFAULT false NOT NULL,
	"eligibility_verdict" "eligibility_verdict" DEFAULT 'UNCONFIRMED' NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"score_breakdown" jsonb,
	"explanation" jsonb,
	"scored_at" timestamp with time zone,
	CONSTRAINT "opportunities_fingerprint_unique" UNIQUE("fingerprint")
);
--> statement-breakpoint
CREATE TABLE "opportunity_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"opportunity_id" text NOT NULL,
	"change_type" text NOT NULL,
	"changed_fields" text[] DEFAULT '{}' NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" "item_type" NOT NULL,
	"title" text NOT NULL,
	"organization" text,
	"role" text,
	"location" text,
	"start_date" timestamp with time zone,
	"end_date" timestamp with time zone,
	"ongoing" boolean DEFAULT false NOT NULL,
	"description" text,
	"bullets" text[] DEFAULT '{}' NOT NULL,
	"skills" text[] DEFAULT '{}' NOT NULL,
	"links" text[] DEFAULT '{}' NOT NULL,
	"metrics" text[] DEFAULT '{}' NOT NULL,
	"status" "verification_status" DEFAULT 'PENDING' NOT NULL,
	"origin" "record_origin" DEFAULT 'USER' NOT NULL,
	"origin_note" text,
	"analysis" jsonb,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"full_name" text,
	"headline" text,
	"email" text,
	"phone" text,
	"website" text,
	"github_username" text,
	"linkedin_url" text,
	"university" text,
	"faculty" text,
	"major" text,
	"academic_year" text,
	"expected_graduation" integer,
	"gpa" real,
	"gpa_scale" real DEFAULT 4 NOT NULL,
	"credit_hours" integer,
	"nationality" text,
	"location" text,
	"interests" text[] DEFAULT '{}' NOT NULL,
	"objectives" text[] DEFAULT '{}' NOT NULL,
	"summary" text,
	"verification" "verification_status" DEFAULT 'PENDING' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "proposed_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"activity_id" text,
	"target" text NOT NULL,
	"action" text NOT NULL,
	"target_id" text,
	"payload" jsonb NOT NULL,
	"rationale" text NOT NULL,
	"origin" "record_origin" NOT NULL,
	"status" "change_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "readiness_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"category" text NOT NULL,
	"score" integer NOT NULL,
	"breakdown" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "referees" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"title" text,
	"organization" text,
	"email" text,
	"relationship" text,
	"strength" text,
	"notes" text,
	"last_contact" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"data" jsonb NOT NULL,
	"markdown" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"scan_frequency_hours" integer DEFAULT 24 NOT NULL,
	"email_notifications" boolean DEFAULT false NOT NULL,
	"notification_email" text,
	"weekly_study_hours" integer DEFAULT 35 NOT NULL,
	"weekly_career_hours" integer DEFAULT 8 NOT NULL,
	"deadline_reminder_days" integer[] DEFAULT '{14,7,3,1}' NOT NULL,
	"target_gpa" real DEFAULT 3.5 NOT NULL,
	"min_score_to_notify" integer DEFAULT 60 NOT NULL,
	"priority_organizations" text[] DEFAULT '{}' NOT NULL,
	"calendar_token" text NOT NULL,
	"llm_enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "settings_calendar_token_unique" UNIQUE("calendar_token")
);
--> statement-breakpoint
CREATE TABLE "skill_evidence" (
	"skill_id" text NOT NULL,
	"item_id" text NOT NULL,
	CONSTRAINT "skill_evidence_skill_id_item_id_pk" PRIMARY KEY("skill_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "skill_gaps" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"priority_score" integer DEFAULT 0 NOT NULL,
	"priority_breakdown" jsonb,
	"progress" integer DEFAULT 0 NOT NULL,
	"criteria_done" text[] DEFAULT '{}' NOT NULL,
	"projects_done" text[] DEFAULT '{}' NOT NULL,
	"status" "task_status" DEFAULT 'TODO' NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"level" "skill_level" NOT NULL,
	"status" "verification_status" DEFAULT 'PENDING' NOT NULL,
	"origin" "record_origin" DEFAULT 'USER' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" "source_type" NOT NULL,
	"organization" text,
	"url" text NOT NULL,
	"config" jsonb,
	"official" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"frequency_hours" integer DEFAULT 24 NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_status" text,
	"last_error" text,
	"failure_count" integer DEFAULT 0 NOT NULL,
	"page_hash" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"priority" "task_priority" DEFAULT 'IMPORTANT' NOT NULL,
	"status" "task_status" DEFAULT 'TODO' NOT NULL,
	"source" text DEFAULT 'USER' NOT NULL,
	"due_at" timestamp with time zone,
	"est_hours" real,
	"link_type" text,
	"link_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user_opportunities" (
	"user_id" text NOT NULL,
	"opportunity_id" text NOT NULL,
	"saved" boolean DEFAULT false NOT NULL,
	"dismissed" boolean DEFAULT false NOT NULL,
	"seen" boolean DEFAULT false NOT NULL,
	"note" text,
	CONSTRAINT "user_opportunities_user_id_opportunity_id_pk" PRIMARY KEY("user_id","opportunity_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "academic_events" ADD CONSTRAINT "academic_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academic_events" ADD CONSTRAINT "academic_events_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_documents" ADD CONSTRAINT "app_documents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_documents" ADD CONSTRAINT "app_documents_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_documents" ADD CONSTRAINT "app_documents_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_cv_version_id_cv_versions_id_fk" FOREIGN KEY ("cv_version_id") REFERENCES "public"."cv_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_versions" ADD CONSTRAINT "cv_versions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_versions" ADD CONSTRAINT "cv_versions_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_runs" ADD CONSTRAINT "job_runs_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "language_tests" ADD CONSTRAINT "language_tests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_snapshots" ADD CONSTRAINT "opportunity_snapshots_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_items" ADD CONSTRAINT "profile_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposed_changes" ADD CONSTRAINT "proposed_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposed_changes" ADD CONSTRAINT "proposed_changes_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "readiness_snapshots" ADD CONSTRAINT "readiness_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referees" ADD CONSTRAINT "referees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_evidence" ADD CONSTRAINT "skill_evidence_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_evidence" ADD CONSTRAINT "skill_evidence_item_id_profile_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."profile_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_gaps" ADD CONSTRAINT "skill_gaps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skills" ADD CONSTRAINT "skills_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_opportunities" ADD CONSTRAINT "user_opportunities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_opportunities" ADD CONSTRAINT "user_opportunities_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_logs_created" ON "app_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "job_status_run_after" ON "job_runs" USING btree ("status","run_after");--> statement-breakpoint
CREATE INDEX "opp_status_score" ON "opportunities" USING btree ("status","score");--> statement-breakpoint
CREATE INDEX "profile_items_user_type" ON "profile_items" USING btree ("user_id","type");--> statement-breakpoint
CREATE INDEX "readiness_user_cat" ON "readiness_snapshots" USING btree ("user_id","category","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "skill_gaps_user_key" ON "skill_gaps" USING btree ("user_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_user_name" ON "skills" USING btree ("user_id","name");