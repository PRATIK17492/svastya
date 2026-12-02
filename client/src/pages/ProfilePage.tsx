import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Accessibility,
  Bell,
  Check,
  Cloud,
  Database,
  Download,
  FileText,
  LogOut,
  Mail,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { ApiError, apiErrorMessage, apiFetch, clearGuestId } from '../lib/api';
import { requestNotificationPermission } from '../lib/push';
import { downloadJson, normalizeList } from '../lib/utils';
import type { FoodPreference, Language, UserProfile } from '../types';
import { AccessibilityPanel } from '../components/AccessibilityPanel';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  InfoNote,
  Input,
  PageHeader,
  Select,
  Toggle,
} from '../components/ui';

const AGE_RANGES = [
  ['', 'profile.agePreferNot'],
  ['under18', 'pref.ageUnder18'],
  ['18-24', 'pref.age18to24'],
  ['25-34', 'pref.age25to34'],
  ['35-44', 'pref.age35to44'],
  ['45-59', 'pref.age45to59'],
  ['60+', 'pref.age60plus'],
] as const;

const FOOD_PREFERENCES: Array<[FoodPreference, 'pref.vegetarian' | 'pref.eggetarian' | 'pref.nonVegetarian' | 'pref.vegan']> = [
  ['vegetarian', 'pref.vegetarian'],
  ['eggetarian', 'pref.eggetarian'],
  ['non_vegetarian', 'pref.nonVegetarian'],
  ['vegan', 'pref.vegan'],
];

const WIDGETS: Array<[string, 'dashboard.widgets.meals' | 'dashboard.widgets.hydration' | 'dashboard.widgets.activity' | 'dashboard.widgets.sleep' | 'dashboard.widgets.reminders' | 'dashboard.widgets.practices' | 'dashboard.widgets.charts' | 'dashboard.widgets.seasonal']> = [
  ['meals', 'dashboard.widgets.meals'],
  ['hydration', 'dashboard.widgets.hydration'],
  ['activity', 'dashboard.widgets.activity'],
  ['sleep', 'dashboard.widgets.sleep'],
  ['reminders', 'dashboard.widgets.reminders'],
  ['practices', 'dashboard.widgets.practices'],
  ['charts', 'dashboard.widgets.charts'],
  ['seasonal', 'dashboard.widgets.seasonal'],
];

interface ProfileForm {
  name: string;
  ageRange: string;
  region: string;
  language: Language;
  foodPreference: FoodPreference;
  allergies: string;
  dislikes: string;
  cuisines: string;
  activityPreferences: string;
  wakeTime: string;
  sleepTime: string;
  browserReminders: boolean;
  backgroundReminders: boolean;
  dashboardWidgets: string[];
}

function formFromProfile(profile: UserProfile): ProfileForm {
  return {
    name: profile.name ?? '',
    ageRange: profile.ageRange ?? '',
    region: profile.region ?? '',
    language: profile.language,
    foodPreference: profile.foodPreference,
    allergies: profile.allergies.join(', '),
    dislikes: profile.dislikes.join(', '),
    cuisines: profile.cuisines.join(', '),
    activityPreferences: profile.activityPreferences.join(', '),
    wakeTime: profile.wakeTime || '06:30',
    sleepTime: profile.sleepTime || '22:30',
    browserReminders: profile.reminderPreferences.browser,
    backgroundReminders: profile.reminderPreferences.background,
    dashboardWidgets: profile.dashboardWidgets ?? WIDGETS.map(([id]) => id),
  };
}

