import { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Flame, History, Lock, TrendingUp } from 'lucide-react';
import { useAuth } from '../../app/providers/AuthProvider';
import { useTasks } from '../../hooks/useTasks';
import { progressService, type AchievementWithStatus } from '../../services/progressService';
import type { XpTransaction } from '../../types/domain';
import { computeWeeklyProgress } from '../../utils/gamification';
import { sanitizeTimeZone } from '../../utils/dates';
import { calculateLevelProgress } from '../../utils/xp';

export function ProgressPage() {
  const { user, stats, isConfigured } = useAuth();
  const { occurrences, timeZone: rawTimeZone } = useTasks();
  const timeZone = sanitizeTimeZone(rawTimeZone);

  const [achievements, setAchievements] = useState<AchievementWithStatus[]>([]);
  const [xpHistory, setXpHistory] = useState<XpTransaction[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(true);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!isConfigured || !userId) {
      setLoadingDetails(false);
      return;
    }

    let active = true;
    Promise.all([
      progressService.getAchievementsWithStatus(userId),
      progressService.getXpHistory(userId, 20),
    ])
      .then(([achList, txList]) => {
        if (!active) return;
        setAchievements(achList);
        setXpHistory(txList);
      })
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (active) setLoadingDetails(false);
      });

    return () => {
      active = false;
    };
  }, [isConfigured, stats?.total_xp, userId]);

  const levelInfo = calculateLevelProgress(stats?.total_xp ?? 0);
  const currentStreak = stats?.current_streak ?? 0;
  const longestStreak = stats?.longest_streak ?? 0;
  const completedTasks = stats?.completed_tasks ?? 0;

  const weekly = useMemo(
    () => computeWeeklyProgress(occurrences, xpHistory, timeZone),
    [occurrences, timeZone, xpHistory]
  );

  const maxDailyCount = Math.max(
    1,
    ...weekly.days.map((d) => Math.max(d.eligibleCount, d.completedCount))
  );

  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Progress</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Track your XP, consistency streaks, weekly cadence, and unlocked milestones.
        </p>
      </div>

      {/* Level Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
              Current Level
            </p>
            <h2 className="mt-1 text-xl font-bold">
              Level {levelInfo.level} · {levelInfo.title}
            </h2>
          </div>
          <div className="text-right">
            <p className="tabular-nums text-2xl font-bold text-accent-green">
              {levelInfo.totalXp} XP
            </p>
            <p className="tabular-nums text-xs text-text-secondary">
              {levelInfo.xpNeededForNextLevel} XP to Level {levelInfo.level + 1}
            </p>
          </div>
        </div>

        <div
          className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-bg-elevated"
          role="progressbar"
          aria-valuenow={levelInfo.progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progress toward next level"
        >
          <div
            className="h-full rounded-full bg-accent-green transition-all"
            style={{ width: `${levelInfo.progressPercent}%` }}
          />
        </div>
      </section>

      {/* Core Metrics */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
          <div className="flex items-center justify-between text-text-secondary">
            <span className="text-sm">Current Streak</span>
            <Flame className="h-4 w-4 text-accent-purple" aria-hidden="true" />
          </div>
          <p className="mt-2 tabular-nums text-2xl font-bold">{currentStreak} days</p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
          <div className="flex items-center justify-between text-text-secondary">
            <span className="text-sm">Best Streak</span>
            <TrendingUp className="h-4 w-4 text-accent-green" aria-hidden="true" />
          </div>
          <p className="mt-2 tabular-nums text-2xl font-bold">{longestStreak} days</p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
          <div className="flex items-center justify-between text-text-secondary">
            <span className="text-sm">Completed Tasks</span>
            <CheckCircle2 className="h-4 w-4 text-accent-green" aria-hidden="true" />
          </div>
          <p className="mt-2 tabular-nums text-2xl font-bold">{completedTasks}</p>
        </div>
      </section>

      {/* Weekly Progress Chart & Summary */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">This Week&apos;s Consistency</h2>
            <p className="text-xs text-text-secondary">
              {weekly.totalCompleted} of {weekly.totalScheduled} tasks completed (
              {weekly.completionPercent}%) · {weekly.activeDays} active{' '}
              {weekly.activeDays === 1 ? 'day' : 'days'}
            </p>
          </div>
          <span className="rounded-lg bg-accent-green-muted px-2.5 py-1 tabular-nums text-xs font-semibold text-accent-green">
            +{weekly.xpEarnedThisWeek} XP this week
          </span>
        </div>

        <div className="mt-5 grid grid-cols-7 gap-2 items-end h-32">
          {weekly.days.map((day) => {
            const totalHeightPct = Math.round((day.eligibleCount / maxDailyCount) * 100);
            const completedHeightPct = Math.round((day.completedCount / maxDailyCount) * 100);

            return (
              <div key={day.dateKey} className="flex h-full flex-col items-center justify-end gap-1.5">
                <div className="relative flex h-24 w-full max-w-[32px] items-end justify-center overflow-hidden rounded-lg bg-bg-base">
                  {day.eligibleCount > 0 && (
                    <div
                      className="absolute bottom-0 w-full rounded-t-lg bg-bg-elevated"
                      style={{ height: `${Math.max(12, totalHeightPct)}%` }}
                    />
                  )}
                  {day.completedCount > 0 && (
                    <div
                      className="relative z-10 w-full rounded-t-lg bg-accent-green transition-all"
                      style={{ height: `${Math.max(12, completedHeightPct)}%` }}
                    />
                  )}
                </div>
                <span className="text-[11px] font-medium text-text-secondary">{day.label}</span>
                <span className="tabular-nums text-[10px] text-text-muted">
                  {day.completedCount}/{day.eligibleCount}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Achievements */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-accent-purple" aria-hidden="true" />
            <h2 className="text-base font-semibold">Achievements</h2>
          </div>
          <span className="tabular-nums text-xs text-text-secondary">
            {unlockedCount} / {achievements.length} unlocked
          </span>
        </div>

        {loadingDetails ? (
          <p className="text-sm text-text-secondary">Loading achievements...</p>
        ) : achievements.length === 0 ? (
          <p className="text-sm text-text-secondary">
            Complete tasks to unlock milestones and earn bonus XP.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {achievements.map((ach) => (
              <div
                key={ach.id}
                className={[
                  'flex items-start justify-between gap-3 rounded-xl border p-3.5',
                  ach.unlocked
                    ? 'border-accent-green/35 bg-accent-green-muted/40'
                    : 'border-border-subtle bg-bg-base/60 opacity-80',
                ].join(' ')}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={[
                      'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                      ach.unlocked
                        ? 'bg-accent-green text-bg-base'
                        : 'bg-bg-elevated text-text-muted',
                    ].join(' ')}
                  >
                    {ach.unlocked ? (
                      <Award className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Lock className="h-4 w-4" aria-hidden="true" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{ach.name}</p>
                    <p className="text-xs text-text-secondary">{ach.description}</p>
                    {ach.unlockedAt && (
                      <p className="mt-1 text-[11px] text-accent-green">
                        Unlocked {new Date(ach.unlockedAt).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                </div>
                {ach.xp_reward > 0 && (
                  <span className="shrink-0 rounded-md bg-bg-elevated px-2 py-0.5 tabular-nums text-[11px] font-semibold text-accent-purple">
                    +{ach.xp_reward} XP
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* XP Transaction History */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <History className="h-4 w-4 text-accent-green" aria-hidden="true" />
          <h2 className="text-base font-semibold">Recent XP History</h2>
        </div>

        {loadingDetails ? (
          <p className="text-sm text-text-secondary">Loading XP history...</p>
        ) : xpHistory.length === 0 ? (
          <p className="text-sm text-text-secondary">
            No XP transactions recorded yet. Complete your first task to start earning XP.
          </p>
        ) : (
          <ul className="divide-y divide-border-subtle">
            {xpHistory.map((tx) => (
              <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-text-primary">{tx.description}</p>
                  <p className="text-xs text-text-muted">
                    {new Date(tx.created_at).toLocaleString(undefined, {
                      timeZone,
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <span className="shrink-0 tabular-nums font-semibold text-accent-green">
                  {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} XP
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
