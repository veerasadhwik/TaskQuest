# TaskQuest — Deployment & Release Guide

## 1. Static Hosting Setup (HTTPS Required)

TaskQuest builds to static files in `dist/` and includes SPA routing and security headers configs for common providers:
- **Vercel**: Configured via `vercel.json`
- **Netlify / Cloudflare Pages**: Configured via `public/_redirects` and `public/_headers`

### Hosting Build Settings
- **Build command**: `npm run build`
- **Output directory**: `dist`
- **Environment variables**:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_VAPID_PUBLIC_KEY` (optional, for Web Push)

Never add `SUPABASE_SERVICE_ROLE_KEY` to your frontend hosting environment variables.

## 2. PWA Configuration Summary

- **Web App Manifest**: `public/manifest.webmanifest`
- **Service Worker**: `public/sw.js` (caches same-origin app shell & `/offline.html` fallback; explicitly bypasses `/rest/`, `/auth/`, `/storage/`, `/functions/`, and cross-origin Supabase requests so private user data is never cached in CacheStorage)
- **Offline Task Data**: Stored per-user in IndexedDB (`taskquest-offline` v2) with account isolation on logout and account switching

## 3. Android Installation (PWA)

1. Open the deployed HTTPS TaskQuest URL in Chrome or Edge on Android.
2. Tap the browser menu and select **Install app** (or **Add to Home screen**).
3. Launch TaskQuest from your home screen and sign in.
4. Optionally enable notifications in **Settings → Reminders & Notifications** (see [Known Limitations](KNOWN_LIMITATIONS.md) regarding Android battery optimization).

## 4. Windows Installation (PWA)

1. Open the deployed HTTPS TaskQuest URL in Edge or Chrome on Windows 11/10.
2. Click the **Install TaskQuest** icon in the address bar.
3. Launch TaskQuest as a standalone desktop window and sign in.
4. Verify sync status pill shows **Online** and tasks synchronize with Android.

## 5. Production Release Checklist

- [ ] All 6 SQL migrations (`0001`–`0006`) applied to production Supabase
- [ ] Row Level Security verified on all user-owned tables
- [ ] `photo-proofs` storage bucket confirmed **private** (`public = false`)
- [ ] `delete-account`, `sync-operations`, and `process-reminders` Edge Functions deployed
- [ ] Production HTTPS domain added to Supabase Auth Redirect URLs & Google OAuth
- [ ] `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured in hosting provider
- [ ] Offline creation/completion and cross-account isolation verified
- [ ] Android and Windows PWA installation tested over HTTPS
- [ ] Automated test suite (`npm run lint`, `npm run test`, `npm run build`) passing
