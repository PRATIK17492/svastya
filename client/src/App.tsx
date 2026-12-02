import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PublicLayout } from './components/layout/PublicLayout';
import { AppShell } from './components/layout/AppShell';
import { RequireOnboarded, RequireSession } from './components/RouteGuards';
import { ScrollToTop } from './components/ScrollToTop';
import { LoadingBlock } from './components/ui';
import { useSettings } from './contexts/SettingsContext';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { NotFoundPage } from './pages/NotFoundPage';

// The authenticated module pages are split into their own chunks. This keeps
// the initial landing/onboarding download small while still loading instantly
// after sign-in.
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
);
const NutritionPage = lazy(() =>
  import('./pages/NutritionPage').then((module) => ({ default: module.NutritionPage })),
);
const DietPlannerPage = lazy(() =>
  import('./pages/DietPlannerPage').then((module) => ({ default: module.DietPlannerPage })),
);
const HealthyLivingPage = lazy(() =>
  import('./pages/HealthyLivingPage').then((module) => ({ default: module.HealthyLivingPage })),
);
const SeasonalWellnessPage = lazy(() =>
  import('./pages/SeasonalWellnessPage').then((module) => ({ default: module.SeasonalWellnessPage })),
);
const ActivityTrackerPage = lazy(() =>
  import('./pages/ActivityTrackerPage').then((module) => ({ default: module.ActivityTrackerPage })),
);
const SmartRemindersPage = lazy(() =>
  import('./pages/SmartRemindersPage').then((module) => ({ default: module.SmartRemindersPage })),
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((module) => ({ default: module.AssistantPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })),
);

function PageSuspense({ children }: { children: ReactNode }) {
  const { t } = useSettings();
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center p-6">
          <LoadingBlock label={t('common.loading')} />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<LandingPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route path="login" element={<LoginPage />} />

        <Route element={<RequireSession />}>
          <Route path="onboarding" element={<OnboardingPage />} />
          <Route element={<RequireOnboarded />}>
            <Route element={<AppShell />}>
              <Route path="dashboard" element={<PageSuspense><DashboardPage /></PageSuspense>} />
              <Route path="nutrition" element={<PageSuspense><NutritionPage /></PageSuspense>} />
              <Route path="diet" element={<PageSuspense><DietPlannerPage /></PageSuspense>} />
              <Route path="living" element={<PageSuspense><HealthyLivingPage /></PageSuspense>} />
              <Route path="seasonal" element={<PageSuspense><SeasonalWellnessPage /></PageSuspense>} />
              <Route path="activity" element={<PageSuspense><ActivityTrackerPage /></PageSuspense>} />
              <Route path="reminders" element={<PageSuspense><SmartRemindersPage /></PageSuspense>} />
              <Route path="assistant" element={<PageSuspense><AssistantPage /></PageSuspense>} />
              <Route path="profile" element={<PageSuspense><ProfilePage /></PageSuspense>} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </>
  );
}
