import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  Bell,
  BellOff,
  CalendarDays,
  Check,
  Clock,
  History,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { apiErrorMessage } from '../lib/api';
import {
  getExistingPushSubscription,
  isBackgroundPushMarked,
  markBackgroundPush,
  pushSupported,
  removePushSubscription,
  requestNotificationPermission,
  sendTestPush,
  subscribeToPush,
  syncPushSchedule,
  unsubscribePushSchedule,
} from '../lib/push';
import {
  nextOccurrence,
  occurrencesForDate,
  todaysMissed,
  todaysUpcoming,
} from '../lib/reminders';
import { dayName, displayDate, displayTime, todayISO } from '../lib/utils';
import type {
  Reminder,
  ReminderCategory,
  ReminderHistory,
  ReminderRepeat,
} from '../types';
import { ReminderIcon } from '../components/ContentIcon';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  InfoNote,
  Input,
  Modal,
  PageHeader,
  Select,
  StatCard,
  Textarea,
  Toggle,
} from '../components/ui';

const REPEAT_OPTIONS: Array<{ id: ReminderRepeat; key: 'reminders.once' | 'reminders.daily' | 'reminders.weekly' | 'reminders.weekdays' | 'reminders.custom' }> = [
  { id: 'once', key: 'reminders.once' },
  { id: 'daily', key: 'reminders.daily' },
  { id: 'weekly', key: 'reminders.weekly' },
  { id: 'weekdays', key: 'reminders.weekdays' },
  { id: 'custom', key: 'reminders.custom' },
];

const CATEGORY_OPTIONS: Array<{ id: ReminderCategory; key: 'reminders.categoryMedicine' | 'reminders.categoryWater' | 'reminders.categoryMeal' | 'reminders.categoryExercise' | 'reminders.categorySleep' | 'reminders.categoryRoutine' | 'reminders.categorySeasonal' | 'reminders.categoryCustom' }> = [
  { id: 'medicine', key: 'reminders.categoryMedicine' },
  { id: 'water', key: 'reminders.categoryWater' },
  { id: 'meal', key: 'reminders.categoryMeal' },
  { id: 'exercise', key: 'reminders.categoryExercise' },
  { id: 'sleep', key: 'reminders.categorySleep' },
  { id: 'routine', key: 'reminders.categoryRoutine' },
  { id: 'seasonal', key: 'reminders.categorySeasonal' },
  { id: 'custom', key: 'reminders.categoryCustom' },
];

interface ReminderForm {
  id: string | null;
  title: string;
  description: string;
  category: ReminderCategory;
  times: string[];
  repeat: ReminderRepeat;
  days: number[];
  startDate: string;
  endDate: string;
  browser: boolean;
  enabled: boolean;
}

function emptyForm(): ReminderForm {
  const now = new Date();
  return {
    id: null,
    title: '',
    description: '',
    category: 'custom',
    times: [`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`],
    repeat: 'daily',
    days: [now.getDay()],
    startDate: todayISO(),
    endDate: '',
    browser: false,
    enabled: true,
  };
}

