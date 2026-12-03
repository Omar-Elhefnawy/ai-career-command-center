# AI Career Command Center

A personal career and academic assistant for an undergraduate engineering student who is targeting semiconductor and IC-design internships, research programs, and funded master's degrees. It runs real scheduled monitoring of official sources. It also scores opportunities against your verified profile, keeps a traceable Master CV, and tells you every day:

1. **Where am I now?** Readiness per target, built only from verified evidence.
2. **What am I missing?** Weaknesses with their evidence, separating *confirmed* gaps from cases where *no evidence is recorded* yet.
3. **What should I do next?** A ranked Action Center that respects your academic load.

> **Integrity first.** Nothing pre-filled or AI-generated reaches a CV, a score or a document until you verify it. Every CV bullet traces back to a verified record. Eligibility rules quote the text they came from, and the app never assumes Egyptian applicants are eligible.

---

## Quick start without Docker (Windows, macOS, Linux; only Node.js 20+)

- **Windows:** double-click **`start-windows.bat`**.
- **Anywhere else:** run `npm install && npm run local`.

On the first run it installs dependencies and creates `.env` with fresh secrets. It starts a **private PostgreSQL** from npm (`embedded-postgres`, data in `.local-pg/`), migrates and seeds the database, builds the app, and runs **the web app on http://localhost:3000 plus the background worker**. Press Ctrl+C to stop everything; your data is kept. Add `ANTHROPIC_API_KEY` to `.env` to enable the AI features. Use `npm run local -- --rebuild` after pulling updates.

## Quick start (Docker)

```bash
cp .env.example .env          # set AUTH_SECRET (openssl rand -base64 48); optionally ANTHROPIC_API_KEY, SMTP_*
docker compose up -d --build  # db + migrations + web (:3000) + worker + nightly backups
open http://localhost:3000    # first visit → /setup creates your (single) owner account
```

On first run, **/setup** creates your account and pre-fills your profile from the project brief. You can also import your earlier records (NTI, BEDO, CURT, vending machine, STM32 curriculum, EPFL E3). Every one of them starts as **unverified**.

## Local development

```bash
npm install
cp .env.example .env                 # point DATABASE_URL at a local Postgres 16
npm run db:migrate && npm run db:seed
npm run dev                          # web on http://localhost:3000
npm run worker                       # background jobs (separate terminal)
```

Tests:

```bash
createdb career_test                 # must contain "test" in its name; the suite wipes it
npm test                             # 35 unit + integration tests (real Postgres, mock HTTP sources)
npm run typecheck
python3 tests/e2e/smoke.py           # 17-step browser test against a running server (Playwright)
./scripts/reset-dev-db.sh            # DEV ONLY: wipe + migrate + seed a test account
```

## Stack

Next.js 15 (App Router, server actions) · TypeScript · Tailwind v4 · PostgreSQL 16 · **Drizzle ORM** · Postgres-backed job queue + worker · Anthropic Claude (swappable) · pdf-lib + docx · nodemailer · zod · jose/bcrypt.

> I used Drizzle rather than Prisma because Prisma has to download engine binaries from `binaries.prisma.sh`, and that host was blocked in the environment where this was built and tested. Drizzle is pure TypeScript with plain SQL migrations in `drizzle/`.

---

## Feature status (honest)

### ✅ Implemented and tested end to end

| Area | What works |
|---|---|
| **Auth & security** | Single-owner account, bcrypt (12 rounds), signed httpOnly JWT cookie, route middleware, login throttling, zod validation on every mutation, per-user authorization on every query, security headers, secrets server-side only |
| **Profile & Master CV** | Editable profile, 14 record types, VERIFIED / PENDING / AI_SUGGESTED / REJECTED states, origin tracking (brief / chat import / user / AI / GitHub / sample), skills with demonstrated / learning / not-acquired levels linked to evidence |
| **Activity tracking** | Log activities → analysis (relevance, skills, career tracks, missing evidence, CV section) → proposed changes → approve/reject |
| **CV tailoring** | Track-specific (Digital IC, Semiconductor, Embedded, Hardware, Research/Grad) or opportunity-specific CVs: keyword extraction, relevance reordering, "not claimed" list, change log, **integrity check** (traceability, no new numbers, no unverified skills), approval gate, version history, line diff, **PDF + DOCX export** |
| **Opportunity engine** | Normalization, category/field/skill extraction, explicit-deadline parsing, funding detection, **evidence-quoting eligibility engine**, transparent 8-factor ranking, four-question explanation per opportunity, dedupe by fingerprint, change detection with history snapshots (DISCOVERED / DEADLINE_CHANGED / ELIGIBILITY_CHANGED / STATUS_CHANGED / REOPENED / EXPIRED), closing of postings removed from boards, expiry that preserves history, manual entry |
| **Background jobs** | Postgres queue with `FOR UPDATE SKIP LOCKED`, retries with exponential backoff, DEAD after max attempts, recovery of stale jobs, per-source frequency, automatic backoff for failing sources, daily / weekly / monthly schedules, job & error logs in the UI |
| **Career intelligence** | Readiness for 6 targets (sub-scores, evidence, missing items, benchmarking against real tracked postings, daily trend snapshots), evidence-backed strengths & weaknesses, gap prioritization (frequency × importance × limitation × effort × leverage), 13-path roadmap with resources, project sequences, completion criteria and progress |
| **Academic protection** | Courses, exams, assignments, workload vs. capacity, crunch detection (pauses optional work), CRITICAL / IMPORTANT / OPTIONAL Action Center |
| **Applications** | 9-status tracker, document checklist, CV version linking (approval required before "Applied"), interviews and follow-ups, confirmed vs. possible feedback, lessons learned, lab-outreach tracking, drafts for cover / motivation letters, statements, question answers, interview prep and outreach emails |
| **Notifications & reports** | In-app notifications (deduplicated), deadline reminders (configurable days), weekly report (the five questions), monthly competitiveness report, email via SMTP when configured |
| **Data rights** | Full JSON export, ICS calendar feed (subscribe from Google Calendar), one-click removal of sample data, password-confirmed account deletion (cascades) |
| **AI advisor (rule-based mode)** | Answers from your data: weaknesses, priorities, readiness for a role, opportunities to apply to, projects for a company, trends, course value, research vs. projects. Each suggestion can become a tracked task |

