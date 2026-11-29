import { describe, expect, it } from 'vitest';
import { DIFFICULTY_XP, calculateLevelProgress, xpForLevel } from '../../src/utils/xp';

describe('XP and Level progression', () => {
  it('maps task difficulties to approved XP rewards', () => {
    expect(DIFFICULTY_XP).toEqual({
      easy: 10,
      normal: 20,
      hard: 30,
      major: 50,
    });
  });

  it('matches GRD level thresholds for levels 1-10', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(250);
    expect(xpForLevel(4)).toBe(450);
    expect(xpForLevel(5)).toBe(700);
    expect(xpForLevel(6)).toBe(1000);
    expect(xpForLevel(10)).toBe(3200);
  });

  it('computes level 3 and remaining XP at 280 XP (GRD example)', () => {
    const progress = calculateLevelProgress(280);
    expect(progress.level).toBe(3);
    expect(progress.title).toBe('Explorer');
    expect(progress.xpNeededForNextLevel).toBe(170);
    expect(progress.progressPercent).toBe(15);
  });

  it('clamps negative XP safely to level 1 with 0 XP', () => {
    const progress = calculateLevelProgress(-50);
    expect(progress.level).toBe(1);
    expect(progress.totalXp).toBe(0);
    expect(progress.progressPercent).toBe(0);
  });
});
