import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './providers/AuthProvider';
import { LoadingScreen } from '../components/common/LoadingScreen';
import { AppShell } from '../components/layout/AppShell';

const WelcomeScreen = lazy(() =>
  import('../features/auth/WelcomeScreen').then((m) => ({ default: m.WelcomeScreen }))
);
const AuthScreen = lazy(() =>
  import('../features/auth/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const ProfileSetupScreen = lazy(() =>
  import('../features/auth/ProfileSetupScreen').then((m) => ({
    default: m.ProfileSetupScreen,
  }))
);
const HomePage = lazy(() =>
  import('../features/tasks/HomePage').then((m) => ({ default: m.HomePage }))
);
const SchedulePage = lazy(() =>
  import('../features/schedule/SchedulePage').then((m) => ({ default: m.SchedulePage }))
);
const ProgressPage = lazy(() =>
  import('../features/progress/ProgressPage').then((m) => ({ default: m.ProgressPage }))
);
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function ProtectedRoute({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <LoadingScreen />;
  }
  if (!user) {
    return <Navigate to="/welcome" replace />;
  }
  return children;
}

function PublicOnlyRoute({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <LoadingScreen />;
  }
  if (user) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function OnboardingGuard({ children }: { children: JSX.Element }) {
  const { profile, loading } = useAuth();
  if (loading) {
    return <LoadingScreen />;
  }
  if (profile && !profile.onboarding_completed) {
    return <Navigate to="/onboarding" replace />;
  }
  return children;
}

export function AppRouter() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Routes>
        <Route
          path="/welcome"
          element={
            <PublicOnlyRoute>
              <WelcomeScreen />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/auth"
          element={
            <PublicOnlyRoute>
              <AuthScreen />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute>
              <ProfileSetupScreen />
            </ProtectedRoute>
          }
        />

        <Route
          element={
            <ProtectedRoute>
              <OnboardingGuard>
                <AppShell />
              </OnboardingGuard>
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<HomePage />} />
          <Route path="/schedule" element={<SchedulePage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
