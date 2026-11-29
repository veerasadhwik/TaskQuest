import type { TaskDifficulty } from '../types/domain';

export const DIFFICULTY_XP: Record<TaskDifficulty, number> = {
  easy: 10,
  normal: 20,
  hard: 30,
  major: 50,
};

export interface LevelThreshold {
  level: number;
  requiredXp: number;
  title: string;
}

export const LEVEL_TABLE: LevelThreshold[] = [
  { level: 1, requiredXp: 0, title: 'Beginner' },
  { level: 2, requiredXp: 100, title: 'Starter' },
  { level: 3, requiredXp: 250, title: 'Explorer' },
  { level: 4, requiredXp: 450, title: 'Achiever' },
  { level: 5, requiredXp: 700, title: 'Challenger' },
  { level: 6, requiredXp: 1000, title: 'Expert' },
  { level: 7, requiredXp: 1400, title: 'Master' },
  { level: 8, requiredXp: 1900, title: 'Champion' },
  { level: 9, requiredXp: 2500, title: 'Elite' },
  { level: 10, requiredXp: 3200, title: 'Legend' },
];

/**
 * Returns total cumulative XP required to reach a given level.
 * Levels 1-10 follow the approved GRD table; levels > 10 scale quadratically.
 */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  const preset = LEVEL_TABLE.find((entry) => entry.level === level);
  if (preset) return preset.requiredXp;

  // Above level 10: step increments grow by 100 XP per level after 800 XP step at L10->L11.
  let xp = 3200;
  for (let current = 11; current <= level; current += 1) {
    const step = 800 + (current - 11) * 100;
    xp += step;
  }
  return xp;
}

export interface LevelProgress {
  level: number;
  title: string;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpIntoCurrentLevel: number;
  xpNeededForNextLevel: number;
  progressPercent: number;
}

/**
 * Calculates current level and progress bar percentage from total cumulative XP.
 */
export function calculateLevelProgress(rawTotalXp: number): LevelProgress {
  const totalXp = Math.max(0, Math.floor(rawTotalXp));
  let level = 1;

  while (totalXp >= xpForLevel(level + 1)) {
    level += 1;
  }

  const currentLevelXp = xpForLevel(level);
  const nextLevelXp = xpForLevel(level + 1);
  const xpIntoCurrentLevel = totalXp - currentLevelXp;
  const span = Math.max(1, nextLevelXp - currentLevelXp);
  const xpNeededForNextLevel = Math.max(0, nextLevelXp - totalXp);
  const progressPercent = Math.min(100, Math.round((xpIntoCurrentLevel / span) * 100));
  const title = LEVEL_TABLE.find((entry) => entry.level === level)?.title ?? 'Legend';

  return {
    level,
    title,
    totalXp,
    currentLevelXp,
    nextLevelXp,
    xpIntoCurrentLevel,
    xpNeededForNextLevel,
    progressPercent,
  };
}
