import { format, parseISO } from 'date-fns';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Check,
  Droplets,
  Footprints,
  Info,
  Moon,
  Plus,
  ShieldAlert,
  Smartphone,
  Square,
  Timer,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { useDinacharya, usePractices } from '../hooks/useWellness';
import { formatMinutes, lastNDays, round, sleepDurationMinutes, sum, todayISO } from '../lib/utils';
import type {
  ActivityRecord,
  ActivityType,
  HydrationRecord,
  SleepRecord,
} from '../types';
import { ActivityIcon } from '../components/ContentIcon';
import { TrendChart } from '../components/TrendChart';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  InfoNote,
  Input,
  PageHeader,
  Select,
  StatCard,
  Tabs,
} from '../components/ui';

type TabId = 'water' | 'activity' | 'sleep' | 'practices';
type SensorPhase = 'idle' | 'reading' | 'done';
type MotionClass = 'sitting' | 'walking' | 'running';

interface SensorResult {
  steps: number;
  classification: MotionClass;
  seconds: number;
}

const TABS: Array<{ id: TabId; labelKey: 'activity.tabWater' | 'activity.tabActivity' | 'activity.tabSleep' | 'activity.tabPractices'; icon: React.ReactNode }> = [
  { id: 'water', labelKey: 'activity.tabWater', icon: <Droplets className="h-4 w-4" /> },
  { id: 'activity', labelKey: 'activity.tabActivity', icon: <Activity className="h-4 w-4" /> },
  { id: 'sleep', labelKey: 'activity.tabSleep', icon: <Moon className="h-4 w-4" /> },
  { id: 'practices', labelKey: 'activity.tabPractices', icon: <Check className="h-4 w-4" /> },
];

const ACTIVITY_TYPES: Array<{ id: ActivityType; key: 'activity.walking' | 'activity.running' | 'activity.yoga' | 'activity.exercise' | 'activity.cycling' | 'activity.other' }> = [
  { id: 'walking', key: 'activity.walking' },
  { id: 'running', key: 'activity.running' },
  { id: 'yoga', key: 'activity.yoga' },
  { id: 'exercise', key: 'activity.exercise' },
  { id: 'cycling', key: 'activity.cycling' },
  { id: 'other', key: 'activity.other' },
];

function localDay(timestamp: string): string {
  return format(new Date(timestamp), 'yyyy-MM-dd');
}

function classLabel(classification: MotionClass | null): string {
  if (classification === 'walking') return 'walking';
  if (classification === 'running') return 'running';
  return 'sitting';
}

