import { getSupabaseClient } from '../lib/supabaseClient';
import type { Achievement, UserAchievement, XpTransaction } from '../types/domain';

export interface AchievementWithStatus extends Achievement {
  unlocked: boolean;
  unlockedAt: string | null;
}

export const progressService = {
  async getAchievementsWithStatus(userId: string): Promise<AchievementWithStatus[]> {
    const supabase = getSupabaseClient();
    const [{ data: catalog, error: catErr }, { data: unlocked, error: unlErr }] =
      await Promise.all([
        supabase
          .from('achievements')
          .select('*')
          .eq('is_active', true)
          .order('requirement_value', { ascending: true }),
        supabase
          .from('user_achievements')
          .select('*')
          .eq('user_id', userId),
      ]);

    if (catErr) throw catErr;
    if (unlErr) throw unlErr;

    const unlockedMap = new Map<string, UserAchievement>();
    for (const row of (unlocked ?? []) as UserAchievement[]) {
      unlockedMap.set(row.achievement_id, row);
    }

    return ((catalog ?? []) as Achievement[]).map((ach) => {
      const match = unlockedMap.get(ach.id);
      return {
        ...ach,
        unlocked: Boolean(match),
        unlockedAt: match?.unlocked_at ?? null,
      };
    });
  },

  async getXpHistory(userId: string, limit = 25): Promise<XpTransaction[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('xp_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return (data ?? []) as XpTransaction[];
  },

  async updateRestDays(userId: string, restDays: number[]): Promise<number[]> {
    const clean = Array.from(
      new Set(restDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    ).sort((a, b) => a - b);

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('profiles')
      .update({ rest_days: clean })
      .eq('id', userId);

    if (error) throw error;
    return clean;
  },
};
