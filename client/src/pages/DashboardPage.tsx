import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarDays,
  Camera,
  Check,
  Droplets,
  Dumbbell,
  Leaf,
  MessageCircle,
  Moon,
  Plus,
  Settings2,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useConfig } from '../contexts/ConfigContext';
import { useSettings } from '../contexts/SettingsContext';
import { useDinacharya, usePractices, useRitucharya } from '../hooks/useWellness';
import { todaysUpcoming } from '../lib/reminders';
import { displayTime, formatMinutes, lastNDays, sum, todayISO } from '../lib/utils';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  InfoNote,
  Modal,
  PageHeader,
  ProgressRing,
  StatCard,
} from '../components/ui';
import { TrendChart } from '../components/TrendChart';
import { NutrientGrid } from '../components/Nutrients';
import { ContentIcon } from '../components/ContentIcon';

const ALL_WIDGETS = [
  ['meals', 'dashboard.widgets.meals'],
  ['hydration', 'dashboard.widgets.hydration'],
  ['activity', 'dashboard.widgets.activity'],
  ['sleep', 'dashboard.widgets.sleep'],
  ['reminders', 'dashboard.widgets.reminders'],
  ['practices', 'dashboard.widgets.practices'],
  ['charts', 'dashboard.widgets.charts'],
  ['seasonal', 'dashboard.widgets.seasonal'],
] as const;

type WidgetId = (typeof ALL_WIDGETS)[number][0];

