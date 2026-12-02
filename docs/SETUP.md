# TaskQuest — Setup Guide

## 1. Prerequisites

- **Node.js** LTS (`v20+` or `v24.19.0`) and **npm**
- **Git**
- A **Supabase** project (free or paid tier)
- Optional: A **Google Cloud** OAuth 2.0 Client ID/Secret (for Google Sign-In)
- Optional: VAPID keys (for background Web Push notifications)

## 2. Local Environment Configuration

1. Install dependencies:
   ```bash
   npm install
   ```
   *(On Windows PowerShell where script execution policy blocks `npm.ps1`, run `npm.cmd install`.)*

2. Copy `.env.example` to `.env.local`:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
   VITE_VAPID_PUBLIC_KEY=
   ```
   - Never place your Supabase `service_role` key in `.env.local` or any `VITE_` variable.

## 3. Supabase Database Migrations

**Fastest option (single query):** Paste and run [`supabase/full_setup.sql`](../supabase/full_setup.sql) once in the **Supabase Dashboard → SQL Editor** (combines `0001`–`0008` in order and is safe to re-run).

Or apply the individual SQL migrations in order via the **Supabase SQL Editor** or `supabase db push`:

1. `supabase/migrations/0001_initial_schema.sql` — Core 12 tables, RLS policies, `handle_new_user()` trigger, achievements seed, and private `photo-proofs` Storage bucket.
2. `supabase/migrations/0002_task_operations.sql` — Atomic `complete_task_occurrence`, `skip_task_occurrence`, `reschedule_task_occurrence`, and `archive_task_preserving_history` RPCs.
3. `supabase/migrations/0003_reminders.sql` — Occurrence snooze support, `snooze_task_occurrence`, and deduplicated `record_notification_event`.
4. `supabase/migrations/0004_photo_proofs.sql` — `confirm_photo_proof_upload` and `delete_photo_proof` RPCs.
5. `supabase/migrations/0005_gamification.sql` — Timezone-aware streaks with planned rest day bridging (`is_rest_bridged`) and server-side achievement unlocking.
6. `supabase/migrations/0006_sync_operations.sql` — Idempotent `sync_single_operation` RPC with explicit `base_updated_at` conflict detection.
7. `supabase/migrations/0007_existing_users_backfill.sql` — Safe `ON CONFLICT DO NOTHING` backfill for `profiles`, `reminder_settings`, and `user_stats` for existing Auth users, explicit `authenticated` table/RPC grants, and PostgREST schema reload (`NOTIFY pgrst`).
8. `supabase/migrations/0008_schema_repair_and_verify.sql` — Non-destructive `ADD COLUMN IF NOT EXISTS` schema repair, missing foreign-key/unique constraint repair (`task_occurrences_task_id_fkey`), RLS enforcement, backfill, and PostgREST schema cache reload (`NOTIFY pgrst`).

## 4. Supabase Edge Functions & Secrets

Deploy the Edge Functions using the Supabase CLI:

```bash
supabase functions deploy process-reminders
supabase functions deploy sync-operations
supabase functions deploy delete-account
```

Configure server-side secrets in **Supabase Dashboard → Edge Functions → Secrets**:
- `REMINDER_CRON_SECRET`: Shared secret header (`x-cron-secret`) for scheduling `process-reminders` (e.g., every minute via Supabase Cron).
- `SUPABASE_SERVICE_ROLE_KEY`: Used strictly inside server-side Edge Functions (`process-reminders`, `delete-account`).

## 5. Authentication Setup

1. In **Supabase Dashboard → Authentication → Providers**:
   - Enable **Email** (with email confirmation enabled).
   - Enable **Google** and enter your Google Cloud OAuth Client ID and Client Secret.
2. In **Authentication → URL Configuration**:
   - Set **Site URL** to your production HTTPS URL (or `http://localhost:5173` during local dev).
   - Add **Redirect URLs**:
     - `http://localhost:5173`
     - `http://localhost:5173/auth`
     - `https://YOUR_PRODUCTION_DOMAIN`
     - `https://YOUR_PRODUCTION_DOMAIN/auth`

## 6. Local Verification Commands

```bash
npm run lint      # TypeScript check
npm run test      # Vitest unit & component tests
npm run build     # Production bundle
npm run preview   # Inspect production build locally
```