export function ProfilePage() {
  const { t, setLanguage } = useSettings();
  const { user, logout } = useAuth();
  const { config } = useConfig();
  const { profile, data, loading, updateProfile, deleteAllData } = useData();
  const navigate = useNavigate();
  const initialized = useRef(false);
  const [form, setForm] = useState<ProfileForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!profile || initialized.current) return;
    initialized.current = true;
    setForm(formFromProfile(profile));
  }, [profile]);

  const update = (patch: Partial<ProfileForm>) => {
    setForm((current) => (current ? { ...current, ...patch } : current));
  };

  const toggleWidget = (id: string, checked: boolean) => {
    if (!form) return;
    update({
      dashboardWidgets: checked
        ? [...form.dashboardWidgets, id]
        : form.dashboardWidgets.filter((value) => value !== id),
    });
  };

  const requestBrowserReminders = async (checked: boolean) => {
    if (!checked) {
      update({ browserReminders: false });
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.error(t('a11y.notSupported'));
      return;
    }
    try {
      const permission = await requestNotificationPermission();
      if (permission !== 'granted') {
        toast.error(t('reminders.notificationDeniedHelp'));
        return;
      }
      update({ browserReminders: true });
      toast.success(t('reminders.permissionGranted'));
    } catch (notifyError) {
      toast.error(apiErrorMessage(notifyError));
    }
  };

  const save = async () => {
    if (!form) return;
    if (!form.name.trim()) {
      setError(t('reminders.titleRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateProfile({
        name: form.name.trim(),
        ageRange: form.ageRange,
        region: form.region.trim(),
        language: form.language,
        foodPreference: form.foodPreference,
        allergies: normalizeList(form.allergies.split(',')),
        dislikes: normalizeList(form.dislikes.split(',')),
        cuisines: normalizeList(form.cuisines.split(',')),
        activityPreferences: normalizeList(form.activityPreferences.split(',')),
        wakeTime: form.wakeTime || '06:30',
        sleepTime: form.sleepTime || '22:30',
        reminderPreferences: {
          browser: form.browserReminders,
          background: form.backgroundReminders,
        },
        dashboardWidgets: form.dashboardWidgets.length > 0 ? form.dashboardWidgets : ['meals'],
        onboarded: true,
      });
      if (form.language !== profile?.language) setLanguage(form.language);
      toast.success(t('profile.profileSaved'));
    } catch (saveError) {
      setError(apiErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const exportData = () => {
    if (!profile) return;
    downloadJson(`svasthya-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      app: 'Svasthya',
      version: config?.version ?? '1.0.0',
      profile,
      data,
    });
    toast.success(t('profile.exportButton'));
  };

  const deleteEverything = async () => {
    if (!user) return;
    setDeleting(true);
    try {
      if (!user.isGuest) {
        try {
          await apiFetch<{ deleted: boolean }>('/account/delete', { method: 'POST' });
        } catch (accountError) {
          const message = apiErrorMessage(accountError);
          await deleteAllData().catch(() => undefined);
          await logout().catch(() => undefined);
          setDeleteOpen(false);
          toast.error(`${t('profile.accountDeletionUnavailable')} ${message}`);
          navigate('/login', { replace: true });
          return;
        }
        await deleteAllData().catch(() => undefined);
      } else {
        await deleteAllData();
        clearGuestId();
      }
      await logout().catch(() => undefined);
      setDeleteOpen(false);
      toast.success(t('profile.dataDeleted'));
      navigate(user.isGuest ? '/' : '/login', { replace: true });
    } catch (deleteError) {
      if (deleteError instanceof ApiError && deleteError.code === 'FIREBASE_ADMIN_NOT_CONFIGURED') {
        toast.error(t('profile.accountDeletionUnavailable'));
      } else {
        toast.error(apiErrorMessage(deleteError));
      }
    } finally {
      setDeleting(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate('/');
    } finally {
      setSigningOut(false);
      setSignOutOpen(false);
    }
  };

  if (loading && !profile) {
    return <div className="py-10 text-center text-sm text-ink-500">{t('common.loading')}</div>;
  }

  if (!profile || !form) {
    return (
      <div className="space-y-4">
        <PageHeader title={t('profile.title')} text={t('profile.subtitle')} />
        <InfoNote tone="warning">{t('profile.noProfile')}</InfoNote>
      </div>
    );
  }

  const capabilityItems = [
    { label: t('profile.aiConfigured'), ok: Boolean(config?.capabilities.ai), missing: t('profile.aiMissing') },
    { label: t('profile.firebaseConfigured'), ok: Boolean(config?.capabilities.firebaseClient), missing: t('profile.firebaseMissing') },
    { label: t('profile.pushConfigured'), ok: Boolean(config?.capabilities.webPush), missing: t('profile.pushMissing') },
  ];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('profile.eyebrow')} title={t('profile.title')} text={t('profile.subtitle')} />

      {error ? <InfoNote tone="warning">{error}</InfoNote> : null}

      <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <UserRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('profile.personalInfo')}</h2>
                <p className="mt-1 text-xs text-ink-500">{t('profile.languageNote')}</p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              <Input
                label={t('profile.name')}
                value={form.name}
                onChange={(event) => update({ name: event.target.value })}
                maxLength={80}
                autoComplete="name"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label={t('profile.email')} value={profile.email ?? ''} readOnly disabled />
                <Select label={t('profile.ageRange')} value={form.ageRange} onChange={(event) => update({ ageRange: event.target.value })}>
                  {AGE_RANGES.map(([value, key]) => <option key={value || 'none'} value={value}>{t(key)}</option>)}
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t('profile.region')}
                  value={form.region}
                  onChange={(event) => update({ region: event.target.value })}
                  maxLength={80}
                />
                <Select
                  label={t('profile.language')}
                  value={form.language}
                  onChange={(event) => {
                    const value = event.target.value as Language;
                    update({ language: value });
                    setLanguage(value);
                  }}
                >
                  <option value="en">{t('common.english')}</option>
                  <option value="hi">{t('common.hindi')}</option>
                  <option value="kn">{t('common.kannada')}</option>
                </Select>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold text-ink-950">{t('profile.preferences')}</h2>
            <div className="mt-4 space-y-3">
              <Select
                label={t('profile.foodPreference')}
                value={form.foodPreference}
                onChange={(event) => update({ foodPreference: event.target.value as FoodPreference })}
              >
                {FOOD_PREFERENCES.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
              </Select>
              <Input
                label={t('profile.allergies')}
                hint={t('profile.allergiesHint')}
                value={form.allergies}
                onChange={(event) => update({ allergies: event.target.value })}
              />
              <Input label={t('profile.dislikes')} value={form.dislikes} onChange={(event) => update({ dislikes: event.target.value })} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label={t('profile.cuisines')} value={form.cuisines} onChange={(event) => update({ cuisines: event.target.value })} />
                <Input
                  label={t('profile.activityPreferences')}
                  value={form.activityPreferences}
                  onChange={(event) => update({ activityPreferences: event.target.value })}
                />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold text-ink-950">{t('profile.routine')}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Input label={t('profile.wakeTime')} type="time" value={form.wakeTime} onChange={(event) => update({ wakeTime: event.target.value })} />
              <Input label={t('profile.sleepTime')} type="time" value={form.sleepTime} onChange={(event) => update({ sleepTime: event.target.value })} />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-100 bg-ink-50/60 p-3">
              <div>
                <p className="text-sm font-semibold text-ink-800">{t('profile.selectedPractices')}</p>
                <p className="text-xs text-ink-500">{t('profile.practicesCount', { count: profile.selectedPractices.length })}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate('/living')}>
                {t('dashboard.choosePractices')}
              </Button>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold text-ink-950">{t('profile.dashboard')}</h2>
            <p className="mt-1 text-xs text-ink-500">{t('profile.dashboardText')}</p>
            <div className="mt-2 grid gap-1 sm:grid-cols-2">
              {WIDGETS.map(([id, key]) => (
                <Checkbox
                  key={id}
                  label={t(key)}
                  checked={form.dashboardWidgets.includes(id)}
                  onChange={(event) => toggleWidget(id, event.target.checked)}
                />
              ))}
            </div>
          </Card>

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setForm(formFromProfile(profile))} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => void save()} loading={saving}>
              <Check className="h-4 w-4" aria-hidden="true" />
              {t('profile.save')}
            </Button>
          </div>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-base font-bold text-ink-950">{t('profile.account')}</h2>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                {user?.isGuest ? <UserRound className="h-5 w-5" /> : <Mail className="h-5 w-5" />}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink-900">{user?.isGuest ? t('profile.guestMode') : user?.email}</p>
                <p className="truncate text-xs text-ink-500">{user?.isGuest ? t('profile.storageLocal') : t('profile.storageFirebase')}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="neutral"><Database className="h-3 w-3" />{profile.uid.slice(0, 8)}…</Badge>
              <Badge tone={user?.isGuest ? 'amber' : 'brand'}>{user?.isGuest ? t('profile.storageLocal') : t('profile.storageFirebase')}</Badge>
            </div>
            <Button variant="outline" className="mt-4 w-full" onClick={() => setSignOutOpen(true)}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {t('profile.signOut')}
            </Button>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink-950">
              <Bell className="h-4 w-4 text-brand-700" aria-hidden="true" />
              {t('profile.reminders')}
            </h2>
            <div className="mt-2 divide-y divide-ink-100">
              <Toggle
                checked={form.browserReminders}
                onChange={(checked) => void requestBrowserReminders(checked)}
                label={t('profile.browserReminders')}
                description={t('reminders.notificationText')}
              />
              <Toggle
                checked={form.backgroundReminders}
                onChange={(checked) => update({ backgroundReminders: checked })}
                label={t('profile.backgroundReminders')}
                description={t('reminders.backgroundText')}
              />
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink-950">
              <Accessibility className="h-4 w-4 text-brand-700" aria-hidden="true" />
              {t('profile.accessibility')}
            </h2>
            <div className="mt-3">
              <AccessibilityPanel className="border-0 p-0 shadow-none" />
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold text-ink-950">{t('profile.exportData')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('profile.exportText')}</p>
            <Button variant="outline" className="mt-3 w-full" onClick={exportData}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('profile.exportButton')}
            </Button>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink-950">
              <Cloud className="h-4 w-4 text-brand-700" aria-hidden="true" />
              {t('profile.configNotice')}
            </h2>
            <ul className="mt-3 space-y-1.5">
              {capabilityItems.map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-600">{item.label}</span>
                  <Badge tone={item.ok ? 'brand' : 'neutral'}>
                    {item.ok ? <Check className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                    {item.ok ? t('common.on') : item.missing}
                  </Badge>
                </li>
              ))}
            </ul>
            {!config?.capabilities.firebaseAdmin ? <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{t('config.adminText')}</p> : null}
          </Card>

          <Card className="p-5">
            <h2 className="text-base font-bold text-ink-950">{t('profile.appInfo')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('profile.notMedical')}</p>
            <p className="mt-2 text-xs text-ink-500">{t('profile.version')}: {config?.version ?? '1.0.0'}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/privacy" className="inline-flex">
                <Button variant="outline" size="sm"><FileText className="h-4 w-4" />{t('profile.viewPrivacy')}</Button>
              </Link>
              <Button variant="ghost" size="sm" onClick={() => navigate('/onboarding')}>{t('profile.onboardingLink')}</Button>
            </div>
          </Card>

          <Card className="border-red-200 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-red-900">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('profile.dangerZone')}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-600">{t('profile.deleteText')}</p>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{user?.isGuest ? t('profile.deleteGuestNote') : t('profile.deleteWarning')}</p>
            <Button variant="danger" className="mt-3 w-full" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('profile.deleteButton')}
            </Button>
          </Card>

          <p className="text-center text-[11px] leading-relaxed text-ink-500">{t('profile.under18Note')}</p>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void deleteEverything()}
        title={t('profile.deleteConfirmTitle')}
        description={`${t('profile.deleteConfirmText')} ${user?.isGuest ? t('profile.dangerGuest') : t('profile.deleteWarning')}`}
        confirmLabel={t('profile.deleteAnyway')}
        cancelLabel={t('common.cancel')}
        busy={deleting}
        danger
      />

      <ConfirmDialog
        open={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        onConfirm={() => void signOut()}
        title={t('profile.signOut')}
        description={t('profile.signOutConfirm')}
        confirmLabel={t('profile.signOut')}
        cancelLabel={t('common.cancel')}
        busy={signingOut}
      />
    </div>
  );
}
