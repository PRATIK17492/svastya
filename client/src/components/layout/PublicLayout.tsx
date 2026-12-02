import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowRight, Menu, X } from 'lucide-react';
import { useSettings } from '../../contexts/SettingsContext';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../ui';
import { LanguageSelect } from '../LanguageSelect';

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  const { t } = useSettings();
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 rounded-lg" aria-label={t('brand.name')}>
      <img src="/logo.svg" alt="" className="h-9 w-9" width={36} height={36} />
      <span className={compact ? 'sr-only sm:not-sr-only' : ''}>
        <span className="block text-lg font-bold leading-none tracking-tight text-ink-950">{t('brand.name')}</span>
        <span className="mt-0.5 block text-[10px] font-medium leading-none text-ink-500">AI · wellness · sustainability</span>
      </span>
    </Link>
  );
}

export function PublicLayout() {
  const { t } = useSettings();
  const { user } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const nav = [
    { href: '/#features', label: t('landing.featureEyebrow') },
    { href: '/#how-it-works', label: t('landing.howEyebrow') },
    { href: '/#languages', label: t('common.language') },
    { href: '/#privacy', label: t('profile.privacy') },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--page-bg)]">
      <a href="#main-content" className="skip-link">{t('common.open')} content</a>
      <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <BrandLogo compact />
          <nav className="hidden items-center gap-1 lg:flex" aria-label={t('nav.groupExplore')}>
            {nav.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-ink-600 hover:bg-ink-50 hover:text-ink-900"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSelect className="hidden sm:inline-flex" />
            {user ? (
              <Link
                to="/dashboard"
                className="hidden min-h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white shadow-soft hover:bg-brand-700 sm:inline-flex"
              >
                {t('nav.dashboard')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <Link to="/login" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-ink-50 sm:block">
                {t('nav.login')}
              </Link>
            )}
            <Link
              to={user ? '/dashboard' : '/login'}
              className="hidden min-h-9 items-center rounded-lg border border-ink-200 px-3 py-1.5 text-sm font-semibold text-ink-800 hover:bg-ink-50 sm:inline-flex"
            >
              {user ? t('landing.finalCta') : t('landing.ctaSecondary')}
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-ink-200 text-ink-700 lg:hidden"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? t('nav.closeMenu') : t('nav.menu')}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menuOpen ? (
          <div className="border-t border-ink-100 bg-white px-4 pb-4 pt-2 lg:hidden">
            <nav className="grid gap-1" aria-label={t('nav.groupExplore')}>
              {nav.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-ink-50"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <LanguageSelect />
              <Link to={user ? '/dashboard' : '/login'} className="min-h-10 flex-1 rounded-lg bg-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-white">
                {user ? t('nav.dashboard') : t('nav.login')}
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-ink-100 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <BrandLogo />
            <p className="mt-4 max-w-md text-sm leading-relaxed text-ink-600">{t('landing.footerText')}</p>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-ink-500">{t('landing.footerDisclaimer')}</p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{t('nav.groupExplore')}</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li><a href="/#features" className="text-ink-700 hover:text-brand-700">{t('landing.featureTitle')}</a></li>
              <li><a href="/#how-it-works" className="text-ink-700 hover:text-brand-700">{t('landing.howTitle')}</a></li>
              <li><Link to="/privacy" className="text-ink-700 hover:text-brand-700">{t('profile.privacy')}</Link></li>
              <li><Link to={user ? '/dashboard' : '/login'} className="text-ink-700 hover:text-brand-700">{user ? t('nav.dashboard') : t('nav.login')}</Link></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{t('common.language')}</p>
            <div className="mt-3"><LanguageSelect /></div>
            <p className="mt-4 text-xs leading-relaxed text-ink-500">{t('common.medicalDisclaimer')}</p>
          </div>
        </div>
        <div className="border-t border-ink-100 py-4 text-center text-xs text-ink-500">
          © {new Date().getFullYear()} {t('brand.name')}. {t('landing.footerDisclaimer')}
        </div>
      </footer>
    </div>
  );
}
