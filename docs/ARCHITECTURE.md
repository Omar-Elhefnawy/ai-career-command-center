# Architecture

```
            ┌──────────────── Next.js app (web) ────────────────┐
 Browser ──▶│ middleware (JWT cookie) → pages (RSC) → server     │
            │ actions (zod) → lib/* domain logic                 │──┐
            │ /api: advisor, cv export, export, ics, cron tick   │  │
            └────────────────────────────────────────────────────┘  │
                                                                    ▼
            ┌─────────── worker (npm run worker) ───────────┐   PostgreSQL
            │ every minute: recoverStale → scheduleDueJobs → │──▶ (Drizzle)
            │ drain(queue)  [FOR UPDATE SKIP LOCKED]         │
            └───────┬────────────────────────────────────────┘
                    │ polite HTTP (UA, robots.txt, rate limit, timeouts)
                    ▼
   Greenhouse · Lever · SmartRecruiters APIs · RSS · official pages · Claude web search · GitHub API
```

## Data model and integrity layers

| Layer | Tables | Rule |
|---|---|---|
| Verified facts | `profile_items` / `skills` with `status = VERIFIED`, `profiles.verification` | Only these feed CVs, readiness, strengths, documents |
| Imported, awaiting verification | same tables, `status = PENDING`, `origin = SPEC_SEED / CHAT_HISTORY` | Visible, editable, excluded from all computations |
| AI / rule suggestions | `proposed_changes` (PENDING) | Applied only via `decideChange()` on explicit approval |
| Draft outputs | `cv_versions` (DRAFT → APPROVED), `app_documents` | A CV must be APPROVED before an application can be marked Applied |
| Opportunities | `opportunities` + `opportunity_snapshots` | Every row keeps `source_url`, `discovered_at`, `last_verified_at`, a `verification` level (OFFICIAL / SOURCE_LISTED / UNVERIFIED) and a full change history |

**Traceability:** each CV entry and bullet stores `sourceItemId`. `checkIntegrity()` rejects bullets that point to unverified records, numbers absent from the source record, and skills claimed without verified evidence. LLM rewrites go through `guardBullets()`, which drops any bullet that introduces new numbers or skills.

## Opportunity pipeline

1. **Adapter** (`adapters.ts`) → `RawOpportunity[]` plus `complete` (whether the list is the full board).
2. **Normalize** (`normalize.ts`): category, fields, required vs. preferred skills, explicit deadline (never guessed), funding/benefits, status, fingerprint.
3. **Eligibility** (`eligibility.ts`): rules for nationality, export control, work authorization, degree level, years of study, graduation window, GPA, enrollment location, language and field. Each rule stores its source quote and a CONFIRMED / UNCONFIRMED flag. A missing nationality statement becomes an explicit *unknown*. Verdicts: ELIGIBLE (core rules confirmed), LIKELY_ELIGIBLE, UNCONFIRMED, INELIGIBLE.
4. **Ingest** (`ingest.ts`): upsert by fingerprint. Change detection compares meaningful fields (eligibility by rule meaning, not quote text) and writes a typed snapshot. Postings that disappear from a complete board are CLOSED, and a posting that reappears is REOPENED. Notifications are deduplicated.
5. **Score** (`scoring.ts`): eligibility 25, relevance 20, reputation 10, funding 10, career value 10, academic value 5, deadline timing 10, readiness 10. Ineligible items are capped at 25 and closed ones at 20. The breakdown and the four-question explanation are stored on the row.

## Job system

`job_runs` holds the queue. `claimNext()` uses `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED)`, so several workers, or the HTTP cron endpoint, can run safely at the same time. Failures retry after 2, 4, 8… minutes (capped at 1 h). `NonRetryableError` (for example a robots.txt disallow) and exhausted retries become DEAD. Jobs left RUNNING by a crashed worker are recovered after 30 min.

Schedules: each source runs on its own frequency (doubling per consecutive failure, max 7 days). Expire, rescore, reminders, readiness snapshot, gap recompute and GitHub sync run daily. The weekly report runs Monday 07:00 and the monthly report on the 1st (`APP_TIMEZONE`).

## LLM layer

`llm.ts` defines an `LLMProvider` interface (`complete`, optional `webSearch`) with Anthropic and OpenAI-compatible implementations. All prompts include `INTEGRITY_RULES`. Every caller has a deterministic fallback: rule-based advisor, rule activity analysis, template documents with `[TO WRITE]` placeholders, and rule-based tailoring. The advisor sends a compact context (verified records, scores, gaps, opportunities, academic load) to the provider only when *Settings → Use AI* is on.

## Security

- Session: HS256 JWT in an httpOnly, SameSite=Lax cookie (Secure on https); `AUTH_SECRET` must be at least 32 chars.
- Every query is scoped by `userId`. Server actions re-check the session. Next's server actions enforce an origin check, which protects against CSRF.
- Inputs validated with zod. User-supplied links are validated, and markdown rendering escapes HTML first.
- `/api/cron/tick` uses a constant-time secret comparison. The calendar feed uses an unguessable per-user token.
- The crawler sends no cookies or credentials and only reads public pages and APIs, so it never bypasses an access restriction.

## Extension points (not implemented)

- **Gmail:** an adapter that turns recruiter emails into application status suggestions via the Gmail API (OAuth, read-only scope) → `proposed_changes`.
- **Google Calendar API:** two-way sync. Today, the ICS feed covers deadlines, interviews, follow-ups and exams.
- **LinkedIn:** only via official APIs available to the user; no scraping.
- **Course platforms:** certificate import as `proposed_changes` with origin `USER` after confirmation.