export function SmartRemindersPage() {
  const { t, language } = useSettings();
  const { user } = useAuth();
  const { config, push } = useConfig();
  const { profile, data, addRecord, updateRecord, removeRecord, updateProfile } = useData();
  const uid = user?.uid ?? null;

  const [form, setForm] = useState<ReminderForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Reminder | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [backgroundOn, setBackgroundOn] = useState(false);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const now = new Date();
  const historyKeys = useMemo(
    () => new Set(data.reminderHistory.map((entry) => `${entry.reminderId}:${entry.scheduledDate}:${entry.scheduledTime}`)),
    [data.reminderHistory],
  );
  const upcoming = useMemo(() => todaysUpcoming(data.reminders, now), [data.reminders, now]);
  const missed = useMemo(() => todaysMissed(data.reminders, historyKeys, now), [data.reminders, historyKeys, now]);
  const sortedReminders = useMemo(() => {
    return [...data.reminders].sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      const aNext = nextOccurrence(a)?.at.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bNext = nextOccurrence(b)?.at.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aNext - bNext;
    });
  }, [data.reminders]);
  const history = useMemo(
    () => [...data.reminderHistory].sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '')).slice(0, 16),
    [data.reminderHistory],
  );

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const restore = async () => {
      if (!isBackgroundPushMarked(uid)) {
        if (active) setBackgroundOn(false);
        return;
      }
      const subscription = await getExistingPushSubscription();
      if (!active) return;
      if (subscription) {
        setBackgroundOn(true);
      } else {
        markBackgroundPush(uid, false);
        setBackgroundOn(false);
      }
    };
    void restore();
    return () => {
      active = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || !backgroundOn || !push?.enabled) return;
    const timer = window.setTimeout(() => {
      syncPushSchedule(data.reminders)
        .then(() => setSyncError(null))
        .catch((error) => setSyncError(apiErrorMessage(error)));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [data.reminders, backgroundOn, push?.enabled, uid]);

  const requestPermission = async () => {
    setPermissionBusy(true);
    try {
      const result = await requestNotificationPermission();
      setPermission(result);
      if (result === 'granted') {
        if (profile) {
          await updateProfile({
            reminderPreferences: { ...profile.reminderPreferences, browser: true },
          }).catch(() => undefined);
        }
        toast.success(t('reminders.permissionGranted'));
      } else if (result === 'denied') {
        toast.error(t('reminders.notificationDeniedHelp'));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('a11y.notSupported'));
    } finally {
      setPermissionBusy(false);
    }
  };

  const testNotification = async () => {
    if (permission !== 'granted') {
      toast.error(t('reminders.permissionDefault'));
      return;
    }
    try {
      const subscription = backgroundOn ? await getExistingPushSubscription() : null;
      if (push?.enabled && subscription) {
        const json = subscription.toJSON();
        if (json.endpoint) {
          await sendTestPush(json.endpoint);
          toast.success(t('reminders.testSent'));
          return;
        }
      }
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(t('reminders.testTitle'), {
          body: t('reminders.testBody'),
          icon: '/logo.svg',
          badge: '/logo.svg',
          tag: 'svasthya-test-local',
        });
      } else {
        new Notification(t('reminders.testTitle'), {
          body: t('reminders.testBody'),
          icon: '/logo.svg',
        });
      }
      toast.success(t('reminders.testSent'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  };

  const enableBackground = async () => {
    if (!uid) return;
    if (!push?.enabled || !push.publicKey) {
      toast.error(t('reminders.backgroundUnavailable'));
      return;
    }
    if (!pushSupported()) {
      toast.error(t('a11y.notSupported'));
      return;
    }
    setBackgroundBusy(true);
    setSyncError(null);
    try {
      const subscription = await subscribeToPush(push.publicKey);
      try {
        const response = await syncPushSchedule(data.reminders);
        if (!response.backgroundDelivery) {
          throw new Error(t('reminders.backgroundUnavailable'));
        }
      } catch (error) {
        await subscription.unsubscribe().catch(() => undefined);
        throw error;
      }
      markBackgroundPush(uid, true);
      setBackgroundOn(true);
      setPermission(Notification.permission);
      if (profile) {
        await updateProfile({
          reminderPreferences: { ...profile.reminderPreferences, background: true },
        }).catch(() => undefined);
      }
      toast.success(t('reminders.backgroundSynced'));
    } catch (error) {
      setSyncError(apiErrorMessage(error));
      toast.error(t('reminders.backgroundSyncFailed'));
    } finally {
      setBackgroundBusy(false);
    }
  };

  const disableBackground = async () => {
    if (!uid) return;
    setBackgroundBusy(true);
    try {
      const subscription = await getExistingPushSubscription();
      if (subscription) {
        const endpoint = subscription.toJSON().endpoint;
        if (endpoint) {
          await unsubscribePushSchedule(endpoint).catch(() => undefined);
        }
        await removePushSubscription();
      }
      markBackgroundPush(uid, false);
      setBackgroundOn(false);
      if (profile) {
        await updateProfile({
          reminderPreferences: { ...profile.reminderPreferences, background: false },
        }).catch(() => undefined);
      }
      toast.success(t('reminders.backgroundUnavailable'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setBackgroundBusy(false);
    }
  };

  const openNew = () => {
    setForm(emptyForm());
    setFormError(null);
  };

  const openEdit = (reminder: Reminder) => {
    setForm({
      id: reminder.id,
      title: reminder.title,
      description: reminder.description,
      category: reminder.category,
      times: reminder.times.length > 0 ? reminder.times : ['08:00'],
      repeat: reminder.repeat,
      days: reminder.days,
      startDate: reminder.startDate,
      endDate: reminder.endDate ?? '',
      browser: reminder.notification.browser,
      enabled: reminder.enabled,
    });
    setFormError(null);
  };

  const updateForm = (patch: Partial<ReminderForm>) => {
    setForm((current) => (current ? { ...current, ...patch } : current));
  };

  const save = async () => {
    if (!form) return;
    const title = form.title.trim();
    if (!title) {
      setFormError(t('reminders.titleRequired'));
      return;
    }
    const times = Array.from(new Set(form.times.filter((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)))).sort();
    if (times.length === 0) {
      setFormError(t('reminders.timesRequired'));
      return;
    }
    if ((form.repeat === 'weekly' || form.repeat === 'custom') && form.days.length === 0) {
      setFormError(t('reminders.daysRequired'));
      return;
    }
    if (form.endDate && form.endDate < form.startDate) {
      setFormError(t('reminders.endBeforeStart'));
      return;
    }

    const repeatDays = form.repeat === 'daily'
      ? [0, 1, 2, 3, 4, 5, 6]
      : form.repeat === 'weekdays'
        ? [1, 2, 3, 4, 5]
        : form.repeat === 'once'
          ? [new Date(`${form.startDate}T12:00:00`).getDay()]
          : form.days;

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        title,
        description: form.description.trim(),
        category: form.category,
        times,
        repeat: form.repeat,
        days: repeatDays,
        startDate: form.startDate,
        endDate: form.repeat === 'once' ? form.startDate : form.endDate || null,
        enabled: form.enabled,
        notification: { browser: form.browser },
        updatedAt: new Date().toISOString(),
      };
      if (form.id) {
        await updateRecord('reminders', form.id, payload);
      } else {
        await addRecord('reminders', {
          ...payload,
          createdAt: new Date().toISOString(),
        });
      }
      toast.success(t('reminders.saved'));
      setForm(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (reminder: Reminder) => {
    setBusyId(reminder.id);
    try {
      await updateRecord('reminders', reminder.id, {
        enabled: !reminder.enabled,
        updatedAt: new Date().toISOString(),
      });
      toast.success(t(reminder.enabled ? 'reminders.paused' : 'reminders.resumed'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const markComplete = async (reminder: Reminder, occasion?: { date: string; time: string }) => {
    setBusyId(reminder.id);
    try {
      const occurrence = occasion ?? nextOccurrence(reminder) ?? occurrencesForDate(reminder, new Date())[0];
      if (!occurrence) {
        toast.error(t('reminders.noUpcoming'));
        return;
      }
      const key = `${reminder.id}:${occurrence.date}:${occurrence.time}`;
      if (historyKeys.has(key)) {
        toast.success(t('reminders.completed'));
        return;
      }
      await addRecord('reminderHistory', {
        reminderId: reminder.id,
        reminderTitle: reminder.title,
        scheduledDate: occurrence.date,
        scheduledTime: occurrence.time,
        status: 'completed',
        completedAt: new Date().toISOString(),
      });
      toast.success(t('reminders.completed'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeRecord('reminders', deleteTarget.id);
      setDeleteTarget(null);
      toast.success(t('reminders.deleted'));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const nextFor = (reminder: Reminder) => nextOccurrence(reminder);
  const activeCount = data.reminders.filter((reminder) => reminder.enabled).length;
  const todayCount = upcoming.length + missed.length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('reminders.eyebrow')}
        title={t('reminders.title')}
        text={t('reminders.subtitle')}
        actions={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('reminders.newReminder')}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={t('common.active')} value={activeCount} icon={<Bell className="h-5 w-5" />} />
        <StatCard label={t('reminders.today')} value={todayCount} tone="blue" icon={<CalendarDays className="h-5 w-5" />} />
        <StatCard label={t('reminders.missed')} value={missed.length} tone="amber" icon={<Clock className="h-5 w-5" />} />
        <StatCard label={t('reminders.history')} value={data.reminderHistory.length} tone="violet" icon={<History className="h-5 w-5" />} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink-950">{t('reminders.notificationTitle')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('reminders.notificationText')}</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Bell className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tone={permission === 'granted' ? 'brand' : permission === 'denied' ? 'red' : 'neutral'}>
              {t('reminders.permission')}: {permission === 'unsupported'
                ? t('a11y.notSupported')
                : permission === 'granted'
                  ? t('reminders.permissionGranted')
                  : permission === 'denied'
                    ? t('reminders.permissionDenied')
                    : t('reminders.permissionDefault')}
            </Badge>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void requestPermission()}
              loading={permissionBusy}
              disabled={permission === 'unsupported' || permission === 'granted'}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {t('reminders.enableNotifications')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void testNotification()} disabled={permission !== 'granted'}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {t('reminders.sendTest')}
            </Button>
          </div>
          {permission === 'denied' ? <InfoNote tone="warning" className="mt-3">{t('reminders.notificationDeniedHelp')}</InfoNote> : null}
          <p className="mt-3 text-[11px] leading-relaxed text-ink-500">{t('reminders.permissionHelp')}</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink-950">{t('reminders.backgroundTitle')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('reminders.backgroundText')}</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <div className="mt-3">
            <Badge tone={backgroundOn ? 'brand' : push?.enabled ? 'amber' : 'neutral'}>
              {backgroundOn
                ? t('reminders.backgroundEnabled')
                : push?.enabled
                  ? t('reminders.enableBackground')
                  : t('reminders.backgroundUnavailable')}
            </Badge>
          </div>
          {push?.enabled ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={backgroundOn ? 'outline' : 'primary'}
                onClick={() => void (backgroundOn ? disableBackground() : enableBackground())}
                loading={backgroundBusy}
              >
                {backgroundOn ? <BellOff className="h-4 w-4" aria-hidden="true" /> : <Bell className="h-4 w-4" aria-hidden="true" />}
                {backgroundOn ? t('reminders.disableBackground') : t('reminders.enableBackground')}
              </Button>
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-dashed border-ink-200 bg-ink-50 px-3 py-3 text-xs leading-relaxed text-ink-500">
              {t('reminders.browserOnlyNote')}
            </p>
          )}
          {syncError ? <InfoNote tone="warning" className="mt-3">{syncError}</InfoNote> : null}
          {backgroundOn && !syncError ? <p className="mt-3 text-xs font-medium text-brand-800">{t('reminders.duplicateGuard')}</p> : null}
          <p className="mt-3 text-[11px] leading-relaxed text-ink-500">{t('reminders.backendRequired')}</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink-950">{t('reminders.all')}</h2>
            <Badge tone="neutral">{data.reminders.length}</Badge>
          </div>

          {data.reminders.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title={t('reminders.noReminders')}
              text={t('reminders.subtitle')}
              action={<Button onClick={openNew}>{t('reminders.newReminder')}</Button>}
            />
          ) : (
            <div className="space-y-2">
              {sortedReminders.map((reminder) => {
                const next = nextFor(reminder);
                return (
                  <Card key={reminder.id} className={reminder.enabled ? 'p-4' : 'border-ink-200 bg-ink-50/50 p-4'}>
                    <div className="flex items-start gap-3">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${reminder.enabled ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-400'}`}>
                        <ReminderIcon category={reminder.category} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className={`text-sm font-bold ${reminder.enabled ? 'text-ink-950' : 'text-ink-500'}`}>
                            {reminder.title}
                          </h3>
                          {!reminder.enabled ? <Badge tone="neutral">{t('common.paused')}</Badge> : null}
                          {reminder.category === 'medicine' ? <Badge tone="amber">{t('reminders.categoryMedicine')}</Badge> : null}
                          {missed.some((occurrence) => occurrence.reminder.id === reminder.id) ? <Badge tone="red">{t('reminders.missed')}</Badge> : null}
                        </div>
                        {reminder.description ? <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-500">{reminder.description}</p> : null}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
                          <Badge tone="outline"><Clock className="h-3 w-3" />{reminder.times.map(displayTime).join(', ')}</Badge>
                          <Badge tone="outline">{t(REPEAT_OPTIONS.find((entry) => entry.id === reminder.repeat)?.key ?? 'reminders.custom')}</Badge>
                          {next ? (
                            <span>
                              {t('reminders.nextReminder')}: {displayDate(next.date, 'EEE, d MMM')} · {displayTime(next.time)}
                            </span>
                          ) : (
                            <span>{t('reminders.noUpcoming')}</span>
                          )}
                        </div>
                        {reminder.category === 'medicine' ? (
                          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-950">
                            {t('reminders.medicineSafety')}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink-100 pt-3">
                      <Button variant="soft" size="sm" onClick={() => void markComplete(reminder)} loading={busyId === reminder.id} disabled={!reminder.enabled}>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('reminders.markComplete')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => void toggleEnabled(reminder)} disabled={busyId === reminder.id}>
                        {reminder.enabled ? <BellOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Bell className="h-3.5 w-3.5" aria-hidden="true" />}
                        {reminder.enabled ? t('reminders.pause') : t('reminders.resume')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openEdit(reminder)}>
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('common.edit')}
                      </Button>
                      <Button variant="ghost" size="sm" className="text-red-700 hover:bg-red-50" onClick={() => setDeleteTarget(reminder)}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('common.delete')}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="text-base font-bold text-ink-950">{t('reminders.upcoming')}</h2>
            {upcoming.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-ink-200 bg-ink-50 px-3 py-4 text-xs text-ink-500">{t('reminders.noUpcoming')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-ink-100">
                {upcoming.slice(0, 6).map((occurrence) => (
                  <li key={`${occurrence.reminder.id}-${occurrence.time}`} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink-800">{occurrence.reminder.title}</p>
                      <p className="text-xs text-ink-500">{displayTime(occurrence.time)}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void markComplete(occurrence.reminder, { date: occurrence.date, time: occurrence.time })}
                      loading={busyId === occurrence.reminder.id}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('reminders.markComplete')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {missed.length > 0 ? (
              <div className="mt-4 border-t border-ink-100 pt-3">
                <p className="text-xs font-bold uppercase tracking-wide text-amber-700">{t('reminders.missed')}</p>
                <ul className="mt-2 space-y-1.5">
                  {missed.slice(0, 4).map((occurrence) => (
                    <li key={`${occurrence.reminder.id}-${occurrence.time}`} className="flex items-center justify-between gap-2 text-xs text-ink-600">
                      <span className="truncate">{occurrence.reminder.title}</span>
                      <span className="shrink-0 font-medium text-amber-800">{displayTime(occurrence.time)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-3 text-xs text-ink-500">{t('reminders.noMissed')}</p>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink-950">
              <History className="h-4 w-4 text-ink-500" aria-hidden="true" />
              {t('reminders.history')}
            </h2>
            {history.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-ink-200 bg-ink-50 px-3 py-4 text-xs text-ink-500">{t('reminders.noHistory')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-ink-100">
                {history.map((entry) => (
                  <li key={entry.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-ink-800">{entry.reminderTitle}</p>
                      <Badge tone={entry.status === 'completed' ? 'brand' : entry.status === 'missed' ? 'amber' : 'neutral'}>
                        {t(entry.status === 'completed' ? 'reminders.statusCompleted' : entry.status === 'missed' ? 'reminders.statusMissed' : 'reminders.statusDismissed')}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {displayDate(entry.scheduledDate, 'd MMM yyyy')} · {displayTime(entry.scheduledTime)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-ink-500">{t('reminders.reminderHistoryNote')}</p>
          </Card>
        </div>
      </div>

      <InfoNote tone="neutral">{t('reminders.medicineSafety')}</InfoNote>

      <Modal
        open={Boolean(form)}
        onClose={() => setForm(null)}
        title={form?.id ? t('reminders.editReminder') : t('reminders.newReminder')}
        description={t('reminders.subtitle')}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)} disabled={saving}>{t('common.cancel')}</Button>
            <Button onClick={() => void save()} loading={saving}>{t('reminders.save')}</Button>
          </>
        }
      >
        {form ? (
          <div className="space-y-4">
            {formError ? <InfoNote tone="warning">{formError}</InfoNote> : null}

            <Input
              label={t('reminders.reminderTitle')}
              required
              value={form.title}
              onChange={(event) => updateForm({ title: event.target.value })}
              placeholder={t('reminders.titlePlaceholder')}
              maxLength={140}
            />
            <Textarea
              label={t('reminders.description')}
              value={form.description}
              onChange={(event) => updateForm({ description: event.target.value })}
              placeholder={t('reminders.descriptionPlaceholder')}
              maxLength={300}
              rows={2}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label={t('reminders.category')}
                value={form.category}
                onChange={(event) => updateForm({ category: event.target.value as ReminderCategory })}
              >
                {CATEGORY_OPTIONS.map((entry) => <option key={entry.id} value={entry.id}>{t(entry.key)}</option>)}
              </Select>
              <Select
                label={t('reminders.repeat')}
                value={form.repeat}
                onChange={(event) => updateForm({ repeat: event.target.value as ReminderRepeat })}
              >
                {REPEAT_OPTIONS.map((entry) => <option key={entry.id} value={entry.id}>{t(entry.key)}</option>)}
              </Select>
            </div>

            <div>
              <p className="mb-1.5 flex items-center justify-between gap-2 text-sm font-semibold text-ink-800">
                {t('reminders.time')}
                <button
                  type="button"
                  onClick={() => updateForm({ times: [...form.times, '12:00'] })}
                  disabled={form.times.length >= 6}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline disabled:text-ink-400"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('reminders.addTime')}
                </button>
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {form.times.map((time, index) => (
                  <div key={`${index}-${time}`} className="flex items-end gap-1.5">
                    <Input
                      label={index === 0 ? t('reminders.time') : `${t('reminders.time')} ${index + 1}`}
                      type="time"
                      value={time}
                      onChange={(event) => {
                        const times = [...form.times];
                        times[index] = event.target.value;
                        updateForm({ times });
                      }}
                      fieldClassName="flex-1"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => updateForm({ times: form.times.filter((_, timeIndex) => timeIndex !== index) })}
                      disabled={form.times.length <= 1}
                      aria-label={t('common.remove')}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={t('reminders.startDate')}
                type="date"
                required
                value={form.startDate}
                onChange={(event) => updateForm({ startDate: event.target.value })}
              />
              <Input
                label={t('reminders.endDate')}
                type="date"
                value={form.endDate}
                min={form.startDate}
                disabled={form.repeat === 'once'}
                onChange={(event) => updateForm({ endDate: event.target.value })}
              />
            </div>

            {form.repeat === 'weekly' || form.repeat === 'custom' ? (
              <fieldset>
                <legend className="text-sm font-semibold text-ink-800">{t('reminders.days')}</legend>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 0].map((day) => {
                    const selected = form.days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => updateForm({
                          days: selected
                            ? form.days.filter((value) => value !== day)
                            : [...form.days, day],
                        })}
                        className={`min-h-9 rounded-lg border px-3 text-xs font-semibold ${
                          selected
                            ? 'border-brand-400 bg-brand-50 text-brand-900'
                            : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300'
                        }`}
                      >
                        {dayName(day, language)}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}

            {form.repeat === 'once' ? <InfoNote tone="neutral">{t('reminders.frequencyOnceHelp')}</InfoNote> : null}

            <div className="rounded-xl border border-ink-100 p-3">
              <Checkbox
                label={t('reminders.browserNotifications')}
                description={permission === 'granted' ? t('reminders.permissionGranted') : t('reminders.notificationText')}
                checked={form.browser}
                onChange={(event) => updateForm({ browser: event.target.checked })}
              />
              <Toggle
                checked={form.enabled}
                onChange={(enabled) => updateForm({ enabled })}
                label={t('reminders.enabled')}
              />
            </div>

            {form.category === 'medicine' ? <InfoNote tone="warning">{t('reminders.medicineCategoryNote')}</InfoNote> : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
        title={t('common.delete')}
        description={t('reminders.deleteConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        busy={deleting}
        danger
      />
    </div>
  );
}