### 🟡 Implemented; tested against mocks of the documented APIs (live endpoints were unreachable from the build environment)

| Source | Notes |
|---|---|
| Greenhouse Job Board API | Seeded with **Tenstorrent's student board** (`tenstorrentuniversity`), which currently lists design-verification and CPU intern roles |
| SmartRecruiters Posting API | Seeded with **Bosch Group**, filtered to hardware/embedded-relevant internships |
| Lever Postings API, RSS/Atom | Add your own sources in *Settings → Sources* |
| Official page watch | Seeded for the **ETH SSRF** and **EPFL E3** official pages. Respects robots.txt, detects page changes and open/closed signals |
| GitHub REST API | Recent non-fork repos become *suggestions* you must confirm |

Run *Settings → Sources → Run now* once after deploying to confirm each source from your network.

### 🔑 Implemented; needs your API key (code paths not executed during the build)

| Feature | Needs |
|---|---|
| Full LLM advisor, AI wording polish for CVs (integrity-guarded), AI activity analysis, AI document drafting | `ANTHROPIC_API_KEY` (or `LLM_PROVIDER=openai` + `OPENAI_API_KEY`) |
| **Claude web-search discovery** (finds programs beyond your fixed sources; results stay UNVERIFIED / SOURCE_LISTED until you check them) | `ANTHROPIC_API_KEY`, then enable the source in *Settings → Sources* |
| Email notifications | `SMTP_*` (delivery path tested with a JSON transport) |

Without a key, every AI feature falls back to deterministic logic, and the app stays fully usable.

### ⛔ Not implemented (and not claimed)

Gmail, the Google Calendar API (the ICS feed covers deadlines), LinkedIn, and course-platform integrations. `docs/ARCHITECTURE.md` describes where each would plug in. Nothing scrapes private accounts.

---

## Seed data, and how to tell what's real

| Data | Status |
|---|---|
| Profile, interests, objectives, 7 records from your brief | **PENDING**: verify or edit in *Master CV → Pending verification* |
| 7 records imported from earlier conversations + EPFL E3 application | **PENDING**, labelled "Imported from earlier conversations" |
| **ETH Student Summer Research Fellowship 2027** | **Real, verified on the official page on 3 Dec 2026**: open until **16 Dec 2026, 13:00 CET**; fully funded (CHF 4,000 stipend + travel/visa); bachelor's students in EE-related fields graduating 2028 or later |
| **EPFL E3 2027** | Real, verified: portal closed for summer 2027, results by mid-March 2027 |
| 3 opportunities titled `[SAMPLE] …` | **Fictional**, for demonstration only (including an ineligible case). Excluded from advisor, gap and report logic. Remove them in *Settings* |

## Environment variables

See `.env.example`. Required: `DATABASE_URL`, `AUTH_SECRET`, `APP_URL`. Recommended: `APP_TIMEZONE`, `ANTHROPIC_API_KEY`. Optional: `SMTP_*`, `GITHUB_TOKEN`, `CRON_SECRET`, `CRAWLER_*`.

## Deployment options

1. **Any VPS with Docker** (recommended): `docker compose up -d`. The worker is a long-running service, and `backups/` gets a nightly gzip `pg_dump` kept for 14 days. Put Caddy or nginx in front for HTTPS.
2. **Serverless (e.g. Vercel + Neon/Supabase Postgres):** deploy the web app, run `npm run db:migrate` once, and call `POST /api/cron/tick` with `Authorization: Bearer $CRON_SECRET` every 15 minutes from Vercel Cron, GitHub Actions or any cron service. That endpoint schedules and runs due jobs within one request.

## Project layout

```
src/db/                 schema (Drizzle) + client
src/lib/opportunities/  adapters, polite HTTP, normalize, eligibility, scoring, ingest
src/lib/intel/          readiness, strengths/weaknesses, roadmap, academic load, action center
src/lib/cv/             CV model, tailoring + integrity, PDF/DOCX export
src/lib/jobs/           queue, handlers, scheduler
src/lib/{advisor,documents,activity,github,reports,notify,llm}.ts
src/worker/             background worker entrypoint
src/app/(app)/          pages + server actions;  src/app/api/  REST endpoints
drizzle/                SQL migrations          tests/  unit, integration, e2e
```

More detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
