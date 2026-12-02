import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Compass, House, ShieldCheck } from 'lucide-react';
import { useSettings } from '../contexts/SettingsContext';
import { Badge, Button, Card } from '../components/ui';

export function NotFoundPage() {
  const { t } = useSettings();
  const location = useLocation();

  return (
    <div className="hero-wash flex min-h-[70vh] items-center px-4 py-14 sm:px-6">
      <Card className="mx-auto w-full max-w-2xl p-7 text-center sm:p-10">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Compass className="h-8 w-8" aria-hidden="true" />
        </span>
        <Badge tone="neutral" className="mt-5">404</Badge>
        <h1 className="mt-3 text-3xl font-bold text-ink-950 sm:text-4xl">{t('errors.notFound')}</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-600">
          {t('common.tryAgain')}
        </p>
        <p className="mx-auto mt-2 max-w-md break-all rounded-lg bg-ink-50 px-3 py-2 font-mono text-[11px] text-ink-500">
          {location.pathname}
        </p>

        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Link to="/">
            <Button>
              <House className="h-4 w-4" aria-hidden="true" />
              {t('nav.backHome')}
            </Button>
          </Link>
          <Link to="/dashboard">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('nav.dashboard')}
            </Button>
          </Link>
          <Link to="/privacy">
            <Button variant="ghost">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {t('profile.privacy')}
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