export function DashboardPage() {
  const { t } = useSettings();
  const { profile, data, updateProfile, addRecord, updateRecord } = useData();
  const { config } = useConfig();
  const navigate = useNavigate();
  const dinacharya = useDinacharya();
  const practices = usePractices();
  const ritual = useRitucharya();
  const [customizing, setCustomizing] = useState(false);
  const [selectedWidgets, setSelectedWidgets] = useState<WidgetId[]>([]);

  const today = todayISO();
  const now = new Date();

  const practiceNames = useMemo(() => {
    const map = new Map<string, { name: string; icon: string }>();
    dinacharya.data?.items.forEach((item) => map.set(item.id, { name: item.title, icon: item.icon }));
    practices.data?.practices.forEach((item) => map.set(item.id, { name: item.title, icon: 'leaf' }));
    return map;
  }, [dinacharya.data, practices.data]);

  const metrics = useMemo(() => {
    const mealsToday = data.mealRecords.filter((record) => record.timestamp.slice(0, 10) === today || format(new Date(record.timestamp), 'yyyy-MM-dd') === today);
    const plansToday = data.mealPlans.filter((plan) => plan.date === today).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    const plan = plansToday.at(-1) ?? null;
    const waterToday = sum(data.hydrationRecords.filter((record) => format(new Date(record.timestamp), 'yyyy-MM-dd') === today).map((record) => record.quantityMl));
    const activityToday = sum(data.activityRecords.filter((record) => format(new Date(record.timestamp), 'yyyy-MM-dd') === today).map((record) => record.durationMinutes));
    const sleepRecords = [...data.sleepRecords].sort((a, b) => b.date.localeCompare(a.date));
    const sleep = data.sleepRecords.find((record) => record.date === today) ?? sleepRecords[0] ?? null;
    const selected = profile?.selectedPractices ?? [];
    const doneToday = new Set(
      data.dailyPractices.filter((record) => record.date === today && record.completed && selected.includes(record.practiceId)).map((record) => record.practiceId),
    );
    const todayKcal = sum(mealsToday.map((record) => record.nutrition?.kcal ?? 0));
    const nextUp = todaysUpcoming(data.reminders, now).slice(0, 4);
    return { mealsToday, plan, waterToday, activityToday, sleep, selected, doneToday, todayKcal, nextUp };
  }, [data, profile?.selectedPractices, today, now]);

  const weekly = useMemo(() => {
    const selectedCount = profile?.selectedPractices.length ?? 0;
    return lastNDays(7).map((date) => {
      const label = format(parseISO(date), 'EEE');
      const water = sum(data.hydrationRecords.filter((record) => format(new Date(record.timestamp), 'yyyy-MM-dd') === date).map((record) => record.quantityMl));
      const activity = sum(data.activityRecords.filter((record) => format(new Date(record.timestamp), 'yyyy-MM-dd') === date).map((record) => record.durationMinutes));
      const sleepRecord = data.sleepRecords.find((record) => record.date === date);
      const completed = new Set(data.dailyPractices.filter((record) => record.date === date && record.completed).map((record) => record.practiceId));
      const routine = selectedCount > 0 ? Math.round((Array.from(completed).filter((id) => profile?.selectedPractices.includes(id)).length / selectedCount) * 100) : 0;
      return {
        label,
        water,
        activity,
        sleep: sleepRecord ? Math.round((sleepRecord.durationMinutes / 60) * 10) / 10 : 0,
        routine,
      };
    });
  }, [data, profile?.selectedPractices]);

  const currentSeason = ritual.data?.seasons.find((season) => season.season === ritual.data?.currentSeason) ?? null;
  const widgets = (profile?.dashboardWidgets ?? ALL_WIDGETS.map(([id]) => id)) as WidgetId[];

  const greeting = now.getHours() < 12 ? t('dashboard.greetingMorning') : now.getHours() < 17 ? t('dashboard.greetingAfternoon') : t('dashboard.greetingEvening');
  const name = profile?.name?.trim();
  const displayName = name || t('common.guest');

  const openCustomize = () => {
    setSelectedWidgets(widgets);
    setCustomizing(true);
  };

  const saveWidgets = async () => {
    try {
      await updateProfile({ dashboardWidgets: selectedWidgets.length > 0 ? selectedWidgets : ['meals'] });
      toast.success(t('common.saved'));
      setCustomizing(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    }
  };

  const togglePractice = async (practiceId: string, practiceName: string) => {
    const existing = data.dailyPractices.find((record) => record.practiceId === practiceId && record.date === today);
    try {
      if (existing) {
        await updateRecord('dailyPractices', existing.id, {
          completed: !existing.completed,
          timestamp: new Date().toISOString(),
        });
      } else {
        await addRecord('dailyPractices', {
          practiceId,
          practiceName,
          date: today,
          completed: true,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    }
  };

  const show = (id: WidgetId) => widgets.includes(id);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={format(now, 'EEEE, d MMMM')}
        title={`${greeting}${name ? `, ${name}` : ''}`}
        text={t('dashboard.subtitle')}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={openCustomize}>
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              {t('dashboard.customize')}
            </Button>
            <Button size="sm" onClick={() => navigate('/assistant')}>
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {t('dashboard.askAssistant')}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={t('dashboard.waterToday')} value={metrics.waterToday} unit={t('common.ml')} icon={<Droplets className="h-5 w-5" />} hint={t('activity.waterGoalNote')} />
        <StatCard label={t('dashboard.activityToday')} value={metrics.activityToday} unit={t('common.minutes')} tone="blue" icon={<Activity className="h-5 w-5" />} />
        <StatCard label={t('dashboard.sleepLastNight')} value={metrics.sleep ? formatMinutes(metrics.sleep.durationMinutes) : '—'} tone="violet" icon={<Moon className="h-5 w-5" />} hint={metrics.sleep ? format(parseISO(metrics.sleep.date), 'd MMM') : t('activity.noSleepLastNight')} />
        <StatCard
          label={t('dashboard.practicesToday')}
          value={t('dashboard.practicesOf', { done: metrics.doneToday.size, total: metrics.selected.length })}
          tone="amber"
          icon={<Check className="h-5 w-5" />}
          hint={metrics.todayKcal > 0 ? `${Math.round(metrics.todayKcal)} ${t('common.kcal')} recorded` : undefined}
        />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-1 text-xs font-bold uppercase tracking-wide text-ink-500">{t('dashboard.quickActions')}</p>
          <Button variant="soft" size="sm" onClick={() => navigate('/nutrition')}><Camera className="h-4 w-4" />{t('dashboard.scanFood')}</Button>
          <Button variant="soft" size="sm" onClick={() => navigate('/activity?tab=water')}><Droplets className="h-4 w-4" />{t('dashboard.logWater')}</Button>
          <Button variant="soft" size="sm" onClick={() => navigate('/activity?tab=activity')}><Dumbbell className="h-4 w-4" />{t('dashboard.logActivity')}</Button>
          <Button variant="soft" size="sm" onClick={() => navigate('/activity?tab=sleep')}><Moon className="h-4 w-4" />{t('dashboard.logSleep')}</Button>
          <Button variant="soft" size="sm" onClick={() => navigate('/reminders')}><Bell className="h-4 w-4" />{t('dashboard.addReminder')}</Button>
        </div>
      </Card>

      {!config?.capabilities.ai ? (
        <InfoNote tone="warning" title={t('config.aiTitle')}>
          {t('config.aiText')} <button type="button" onClick={() => navigate('/profile')} className="font-bold underline underline-offset-2">{t('config.settings')}</button>
        </InfoNote>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {show('meals') ? (
          <Card className="p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('dashboard.todaysMeals')}</h2>
                <p className="mt-0.5 text-xs text-ink-500">{metrics.plan ? t('diet.planTitle', { date: format(now, 'd MMM') }) : t('dashboard.noPlan')}</p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => navigate('/diet')}>{t('dashboard.viewPlan')}</Button>
                <Button size="sm" onClick={() => navigate('/nutrition')}><Plus className="h-4 w-4" />{t('dashboard.scanFood')}</Button>
              </div>
            </div>
            {metrics.plan ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {metrics.plan.meals.map((meal) => (
                  <div key={`${meal.mealType}-${meal.time}`} className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{t(`meal.${meal.mealType === 'mid_morning' ? 'midMorning' : meal.mealType === 'evening_snack' ? 'eveningSnack' : meal.mealType}` as never)}</p>
                      <span className="text-[11px] text-ink-500">{displayTime(meal.time)}</span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-ink-900">{meal.items.map((item) => item.name).join(', ')}</p>
                    {meal.mealTotals ? <p className="mt-1 text-xs text-ink-500">{Math.round(meal.mealTotals.kcal)} kcal · {meal.mealTotals.protein} g protein</p> : <p className="mt-1 text-xs text-ink-400">{t('common.estimated')}</p>}
                  </div>
                ))}
              </div>
            ) : metrics.mealsToday.length > 0 ? (
              <div className="mt-4 divide-y divide-ink-100">
                {metrics.mealsToday.slice(-4).reverse().map((record) => (
                  <div key={record.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink-900">{record.foodName}</p>
                      <p className="text-xs text-ink-500">{displayTime(format(new Date(record.timestamp), 'HH:mm'))} · {record.quantity}</p>
                    </div>
                    {record.nutrition ? <Badge tone="neutral">{Math.round(record.nutrition.kcal)} kcal</Badge> : <Badge tone="outline">{t('common.estimated')}</Badge>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState icon={<Utensils className="h-5 w-5" />} title={t('dashboard.noMeals')} text={t('dashboard.noScans')} action={<Button size="sm" onClick={() => navigate('/nutrition')}>{t('dashboard.scanFood')}</Button>} />
              </div>
            )}
          </Card>
        ) : null}

        {show('hydration') ? (
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('dashboard.waterToday')}</h2>
                <p className="mt-0.5 text-xs text-ink-500">{t('activity.waterGoalNote')}</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Droplets className="h-5 w-5" /></span>
            </div>
            <div className="mt-4 flex items-center gap-5">
              <ProgressRing value={Math.min(100, (metrics.waterToday / 2000) * 100)} label={`${metrics.waterToday}`} />
              <div>
                <p className="text-2xl font-bold text-ink-950">{metrics.waterToday} <span className="text-sm text-ink-500">ml</span></p>
                <p className="mt-1 text-xs text-ink-500">{t('common.today')}</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => navigate('/activity?tab=water')}><Plus className="h-4 w-4" />{t('dashboard.logWater')}</Button>
              </div>
            </div>
          </Card>
        ) : null}

        {show('activity') ? (
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('dashboard.activityToday')}</h2>
                <p className="mt-0.5 text-xs text-ink-500">{t('activity.subtitle')}</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Activity className="h-5 w-5" /></span>
            </div>
            <p className="mt-4 text-2xl font-bold text-ink-950">{metrics.activityToday} <span className="text-sm font-semibold text-ink-500">{t('common.minutes')}</span></p>
            <p className="mt-1 text-xs text-ink-500">{t('activity.weekSummary')}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => navigate('/activity?tab=activity')}><Plus className="h-4 w-4" />{t('dashboard.logActivity')}</Button>
          </Card>
        ) : null}

        {show('sleep') ? (
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('dashboard.sleepLastNight')}</h2>
                <p className="mt-0.5 text-xs text-ink-500">{t('activity.sleepHint')}</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Moon className="h-5 w-5" /></span>
            </div>
            {metrics.sleep ? (
              <>
                <p className="mt-4 text-2xl font-bold text-ink-950">{formatMinutes(metrics.sleep.durationMinutes)}</p>
                <p className="mt-1 text-xs text-ink-500">{displayTime(metrics.sleep.bedtime)} → {displayTime(metrics.sleep.wakeTime)}{metrics.sleep.quality ? ` · ${metrics.sleep.quality}/5` : ''}</p>
              </>
            ) : (
              <p className="mt-4 rounded-lg border border-dashed border-ink-200 bg-ink-50 px-3 py-4 text-sm text-ink-500">{t('activity.noSleepLastNight')}</p>
            )}
            <Button variant="outline" size="sm" className="mt-3" onClick={() => navigate('/activity?tab=sleep')}><Plus className="h-4 w-4" />{t('dashboard.logSleep')}</Button>
          </Card>
        ) : null}

        {show('reminders') ? (
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('dashboard.upcomingReminders')}</h2>
                <p className="mt-0.5 text-xs text-ink-500">{t('reminders.subtitle')}</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><Bell className="h-5 w-5" /></span>
            </div>
            {metrics.nextUp.length > 0 ? (
              <ul className="mt-3 divide-y divide-ink-100">
                {metrics.nextUp.map((occurrence) => (
                  <li key={`${occurrence.reminder.id}-${occurrence.time}`} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <ContentIcon name="bell" className="h-4 w-4 shrink-0 text-brand-600" />
                      <span className="truncate text-sm font-semibold text-ink-800">{occurrence.reminder.title}</span>
                    </div>
                    <span className="text-xs font-medium text-ink-500">{displayTime(occurrence.time)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 rounded-lg border border-dashed border-ink-200 bg-ink-50 px-3 py-4 text-sm text-ink-500">{t('dashboard.noReminders')}</p>
            )}
            <div className="mt-3 flex gap-2">
              <Button variant="outline" size="sm" onClick={() => navigate('/reminders')}><Plus className="h-4 w-4" />{t('dashboard.addReminder')}</Button>
              <Button variant="ghost" size="sm" onClick={() => navigate('/reminders')}>{t('dashboard.viewAllReminders')}</Button>
            </div>
          </Card>
        ) : null}

        {show('practices') ? (
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('dashboard.practiceChecklist')}</h2>
                <p className="mt-0.5 text-xs text-ink-500">{t('living.routineText')}</p>
              </div>
              <ProgressRing value={metrics.selected.length ? (metrics.doneToday.size / metrics.selected.length) * 100 : 0} size={52} stroke={6} />
            </div>
            {metrics.selected.length === 0 ? (
              <EmptyState icon={<Leaf className="h-5 w-5" />} title={t('dashboard.noPractices')} className="mt-3 border-0 bg-transparent py-6" action={<Button size="sm" variant="outline" onClick={() => navigate('/living')}>{t('dashboard.choosePractices')}</Button>} />
            ) : (
              <ul className="mt-3 divide-y divide-ink-100">
                {metrics.selected.slice(0, 5).map((id) => {
                  const info = practiceNames.get(id);
                  const done = metrics.doneToday.has(id);
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => void togglePractice(id, info?.name ?? id)}
                        className="flex w-full items-center gap-2.5 py-2 text-left hover:text-brand-800"
                        aria-pressed={done}
                      >
                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${done ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent'}`}>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className={`text-sm ${done ? 'text-ink-500 line-through' : 'font-medium text-ink-800'}`}>{info?.name ?? id}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => navigate('/living')}>{t('dashboard.choosePractices')}</Button>
          </Card>
        ) : null}

        {show('charts') ? (
          <div className="grid gap-4 lg:col-span-2 lg:grid-cols-2">
            <TrendChart
              title={t('dashboard.weeklyHydration')}
              data={weekly}
              series={[{ key: 'water', label: t('activity.waterWeek'), color: '#2f936c' }]}
              unit=" ml"
              emptyHint={t('dashboard.noChartData')}
            />
            <TrendChart
              title={t('dashboard.weeklyActivity')}
              data={weekly}
              type="line"
              series={[{ key: 'activity', label: t('activity.activityWeek'), color: '#0284c7' }]}
              unit=" min"
              emptyHint={t('dashboard.noChartData')}
            />
          </div>
        ) : null}

        {show('seasonal') ? (
          <Card className="mesh-card p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-brand-700 shadow-sm"><Sparkles className="h-5 w-5" /></span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{t('dashboard.seasonalTip')}</p>
                  <h2 className="mt-1 text-base font-bold text-ink-950">
                    {currentSeason ? currentSeason.title : t('seasonal.title')}
                  </h2>
                  {currentSeason ? <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-600">{currentSeason.summary}</p> : null}
                </div>
              </div>
              <Button variant="outline" size="sm" className="bg-white/80" onClick={() => navigate('/seasonal')}>
                {currentSeason ? t('dashboard.seasonalCta', { season: t(`seasonal.season.${currentSeason.season}` as never) }) : t('seasonal.title')}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        ) : null}
      </div>

      {show('meals') && metrics.mealsToday.length > 0 ? (
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink-950">{t('dashboard.recentScans')}</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('/nutrition')}>{t('common.viewAll')}</Button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {metrics.mealsToday.slice(-4).reverse().map((record) => (
              <div key={record.id} className="rounded-xl border border-ink-100 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold text-ink-900">{record.foodName}</p>
                  <Badge tone="outline">{record.mealType}</Badge>
                </div>
                <p className="mt-1 text-xs text-ink-500">{record.quantity} · {displayTime(format(new Date(record.timestamp), 'HH:mm'))}</p>
                {record.nutrition ? <div className="mt-2"><NutrientGrid nutrients={record.nutrition} compact /></div> : null}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Modal
        open={customizing}
        onClose={() => setCustomizing(false)}
        title={t('dashboard.customizeTitle')}
        description={t('dashboard.customizeText')}
        footer={
          <>
            <Button variant="outline" onClick={() => setCustomizing(false)}>{t('common.cancel')}</Button>
            <Button onClick={() => void saveWidgets()}>{t('common.save')}</Button>
          </>
        }
      >
        <div className="space-y-1">
          {ALL_WIDGETS.map(([id, label]) => (
            <Checkbox
              key={id}
              label={t(label)}
              checked={selectedWidgets.includes(id)}
              onChange={(event) =>
                setSelectedWidgets((current) =>
                  event.target.checked ? [...current, id] : current.filter((value) => value !== id),
                )
              }
            />
          ))}
        </div>
      </Modal>

      {!profile?.onboarded ? (
        <InfoNote tone="info">
          <button type="button" onClick={() => navigate('/onboarding')} className="font-semibold underline underline-offset-2">
            {t('profile.onboardingLink')}
          </button>
        </InfoNote>
      ) : null}

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="max-w-2xl text-xs leading-relaxed text-ink-500">{t('common.medicalDisclaimer')}</p>
        <Button variant="outline" size="sm" onClick={() => navigate('/privacy')}>{t('profile.viewPrivacy')}</Button>
      </Card>
    </div>
  );
}
