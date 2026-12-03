#!/usr/bin/env bash
# Drops and recreates the dev database, migrates and seeds a test account. DEV ONLY.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
psql "${DATABASE_URL%%\?*}" -c "drop schema public cascade; create schema public; drop schema if exists drizzle cascade;"
npx tsx scripts/migrate.ts
SEED_EMAIL=${SEED_EMAIL:-test@example.com} SEED_PASSWORD=${SEED_PASSWORD:-testpass123} SEED_NAME=${SEED_NAME:-Test User} npx tsx scripts/seed.ts
