import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { Button, ErrorState, LoadingBlock } from './ui';

export function RequireSession() {
  const { user, loading } = useAuth();
  const { t } = useSettings();
  const location = useLocation();

  if (loading) return <div className="mx-auto max-w-md p-10"><LoadingBlock label={t('common.loading')} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function RequireOnboarded() {
  const { profile, loading, error } = useData();
  const { t } = useSettings();

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center p-6">
        <LoadingBlock label={t('common.loading')} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-6">
        <ErrorState title={t('common.error')} message={error} onRetry={() => window.location.reload()} />
        <Button variant="outline" onClick={() => window.location.reload()}>{t('common.retry')}</Button>
      </div>
    );
  }
  if (!profile) return <Navigate to="/onboarding" replace />;
  if (!profile.onboarded) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}