export function ActivityTrackerPage() {
  const { t } = useSettings();
  const { profile, data, addRecord, updateRecord, removeRecord } = useData();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const dinacharya = useDinacharya();
  const practices = usePractices();

  const requestedTab = searchParams.get('tab');
  const initialTab: TabId = requestedTab === 'activity' || requestedTab === 'sleep' || requestedTab === 'practices' ? requestedTab : 'water';
  const [tab, setTab] = useState<TabId>(initialTab);

  useEffect(() => {
    const next = searchParams.get('tab');
    if (next === 'activity' || next === 'sleep' || next === 'practices' || next === 'water') {
      setTab(next);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!searchParams.get('tab')) return;
    if (searchParams.get('tab') === tab) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  }, [tab, searchParams, setSearchParams]);

  const today = todayISO();

  const waterToday = useMemo(
    () => data.hydrationRecords.filter((record) => localDay(record.timestamp) === today),
    [data.hydrationRecords, today],
  );
  const activityToday = useMemo(
    () => data.activityRecords.filter((record) => localDay(record.timestamp) === today),
    [data.activityRecords, today],
  );
  const sleepTonight = useMemo(
    () => data.sleepRecords.find((record) => record.date === today) ?? null,
    [data.sleepRecords, today],
  );
  const selectedPractices = profile?.selectedPractices ?? [];
  const doneToday = useMemo(() => {
    return new Set(
      data.dailyPractices
        .filter((record) => record.date === today && record.completed)
        .map((record) => record.practiceId),
    );
  }, [data.dailyPractices, today]);

  const practiceNames = useMemo(() => {
    const map = new Map<string, { name: string; icon: string }>();
    dinacharya.data?.items.forEach((item) => map.set(item.id, { name: item.title, icon: item.icon }));
    practices.data?.practices.forEach((item) => map.set(item.id, { name: item.title, icon: 'leaf' }));
    return map;
  }, [dinacharya.data, practices.data]);

  const weekly = useMemo(() => {
    const days = lastNDays(7);
    const selectedCount = selectedPractices.length;
    return days.map((date) => {
      const water = sum(data.hydrationRecords.filter((record) => localDay(record.timestamp) === date).map((record) => record.quantityMl));
      const activity = sum(data.activityRecords.filter((record) => localDay(record.timestamp) === date).map((record) => record.durationMinutes));
      const sleep = data.sleepRecords.find((record) => record.date === date);
      const completed = new Set(
        data.dailyPractices
          .filter((record) => record.date === date && record.completed)
          .map((record) => record.practiceId),
      );
      const completion = selectedCount > 0
        ? Math.round((Array.from(completed).filter((id) => selectedPractices.includes(id)).length / selectedCount) * 100)
        : 0;
      return {
        label: format(parseISO(date), 'EEE'),
        water,
        activity,
        sleep: sleep ? round(sleep.durationMinutes / 60, 1) : 0,
        practice: completion,
      };
    });
  }, [data, selectedPractices]);

  const weekSleepAvg = useMemo(() => {
    const days = new Set(lastNDays(7));
    const records = data.sleepRecords.filter((record) => days.has(record.date));
    if (records.length === 0) return 0;
    return round(sum(records.map((record) => record.durationMinutes)) / records.length / 60, 1);
  }, [data.sleepRecords]);

  const changeTab = (next: TabId) => {
    setTab(next);
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  const totals = {
    water: sum(waterToday.map((record) => record.quantityMl)),
    activity: sum(activityToday.map((record) => record.durationMinutes)),
    sleep: sleepTonight?.durationMinutes ?? 0,
    practices: `${doneToday.size} / ${selectedPractices.length}`,
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('activity.eyebrow')} title={t('activity.title')} text={t('activity.subtitle')} />

      <section aria-labelledby="today-summary">
        <h2 id="today-summary" className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-500">
          {t('activity.todaySummary')}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label={t('activity.todayWater')} value={totals.water} unit={t('common.ml')} icon={<Droplets className="h-5 w-5" />} />
          <StatCard label={t('dashboard.activityToday')} value={totals.activity} unit={t('common.minutes')} tone="blue" icon={<Activity className="h-5 w-5" />} />
          <StatCard
            label={t('activity.sleepLastNight')}
            value={sleepTonight ? formatMinutes(sleepTonight.durationMinutes) : '—'}
            tone="violet"
            icon={<Moon className="h-5 w-5" />}
            hint={sleepTonight ? `${format(parseISO(sleepTonight.date), 'd MMM')} · ${t('activity.recorded')}` : t('activity.noSleepLastNight')}
          />
          <StatCard label={t('dashboard.practicesToday')} value={totals.practices} tone="amber" icon={<Check className="h-5 w-5" />} hint={t('activity.practiceDoneToday')} />
        </div>
      </section>

      <Tabs
        items={TABS.map((item) => ({ id: item.id, label: t(item.labelKey), icon: item.icon }))}
        value={tab}
        onChange={changeTab}
        ariaLabel={t('activity.logTitle')}
      />

      {tab === 'water' ? (
        <WaterTab
          records={waterToday}
          todayMl={totals.water}
          onAdd={addRecord}
          onRemove={removeRecord}
        />
      ) : null}

      {tab === 'activity' ? (
        <ActivityTab
          records={activityToday}
          allRecords={data.activityRecords}
          onAdd={addRecord}
          onRemove={removeRecord}
        />
      ) : null}

      {tab === 'sleep' ? (
        <SleepTab records={data.sleepRecords} onAdd={addRecord} onRemove={removeRecord} />
      ) : null}

      {tab === 'practices' ? (
        <PracticesTab
          selectedPractices={selectedPractices}
          practiceNames={practiceNames}
          doneToday={doneToday}
          records={data.dailyPractices}
          onAdd={addRecord}
          onUpdate={updateRecord}
          onExplore={() => navigate('/living')}
        />
      ) : null}

      <section>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink-500">{t('activity.chartsTitle')}</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <TrendChart
            title={t('activity.waterWeek')}
            data={weekly}
            series={[{ key: 'water', label: t('activity.waterWeek'), color: '#0284c7' }]}
            unit=" ml"
            emptyHint={t('dashboard.noChartData')}
          />
          <TrendChart
            title={t('activity.activityWeek')}
            data={weekly}
            type="line"
            series={[{ key: 'activity', label: t('activity.activityWeek'), color: '#2f936c' }]}
            unit=" min"
            emptyHint={t('dashboard.noChartData')}
          />
          <TrendChart
            title={t('activity.sleepWeek')}
            data={weekly}
            type="line"
            series={[{ key: 'sleep', label: t('activity.sleepWeek'), color: '#7c3aed' }]}
            unit=" h"
            emptyHint={t('dashboard.noChartData')}
          />
          <TrendChart
            title={t('activity.practiceWeek')}
            data={weekly}
            series={[{ key: 'practice', label: t('activity.practiceWeek'), color: '#a46a39' }]}
            unit="%"
            emptyHint={t('dashboard.noChartData')}
          />
        </div>
        <div className="mt-3 grid gap-2 text-xs text-ink-500 sm:grid-cols-3">
          <p>{t('activity.avgWater')}: <span className="font-bold text-ink-800">{Math.round(sum(weekly.map((day) => day.water)) / weekly.length)} ml</span></p>
          <p>{t('activity.minutesTotal')}: <span className="font-bold text-ink-800">{Math.round(sum(weekly.map((day) => day.activity)))} min</span></p>
          <p>{t('activity.avgSleep')}: <span className="font-bold text-ink-800">{weekSleepAvg} h</span></p>
        </div>
      </section>

      <Card className="p-4">
        <p className="text-xs leading-relaxed text-ink-500">{t('common.medicalDisclaimer')}</p>
      </Card>
    </div>
  );
}

