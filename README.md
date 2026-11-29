# TaskQuest

**Plan. Complete. Level Up.**

TaskQuest is a cross-platform personal task management and consistency Progressive Web App (PWA) for Android and Windows, built with React, TypeScript, Vite, Tailwind CSS, IndexedDB, and Supabase.

## Features

- **Simple 4-Section Navigation**: Home, Schedule, Progress, and Settings (bottom bar on Android/mobile, compact left sidebar on Windows/desktop).
- **Hybrid Dark Theme**: Dark surfaces (`#101116` / `#191B24`) with purple primary actions (`#9275F5`) and green progress indicators (`#55D69A`), plus optional light mode.
- **Task Management & Recurrence**: Quick creation, editing, duplication, rescheduling, skipping, Daily/Weekly/Monthly/Custom recurrence, and grouped missed-task review.
- **Reminders**: Configurable pre-reminders (`15m`, `10m`, `5m`, due), overdue repeat limits, snooze, timezone-aware quiet hours, privacy-safe push previews, and in-app alerts.
- **Private Photo Proof**: Camera capture or gallery upload validated by MIME type, 10 MB cap, and magic bytes, stored privately with short-lived signed URLs and offline queueing.
- **Gamification**: Server-enforced XP (`10 / 20 / 30 / 50`), cumulative levels, timezone-aware streaks with planned rest days, automatic achievement unlocks, 7-day consistency chart, and XP history.
- **Offline-First & Cross-Device Sync**: IndexedDB cache and idempotent sync queue with explicit conflict resolution, account-switch isolation, and 5-state sync indicator.
- **Search, Export & Privacy**: `Ctrl+K` task search & status/priority filters, JSON backup & CSV export, duplicate-safe restore, and verified account deletion.

## Quick Start

1. `npm install` (or `npm.cmd install` on Windows PowerShell)
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Apply SQL migrations `supabase/migrations/0001` through `0006` to your Supabase project.
4. Run `npm run dev` to start locally.

## Documentation

- [Setup Guide](docs/SETUP.md)
- [Deployment & Release Guide](docs/DEPLOYMENT.md)
- [Project Progress](docs/PROGRESS.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
