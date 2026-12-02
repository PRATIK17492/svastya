import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Accessibility,
  Activity,
  Bell,
  Camera,
  ChevronDown,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  Sparkles,
  UserRound,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useConfig } from '../../contexts/ConfigContext';
import { useData } from '../../contexts/DataContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useReminderNotifications } from '../../hooks/useReminderNotifications';
import { initials } from '../../lib/utils';
import type { TranslationKey } from '../../i18n';
import { Badge, Button, ConfirmDialog, IconButton, Modal } from '../ui';
import { LanguageSelect } from '../LanguageSelect';
import { BrandLogo } from './PublicLayout';
import { AccessibilityPanel } from '../AccessibilityPanel';

interface NavItem {
  to: string;
  label: TranslationKey;
  icon: LucideIcon;
}

const NAV_GROUPS: Array<{ label: TranslationKey; items: NavItem[] }> = [
  {
    label: 'nav.groupExplore',
    items: [
      { to: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard },
      { to: '/nutrition', label: 'nav.aiNutrition', icon: Camera },
      { to: '/diet', label: 'nav.dietPlanner', icon: UtensilsCrossed },
      { to: '/living', label: 'nav.healthyLiving', icon: Leaf },
      { to: '/seasonal', label: 'nav.seasonal', icon: Sparkles },
    ],
  },
  {
    label: 'nav.groupDaily',
    items: [
      { to: '/activity', label: 'nav.activity', icon: Activity },
      { to: '/reminders', label: 'nav.reminders', icon: Bell },
      { to: '/assistant', label: 'nav.assistant', icon: MessageCircle },
    ],
  },
  {
    label: 'nav.groupSupport',
    items: [{ to: '/profile', label: 'nav.profile', icon: UserRound }],
  },
];

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useSettings();
  return (
    <nav className="space-y-5" aria-label={t('nav.menu')}>
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">{t(group.label)}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                        isActive
                          ? 'bg-brand-50 text-brand-900 ring-1 ring-inset ring-brand-200'
                          : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900'
                      }`
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span className="truncate">{t(item.label)}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell() {
  const { t } = useSettings();
  const { user, logout } = useAuth();
  const { profile, data } = useData();
  const { apiReachable, loading: configLoading, error: configError, refresh } = useConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [a11yOpen, setA11yOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useReminderNotifications(data.reminders, profile?.uid);

  useEffect(() => {
    setDrawerOpen(false);
    setUserMenu(false);
  }, [location.pathname]);

  const pageLabel = useMemo(() => {
    const match = NAV_GROUPS.flatMap((group) => group.items).find((item) => location.pathname.startsWith(item.to));
    return match ? t(match.label) : t('brand.name');
  }, [location.pathname, t]);

  const displayName = profile?.name || user?.name || t('common.guest');

  const doLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/');
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[var(--page-bg)]">
      <a href="#app-main" className="skip-link">{t('common.open')} content</a>

      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-r border-ink-100 bg-white lg:flex">
        <div className="px-5 py-5">
          <BrandLogo />
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
          <NavList />
        </div>
        <div className="border-t border-ink-100 p-4">
          <div className="rounded-xl bg-brand-50 p-3">
            <p className="text-xs font-bold text-brand-900">{t('brand.tagline')}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-brand-800/80">{t('common.medicalDisclaimer')}</p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {!configLoading && !apiReachable ? (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-950">
            <span className="font-semibold">{configError ?? t('errors.network')}</span>{' '}
            <button type="button" onClick={() => void refresh()} className="font-bold underline underline-offset-2">
              {t('common.retry')}
            </button>
          </div>
        ) : null}

        <header className="sticky top-0 z-30 border-b border-ink-100 bg-white/90 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-ink-200 text-ink-700 lg:hidden"
                aria-label={t('nav.menu')}
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="truncate text-sm font-bold text-ink-900 sm:text-base">{pageLabel}</span>
              {user?.isGuest ? <Badge tone="amber" className="hidden sm:inline-flex">{t('common.guest')}</Badge> : null}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <LanguageSelect className="hidden sm:inline-flex" />
              <IconButton label={t('a11y.settings')} onClick={() => setA11yOpen(true)} variant="ghost">
                <Accessibility className="h-5 w-5" aria-hidden="true" />
              </IconButton>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenu((value) => !value)}
                  className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white py-1.5 pl-1.5 pr-2 text-left hover:bg-ink-50"
                  aria-expanded={userMenu}
                  aria-haspopup="menu"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-100 text-xs font-bold text-brand-900">
                    {initials(displayName)}
                  </span>
                  <span className="hidden max-w-32 truncate text-xs font-semibold text-ink-800 sm:block">{displayName}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
                </button>
                {userMenu ? (
                  <div className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-ink-100 bg-white p-2 shadow-lift" role="menu">
                    <div className="px-3 py-2">
                      <p className="truncate text-sm font-bold text-ink-900">{displayName}</p>
                      <p className="truncate text-xs text-ink-500">
                        {user?.isGuest ? t('auth.guestSession') : user?.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigate('/profile')}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50"
                    >
                      <Settings className="h-4 w-4" aria-hidden="true" /> {t('nav.profile')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setUserMenu(false); setLogoutOpen(true); }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" /> {t('nav.logout')}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main id="app-main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label={t('nav.closeMenu')}
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-ink-950/40"
          />
          <div className="relative flex h-full w-[85%] max-w-xs flex-col bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-ink-100 px-4 py-4">
              <BrandLogo compact />
              <IconButton label={t('nav.closeMenu')} onClick={() => setDrawerOpen(false)}>
                <X className="h-5 w-5" />
              </IconButton>
            </div>
            <div className="scrollbar-thin flex-1 overflow-y-auto px-3 py-4">
              <NavList onNavigate={() => setDrawerOpen(false)} />
              <div className="mt-5 border-t border-ink-100 pt-4">
                <LanguageSelect />
              </div>
            </div>
            <div className="border-t border-ink-100 p-4">
              <Button variant="outline" className="w-full" onClick={() => { setDrawerOpen(false); setLogoutOpen(true); }}>
                <LogOut className="h-4 w-4" aria-hidden="true" /> {t('nav.logout')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <Modal open={a11yOpen} onClose={() => setA11yOpen(false)} title={t('a11y.settings')} size="md">
        <AccessibilityPanel className="border-0 p-0 shadow-none" />
      </Modal>

      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={() => void doLogout()}
        title={t('nav.logout')}
        description={t('auth.logoutConfirm')}
        confirmLabel={t('nav.logout')}
        cancelLabel={t('common.cancel')}
        busy={loggingOut}
        danger
      />
    </div>
  );
}
