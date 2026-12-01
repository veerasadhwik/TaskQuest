import { Bell, CalendarDays, Home, Settings, TrendingUp, X } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { useOptionalSync } from '../../app/providers/SyncProvider';
import { SyncConflictDialog } from '../../features/sync/SyncConflictDialog';
import { useInAppReminders } from '../../hooks/useInAppReminders';
import { BrandMark } from '../common/BrandMark';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { SyncStatusPill } from '../common/SyncStatusPill';

export const PRIMARY_NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/schedule', label: 'Schedule', icon: CalendarDays, end: false },
  { to: '/progress', label: 'Progress', icon: TrendingUp, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
] as const;

export function AppShell() {
  const { user, profile, isConfigured } = useAuth();
  const sync = useOptionalSync();
  const { activeAlert, dismissAlert, snoozeAlert } = useInAppReminders();
  const displayName =
    profile?.display_name?.trim() ||
    user?.email?.split('@')[0] ||
    'Adventurer';

  return (
    <div className="min-h-screen bg-bg-base text-text-primary md:flex">
      {/* Desktop / Windows left sidebar */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:border-r md:border-border-subtle md:bg-bg-surface"
      >
        <div className="flex h-16 items-center justify-between border-b border-border-subtle px-5">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} />
            <span className="text-base font-semibold tracking-tight">TaskQuest</span>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-4">
          {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-accent-purple/15 text-accent-purple'
                    : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary',
                ].join(' ')
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border-subtle p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-text-muted">Status</span>
            <SyncStatusPill
              isConfigured={isConfigured}
              syncState={sync?.syncState}
              pendingCount={sync?.pendingCount}
              onRetrySync={() => void sync?.triggerSync()}
            />
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-bg-elevated/70 px-3 py-2.5">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-purple/20 text-sm font-semibold text-accent-purple"
              aria-hidden="true"
            >
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text-primary">{displayName}</p>
              <p className="truncate text-xs text-text-secondary">
                {user?.email ?? 'Signed in'}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-1 flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border-subtle bg-bg-surface/95 px-4 backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <BrandMark size={26} />
            <span className="text-base font-semibold tracking-tight">TaskQuest</span>
          </div>
          <SyncStatusPill
            isConfigured={isConfigured}
            syncState={sync?.syncState}
            pendingCount={sync?.pendingCount}
            onRetrySync={() => void sync?.triggerSync()}
          />
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-24 pt-5 sm:px-6 md:pb-8 md:pt-8">
          {sync && sync.conflicts.length > 0 && (
            <SyncConflictDialog
              conflicts={sync.conflicts}
              onResolve={sync.resolveConflict}
            />
          )}
          {activeAlert && (
            <div
              role="status"
              aria-live="polite"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-purple/40 bg-bg-surface p-4"
            >
              <div className="flex items-start gap-2.5">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-accent-purple" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">{activeAlert.title}</p>
                  <p className="text-xs text-text-secondary">{activeAlert.body}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void snoozeAlert(15)}
                  className="min-h-[36px] rounded-lg border border-border-subtle bg-bg-elevated px-3 text-xs font-medium hover:border-accent-purple"
                >
                  Snooze 15m
                </button>
                <button
                  type="button"
                  onClick={dismissAlert}
                  aria-label="Dismiss reminder"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-elevated"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>

        {/* Mobile / Android bottom navigation */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          <div className="grid grid-cols-4">
            {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  [
                    'flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium transition-colors',
                    isActive
                      ? 'text-accent-purple'
                      : 'text-text-secondary hover:text-text-primary',
                  ].join(' ')
                }
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
