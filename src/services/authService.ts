import { getSupabaseClient } from '../lib/supabaseClient';
import type { Profile, ThemeMode, UserStats } from '../types/domain';

export interface SignUpInput {
  email: string;
  password: string;
  displayName?: string;
}

export interface ProfileUpdateInput {
  display_name?: string;
  timezone?: string;
  theme?: ThemeMode;
  preferred_language?: string;
  onboarding_completed?: boolean;
}

export function getDetectedTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const authService = {
  async signInWithEmail(email: string, password: string) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    return data;
  },

  async signUpWithEmail({ email, password, displayName }: SignUpInput) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth`,
        data: displayName?.trim() ? { display_name: displayName.trim() } : undefined,
      },
    });
    if (error) throw error;
    return data;
  },

  async signInWithGoogle() {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/`,
      },
    });
    if (error) throw error;
    return data;
  },

  async resetPassword(email: string) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth?mode=update-password`,
    });
    if (error) throw error;
  },

  async updatePassword(newPassword: string) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  },

  async signOut() {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  async ensureBootstrap() {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('ensure_user_bootstrap');
    if (error) {
      // Non-fatal if trigger already created rows or RPC is not yet deployed during initial setup.
      return;
    }
  },

  async getProfile(userId: string): Promise<Profile | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw error;
    return data as Profile | null;
  },

  async updateProfile(userId: string, updates: ProfileUpdateInput): Promise<Profile> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('*')
      .single();

    if (error) throw error;
    return data as Profile;
  },

  async getUserStats(userId: string): Promise<UserStats | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_stats')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    return data as UserStats | null;
  },
};
