import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { offlineTaskCache } from '../../lib/offlineDb';
import { isSupabaseConfigured, supabase } from '../../lib/supabaseClient';
import { authService, type ProfileUpdateInput } from '../../services/authService';
import type { Profile, UserStats } from '../../types/domain';
import { useTheme } from './ThemeProvider';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  stats: UserStats | null;
  loading: boolean;
  isConfigured: boolean;
  refreshProfile: () => Promise<void>;
  updateProfile: (updates: ProfileUpdateInput) => Promise<Profile>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const loadAccountData = useCallback(
    async (userId: string) => {
      try {
        await authService.ensureBootstrap();
        const [loadedProfile, loadedStats] = await Promise.all([
          authService.getProfile(userId),
          authService.getUserStats(userId),
        ]);
        setProfile(loadedProfile);
        setStats(loadedStats);
        if (loadedStats) {
          void offlineTaskCache.saveStats(loadedStats).catch(() => {});
        }
        if (loadedProfile?.theme) {
          setTheme(loadedProfile.theme);
        }
      } catch {
        // Offline fallback: load last cached user stats from IndexedDB if available
        try {
          const cached = await offlineTaskCache.getStats(userId);
          if (cached) setStats(cached);
        } catch {
          // Ignore IndexedDB error
        }
      }
    },
    [setTheme]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setUser(data.session?.user ?? null);
        if (data.session?.user) {
          return loadAccountData(data.session.user.id);
        }
        return undefined;
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (nextSession?.user) {
        void loadAccountData(nextSession.user.id);
      } else {
        setProfile(null);
        setStats(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadAccountData]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await loadAccountData(user.id);
  }, [loadAccountData, user]);

  const updateProfile = useCallback(
    async (updates: ProfileUpdateInput): Promise<Profile> => {
      if (!user) {
        throw new Error('Authentication required');
      }
      const updated = await authService.updateProfile(user.id, updates);
      setProfile(updated);
      if (updated.theme) {
        setTheme(updated.theme);
      }
      return updated;
    },
    [setTheme, user]
  );

  const signOut = useCallback(async () => {
    const previousUserId = user?.id;
    if (isSupabaseConfigured) {
      await authService.signOut();
    }
    if (previousUserId) {
      await offlineTaskCache.clearCachedViewsForUser(previousUserId).catch(() => {});
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    setStats(null);
  }, [user?.id]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile,
      stats,
      loading,
      isConfigured: isSupabaseConfigured,
      refreshProfile,
      updateProfile,
      signOut,
    }),
    [loading, profile, refreshProfile, session, signOut, stats, updateProfile, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