function WaterTab({
  records,
  todayMl,
  onAdd,
  onRemove,
}: {
  records: HydrationRecord[];
  todayMl: number;
  onAdd: ReturnType<typeof useData>['addRecord'];
  onRemove: ReturnType<typeof useData>['removeRecord'];
}) {
  const { t } = useSettings();
  const [amount, setAmount] = useState('250');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HydrationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const add = async (quantity: number) => {
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 5000) {
      toast.error(t('common.tryAgain'));
      return;
    }
    setSaving(true);
    try {
      await onAdd('hydrationRecords', {
        quantityMl: Math.round(quantity),
        timestamp: new Date().toISOString(),
      });
      toast.success(t('activity.waterAdded'));
      setAmount('250');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onRemove('hydrationRecords', deleteTarget.id);
      setDeleteTarget(null);
      toast.success(t('common.done'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setDeleting(false);
    }
  };

  const sorted = [...records].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-950">{t('activity.addWater')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('activity.waterGoalNote')}</p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <Droplets className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50/60 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-800">{t('activity.todayWater')}</p>
          <p className="mt-1 text-3xl font-bold text-ink-950">
            {todayMl}<span className="ml-1 text-sm font-semibold text-ink-500">ml</span>
          </p>
        </div>

        <div className="mt-4">
          <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{t('activity.quickAdd')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[150, 250, 500, 750].map((value) => (
              <Button key={value} variant="outline" size="sm" onClick={() => void add(value)} disabled={saving}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {value} ml
              </Button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <Input
            label={t('activity.customAmount')}
            type="number"
            min={1}
            max={5000}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            fieldClassName="flex-1"
          />
          <Button onClick={() => void add(Number(amount))} loading={saving}>
            {t('common.add')}
          </Button>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-base font-bold text-ink-950">{t('activity.recentWater')}</h2>
        {sorted.length === 0 ? (
          <EmptyState icon={<Droplets className="h-5 w-5" />} title={t('activity.noLogs')} className="mt-3 border-0 bg-transparent py-8" />
        ) : (
          <ul className="mt-3 divide-y divide-ink-100">
            {sorted.map((record) => (
              <li key={record.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-ink-800">{record.quantityMl} ml</p>
                  <p className="text-xs text-ink-500">{format(new Date(record.timestamp), 'HH:mm')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(record)}
                  className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-700"
                  aria-label={t('common.delete')}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
        title={t('common.delete')}
        description={t('activity.removeWaterConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        busy={deleting}
        danger
      />
    </div>
  );
}

function ActivityTab({
  records,
  allRecords,
  onAdd,
  onRemove,
}: {
  records: ActivityRecord[];
  allRecords: ActivityRecord[];
  onAdd: ReturnType<typeof useData>['addRecord'];
  onRemove: ReturnType<typeof useData>['removeRecord'];
}) {
  const { t } = useSettings();
  const [type, setType] = useState<ActivityType>('walking');
  const [duration, setDuration] = useState('30');
  const [intensity, setIntensity] = useState<ActivityRecord['intensity']>('moderate');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ActivityRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [sensorPhase, setSensorPhase] = useState<SensorPhase>('idle');
  const [sensorSeconds, setSensorSeconds] = useState(0);
  const [sensorResult, setSensorResult] = useState<SensorResult | null>(null);
  const [sensorError, setSensorError] = useState<string | null>(null);
  const [sensorSaving, setSensorSaving] = useState(false);
  const sensorCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => sensorCleanupRef.current?.(), []);

  const add = async () => {
    const minutes = Number(duration);
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
      toast.error(t('common.tryAgain'));
      return;
    }
    setSaving(true);
    try {
      await onAdd('activityRecords', {
        activityType: type,
        durationMinutes: Math.round(minutes),
        intensity,
        source: 'manual',
        estimated: false,
        notes: notes.trim() || undefined,
        timestamp: new Date().toISOString(),
      });
      toast.success(t('activity.activityAdded'));
      setNotes('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onRemove('activityRecords', deleteTarget.id);
      setDeleteTarget(null);
      toast.success(t('common.done'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setDeleting(false);
    }
  };

  const startSensor = async () => {
    setSensorError(null);
    setSensorResult(null);
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setSensorError(t('activity.sensorUnsupported'));
      return;
    }
    const motionWindow = window as unknown as {
      DeviceMotionEvent?: { requestPermission?: () => Promise<'granted' | 'denied'> };
    };
    try {
      if (motionWindow.DeviceMotionEvent?.requestPermission) {
        const permission = await motionWindow.DeviceMotionEvent.requestPermission();
        if (permission !== 'granted') {
          setSensorError(t('activity.permissionDenied'));
          return;
        }
      }

      setSensorPhase('reading');
      setSensorSeconds(30);
      let steps = 0;
      let lastPeak = 0;
      const startedAt = Date.now();

      const handler = (event: DeviceMotionEvent) => {
        const acceleration = event.accelerationIncludingGravity;
        if (!acceleration) return;
        const x = acceleration.x ?? 0;
        const y = acceleration.y ?? 0;
        const z = acceleration.z ?? 0;
        const magnitude = Math.sqrt(x * x + y * y + z * z);
        const dynamic = Math.abs(magnitude - 9.81);
        const now = Date.now();
        if (dynamic > 1.7 && now - lastPeak > 220) {
          steps += 1;
          lastPeak = now;
        }
      };

      window.addEventListener('devicemotion', handler);

      const timer = window.setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        const remaining = Math.max(0, 30 - elapsed);
        setSensorSeconds(Math.ceil(remaining));
        if (remaining <= 0) {
          window.clearInterval(timer);
          window.removeEventListener('devicemotion', handler);
          sensorCleanupRef.current = null;
          const cadence = steps / 30;
          const classification: MotionClass = cadence < 0.3 ? 'sitting' : cadence < 1.8 ? 'walking' : 'running';
          setSensorResult({ steps, classification, seconds: 30 });
          setSensorPhase('done');
        }
      }, 250);

      sensorCleanupRef.current = () => {
        window.clearInterval(timer);
        window.removeEventListener('devicemotion', handler);
      };
    } catch {
      setSensorPhase('idle');
      setSensorError(t('activity.permissionDenied'));
    }
  };

  const stopSensor = () => {
    sensorCleanupRef.current?.();
    sensorCleanupRef.current = null;
    setSensorPhase('idle');
    setSensorSeconds(0);
    setSensorResult(null);
  };

  const saveSensor = async () => {
    if (!sensorResult || sensorResult.classification === 'sitting') return;
    setSensorSaving(true);
    try {
      await onAdd('activityRecords', {
        activityType: sensorResult.classification === 'running' ? 'running' : 'walking',
        durationMinutes: sensorResult.seconds / 60,
        intensity: sensorResult.classification === 'running' ? 'vigorous' : 'moderate',
        source: 'sensor',
        estimated: true,
        notes: `${sensorResult.steps} steps detected in ${sensorResult.seconds}s. Browser motion-sensor estimate; not medically validated.`,
        timestamp: new Date().toISOString(),
      });
      toast.success(t('activity.sensorSaved'));
      setSensorResult(null);
      setSensorPhase('idle');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setSensorSaving(false);
    }
  };

  const sortedToday = [...records].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const recent = [...allRecords].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 8);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-base font-bold text-ink-950">{t('activity.logTitle')}</h2>
          <div className="mt-4 space-y-3">
            <Select label={t('activity.activityType')} value={type} onChange={(event) => setType(event.target.value as ActivityType)}>
              {ACTIVITY_TYPES.map((entry) => <option key={entry.id} value={entry.id}>{t(entry.key)}</option>)}
            </Select>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={t('activity.duration')}
                type="number"
                min={1}
                max={1440}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
              />
              <Select
                label={t('activity.intensity')}
                value={intensity}
                onChange={(event) => setIntensity(event.target.value as ActivityRecord['intensity'])}
              >
                <option value="light">{t('activity.intensityLight')}</option>
                <option value="moderate">{t('activity.intensityModerate')}</option>
                <option value="vigorous">{t('activity.intensityVigorous')}</option>
              </Select>
            </div>
            <Input label={t('common.notes')} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={200} />
            <Button className="w-full" onClick={() => void add()} loading={saving}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('activity.addActivity')}
            </Button>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold text-ink-950">{t('activity.todaySummary')}</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('activity.subtitle')}</p>
          <p className="mt-4 text-3xl font-bold text-ink-950">
            {sum(records.map((record) => record.durationMinutes))}
            <span className="ml-1 text-sm font-semibold text-ink-500">{t('common.minutes')}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {records.length === 0 ? <span className="text-xs text-ink-500">{t('activity.noLogs')}</span> : null}
            {records.map((record) => (
              <Badge key={record.id} tone={record.source === 'sensor' ? 'amber' : 'neutral'}>
                <ActivityIcon type={record.activityType} className="h-3 w-3" />
                {t(`activity.${record.activityType === 'other' ? 'other' : record.activityType}` as never)} · {record.durationMinutes} min
              </Badge>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-ink-950">
                <Smartphone className="h-4 w-4 text-brand-700" aria-hidden="true" />
                {t('activity.sensorTitle')}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('activity.sensorText')}</p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-ink-100 bg-ink-50/60 p-4">
            {sensorPhase === 'idle' ? (
              <Button variant="outline" onClick={() => void startSensor()}>
                <Footprints className="h-4 w-4" aria-hidden="true" />
                {t('activity.startDetection')}
              </Button>
            ) : null}

            {sensorPhase === 'reading' ? (
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex h-14 w-14 items-center justify-center rounded-full border-4 border-brand-200 text-sm font-bold text-brand-800">
                  {sensorSeconds}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink-800">{t('activity.reading')}</p>
                  <p className="mt-0.5 text-xs text-ink-500">{t('activity.sensorNote')}</p>
                </div>
                <Button variant="outline" size="sm" onClick={stopSensor}>
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('activity.stopDetection')}
                </Button>
              </div>
            ) : null}

            {sensorPhase === 'done' && sensorResult ? (
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={sensorResult.classification === 'sitting' ? 'neutral' : 'brand'}>
                    {t(`activity.${classLabel(sensorResult.classification)}` as never)}
                  </Badge>
                  <Badge tone="outline">{sensorResult.steps} {t('activity.steps')}</Badge>
                  <Badge tone="amber">{t('activity.estimated')}</Badge>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-600">
                  {sensorResult.classification === 'sitting'
                    ? t('activity.sitting')
                    : `${sensorResult.seconds}s ${t('activity.recorded')}`}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {sensorResult.classification !== 'sitting' ? (
                    <Button size="sm" onClick={() => void saveSensor()} loading={sensorSaving}>
                      {t('activity.saveEstimate')}
                    </Button>
                  ) : null}
                  <Button variant="outline" size="sm" onClick={() => void startSensor()}>
                    {t('activity.startDetection')}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          {sensorError ? <InfoNote tone="warning" className="mt-3">{sensorError}</InfoNote> : null}
          <p className="mt-3 text-[11px] leading-relaxed text-ink-500">{t('activity.sensorNote')}</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold text-ink-950">{t('activity.recentActivity')}</h2>
          {recent.length === 0 ? (
            <EmptyState icon={<Activity className="h-5 w-5" />} title={t('activity.noLogs')} className="mt-3 border-0 bg-transparent py-8" />
          ) : (
            <ul className="mt-3 divide-y divide-ink-100">
              {recent.map((record) => (
                <li key={record.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                      <ActivityIcon type={record.activityType} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink-800">
                        {t(`activity.${record.activityType === 'other' ? 'other' : record.activityType}` as never)}
                        {record.estimated ? <span className="ml-1.5 text-[10px] font-bold uppercase text-amber-700">{t('activity.estimated')}</span> : null}
                      </p>
                      <p className="text-xs text-ink-500">
                        {record.durationMinutes} min · {format(new Date(record.timestamp), 'd MMM, HH:mm')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(record)}
                    className="shrink-0 rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-700"
                    aria-label={t('common.delete')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sortedToday.length > 0 ? <p className="mt-3 text-xs text-ink-500">{t('activity.todaySummary')}: {sortedToday.length} {t('activity.recorded')}</p> : null}
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
        title={t('common.delete')}
        description={t('activity.deleteActivityConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        busy={deleting}
        danger
      />
    </div>
  );
}

function SleepTab({
  records,
  onAdd,
  onRemove,
}: {
  records: SleepRecord[];
  onAdd: ReturnType<typeof useData>['addRecord'];
  onRemove: ReturnType<typeof useData>['removeRecord'];
}) {
  const { t } = useSettings();
  const [date, setDate] = useState(todayISO());
  const [bedtime, setBedtime] = useState('22:30');
  const [wakeTime, setWakeTime] = useState('06:30');
  const [quality, setQuality] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SleepRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const duration = sleepDurationMinutes(bedtime, wakeTime);
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);

  const add = async () => {
    if (!date || !bedtime || !wakeTime || bedtime === wakeTime) {
      toast.error(t('common.tryAgain'));
      return;
    }
    setSaving(true);
    try {
      await onAdd('sleepRecords', {
        date,
        bedtime,
        wakeTime,
        durationMinutes: duration,
        quality: quality ? Number(quality) : null,
        notes: notes.trim() || undefined,
        createdAt: new Date().toISOString(),
      });
      toast.success(t('activity.sleepAdded'));
      setNotes('');
      setQuality('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onRemove('sleepRecords', deleteTarget.id);
      setDeleteTarget(null);
      toast.success(t('common.done'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="text-base font-bold text-ink-950">{t('activity.sleepTitle')}</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('activity.sleepHint')}</p>
        <div className="mt-4 space-y-3">
          <Input label={t('common.date')} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t('activity.bedtime')} type="time" value={bedtime} onChange={(event) => setBedtime(event.target.value)} />
            <Input label={t('activity.wakeTime')} type="time" value={wakeTime} onChange={(event) => setWakeTime(event.target.value)} />
          </div>
          <div className="rounded-xl border border-violet-100 bg-violet-50/60 px-3 py-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">{t('activity.sleepDuration')}</p>
            <p className="mt-1 text-lg font-bold text-ink-950">{bedtime === wakeTime ? '—' : formatMinutes(duration)}</p>
          </div>
          <Select label={t('activity.sleepQuality')} value={quality} onChange={(event) => setQuality(event.target.value)}>
            <option value="">{t('common.optional')}</option>
            {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value} / 5</option>)}
          </Select>
          <Input label={t('common.notes')} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={200} />
          <Button className="w-full" onClick={() => void add()} loading={saving}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('activity.addSleep')}
          </Button>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-base font-bold text-ink-950">{t('activity.recentSleep')}</h2>
        {sorted.length === 0 ? (
          <EmptyState icon={<Moon className="h-5 w-5" />} title={t('activity.noLogs')} className="mt-3 border-0 bg-transparent py-8" />
        ) : (
          <ul className="mt-3 divide-y divide-ink-100">
            {sorted.map((record) => (
              <li key={record.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-ink-800">{formatMinutes(record.durationMinutes)}</p>
                  <p className="text-xs text-ink-500">
                    {format(parseISO(record.date), 'EEE, d MMM')} · {record.bedtime}–{record.wakeTime}
                    {record.quality ? ` · ${record.quality}/5` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(record)}
                  className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-700"
                  aria-label={t('common.delete')}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
        title={t('common.delete')}
        description={t('activity.deleteSleepConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        busy={deleting}
        danger
      />
    </div>
  );
}

function PracticesTab({
  selectedPractices,
  practiceNames,
  doneToday,
  records,
  onAdd,
  onUpdate,
  onExplore,
}: {
  selectedPractices: string[];
  practiceNames: Map<string, { name: string; icon: string }>;
  doneToday: Set<string>;
  records: ReturnType<typeof useData>['data']['dailyPractices'];
  onAdd: ReturnType<typeof useData>['addRecord'];
  onUpdate: ReturnType<typeof useData>['updateRecord'];
  onExplore: () => void;
}) {
  const { t } = useSettings();
  const [busy, setBusy] = useState<string | null>(null);
  const today = todayISO();

  const toggle = async (practiceId: string, practiceName: string) => {
    setBusy(practiceId);
    const existing = records.find((record) => record.practiceId === practiceId && record.date === today);
    try {
      if (existing) {
        await onUpdate('dailyPractices', existing.id, {
          completed: !existing.completed,
          timestamp: new Date().toISOString(),
        });
      } else {
        await onAdd('dailyPractices', {
          practiceId,
          practiceName,
          date: today,
          completed: true,
          timestamp: new Date().toISOString(),
        });
      }
      toast.success(t('common.saved'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink-950">{t('activity.practicesTitle')}</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('activity.practicesText')}</p>
        </div>
        <Badge tone="neutral">{doneToday.size} / {selectedPractices.length}</Badge>
      </div>

      {selectedPractices.length === 0 ? (
        <EmptyState
          icon={<Check className="h-5 w-5" />}
          title={t('activity.selectPracticesFirst')}
          className="mt-4 border-0 bg-transparent py-8"
          action={<Button variant="outline" onClick={onExplore}>{t('dashboard.choosePractices')}</Button>}
        />
      ) : (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {selectedPractices.map((id) => {
            const info = practiceNames.get(id);
            const done = doneToday.has(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => void toggle(id, info?.name ?? id)}
                  disabled={busy === id}
                  aria-pressed={done}
                  className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                    done ? 'border-brand-200 bg-brand-50' : 'border-ink-100 bg-white hover:border-brand-200'
                  }`}
                >
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${done ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent'}`}>
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className={`min-w-0 flex-1 text-sm ${done ? 'text-ink-500 line-through' : 'font-medium text-ink-800'}`}>
                    {info?.name ?? id}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 rounded-xl border border-ink-100 bg-ink-50/60 p-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-700">
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          {t('living.routineReminderNote')}
        </p>
      </div>
    </Card>
  );
}
