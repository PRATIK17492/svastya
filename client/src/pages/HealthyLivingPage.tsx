import { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Leaf,
  Minus,
  Plus,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { useDinacharya, usePractices } from '../hooks/useWellness';
import { formatMinutes, lastNDays, todayISO } from '../lib/utils';
import type { DinacharyaPractice, SustainablePractice } from '../types';
import { ContentIcon } from '../components/ContentIcon';
import { SpeakButton } from '../components/SpeakButton';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InfoNote,
  LoadingBlock,
  PageHeader,
  ProgressRing,
  Tabs,
} from '../components/ui';

type TabId = 'dinacharya' | 'practices';
type RoutineInfo = { name: string; icon: string; timeOfDay: DinacharyaPractice['timeOfDay']; source: 'dinacharya' | 'practice' };

function defaultTime(timeOfDay: DinacharyaPractice['timeOfDay']): string {
  if (timeOfDay === 'morning') return '07:00';
  if (timeOfDay === 'day') return '12:30';
  if (timeOfDay === 'evening') return '20:30';
  return '08:00';
}

export function HealthyLivingPage() {
  const { t } = useSettings();
  const { profile, data, updateProfile, addRecord, updateRecord } = useData();
  const dinacharya = useDinacharya();
  const practices = usePractices();
  const [tab, setTab] = useState<TabId>('dinacharya');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState<string>('all');
  const [times, setTimes] = useState<Record<string, string>>(profile?.practiceTimes ?? {});
  const [busyId, setBusyId] = useState<string | null>(null);
  const today = todayISO();

  const selected = profile?.selectedPractices ?? [];

  const routineInfo = useMemo(() => {
    const map = new Map<string, RoutineInfo>();
    dinacharya.data?.items.forEach((item) => map.set(item.id, { name: item.title, icon: item.icon, timeOfDay: item.timeOfDay, source: 'dinacharya' }));
    practices.data?.practices.forEach((item) => map.set(item.id, { name: item.title, icon: 'leaf', timeOfDay: 'any', source: 'practice' }));
    return map;
  }, [dinacharya.data, practices.data]);

  const doneToday = useMemo(() => {
    const set = new Set<string>();
    data.dailyPractices.filter((record) => record.date === today && record.completed).forEach((record) => set.add(record.practiceId));
    return set;
  }, [data.dailyPractices, today]);

  const weeklyProgress = useMemo(() => {
    if (selected.length === 0) return 0;
    const days = lastNDays(7);
    const completed = data.dailyPractices.filter((record) => record.completed && selected.includes(record.practiceId) && days.includes(record.date));
    return Math.min(100, Math.round((completed.length / (selected.length * 7)) * 100));
  }, [data.dailyPractices, selected]);

  const toggleExpanded = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addToRoutine = async (id: string, timeOfDay: DinacharyaPractice['timeOfDay']) => {
    setBusyId(id);
    try {
      const time = times[id] || defaultTime(timeOfDay);
      const nextTimes = { ...times, [id]: time };
      setTimes(nextTimes);
      await updateProfile({
        selectedPractices: selected.includes(id) ? selected : [...selected, id],
        practiceTimes: nextTimes,
      });
      toast.success(t('living.addedToRoutine'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setBusyId(null);
    }
  };

  const removeFromRoutine = async (id: string) => {
    setBusyId(id);
    try {
      const nextTimes = { ...times };
      delete nextTimes[id];
      setTimes(nextTimes);
      await updateProfile({
        selectedPractices: selected.filter((value) => value !== id),
        practiceTimes: nextTimes,
      });
      toast.success(t('living.removedFromRoutine'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setBusyId(null);
    }
  };

  const saveTime = async (id: string, time: string) => {
    const nextTimes = { ...times, [id]: time };
    setTimes(nextTimes);
    try {
      await updateProfile({ practiceTimes: nextTimes });
      toast.success(t('living.routineTimeSaved'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    }
  };

  const createReminder = async (id: string, title: string, timeOfDay: DinacharyaPractice['timeOfDay']) => {
    setBusyId(id);
    try {
      const time = times[id] || defaultTime(timeOfDay);
      await addRecord('reminders', {
        title,
        description: t('living.routineReminderNote'),
        category: 'routine',
        times: [time],
        repeat: 'daily',
        days: [0, 1, 2, 3, 4, 5, 6],
        startDate: today,
        endDate: null,
        enabled: true,
        notification: { browser: profile?.reminderPreferences.browser ?? false },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      toast.success(t('living.reminderCreated'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setBusyId(null);
    }
  };

  const toggleDone = async (id: string, name: string) => {
    setBusyId(id);
    const existing = data.dailyPractices.find((record) => record.practiceId === id && record.date === today);
    try {
      if (existing) {
        await updateRecord('dailyPractices', existing.id, { completed: !existing.completed, timestamp: new Date().toISOString() });
        toast.success(t(existing.completed ? 'living.practiceUndone' : 'living.practiceDone'));
      } else {
        await addRecord('dailyPractices', {
          practiceId: id,
          practiceName: name,
          date: today,
          completed: true,
          timestamp: new Date().toISOString(),
        });
        toast.success(t('living.practiceDone'));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setBusyId(null);
    }
  };

  const filteredPractices = useMemo(() => {
    const list = practices.data?.practices ?? [];
    return category === 'all' ? list : list.filter((practice) => practice.category === category);
  }, [practices.data, category]);

  const loading = dinacharya.loading || practices.loading;
  const loadError = dinacharya.error || practices.error;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('living.eyebrow')} title={t('living.title')} text={t('living.subtitle')} />

      <InfoNote tone="info" title={t('living.evidenceNote')}>
        {dinacharya.data?.disclaimer ?? t('common.medicalDisclaimer')}
      </InfoNote>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink-950">{t('living.routineTitle')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('living.routineText')}</p>
            </div>
            <Badge tone="brand">{t('living.totalSelected', { count: selected.length })}</Badge>
          </div>

          {selected.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<Leaf className="h-5 w-5" />}
                title={t('living.noRoutine')}
                text={t('living.noSelectionHint')}
                className="border-0 bg-ink-50/40 py-6"
              />
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-ink-100">
              {selected.map((id) => {
                const info = routineInfo.get(id);
                const done = doneToday.has(id);
                return (
                  <li key={id} className="flex flex-wrap items-center gap-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => void toggleDone(id, info?.name ?? id)}
                      disabled={busyId === id}
                      aria-pressed={done}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${done ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white text-transparent hover:border-brand-400'}`}
                      aria-label={done ? t('living.practiceUndone') : t('living.markDone')}
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <span className={`min-w-0 flex-1 text-sm ${done ? 'text-ink-500 line-through' : 'font-medium text-ink-800'}`}>
                      {info?.name ?? id}
                    </span>
                    <label className="flex items-center gap-1.5 text-xs text-ink-500">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">{t('living.setTime')}</span>
                      <input
                        type="time"
                        value={times[id] ?? defaultTime(info?.timeOfDay ?? 'any')}
                        onChange={(event) => setTimes((current) => ({ ...current, [id]: event.target.value }))}
                        onBlur={(event) => void saveTime(id, event.target.value)}
                        className="rounded-lg border border-ink-200 px-2 py-1 text-xs text-ink-700"
                      />
                    </label>
                    <button type="button" onClick={() => void removeFromRoutine(id)} disabled={busyId === id} className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-700" aria-label={t('common.remove')}>
                      <Minus className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-4 flex items-center gap-4 rounded-xl bg-brand-50/70 p-3">
            <ProgressRing value={weeklyProgress} size={62} stroke={6} />
            <div>
              <p className="text-sm font-bold text-brand-950">{t('living.weeklyProgress')}</p>
              <p className="text-xs text-brand-800">{t('living.routineConsistency')} · {weeklyProgress}%</p>
            </div>
          </div>
          <p className="mt-2 text-xs text-ink-500">{t('living.routineReminderNote')}</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold text-ink-950">{t('living.todaysChecklist')}</h2>
          <p className="mt-1 text-xs text-ink-500">{t('living.completePct', { value: selected.length ? Math.round((doneToday.size / selected.length) * 100) : 0 })}</p>
          <ul className="mt-3 space-y-1.5">
            {selected.slice(0, 8).map((id) => (
              <li key={id} className="flex items-center gap-2 text-sm">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full ${doneToday.has(id) ? 'bg-brand-600 text-white' : 'border border-ink-300 bg-white text-transparent'}`}>
                  <Check className="h-3 w-3" />
                </span>
                <span className={doneToday.has(id) ? 'text-ink-500 line-through' : 'text-ink-700'}>{routineInfo.get(id)?.name ?? id}</span>
              </li>
            ))}
          </ul>
          {selected.length === 0 ? <p className="mt-3 text-xs text-ink-500">{t('living.noSelectionHint')}</p> : null}
          <p className="mt-4 border-t border-ink-100 pt-3 text-xs leading-relaxed text-ink-500">{t('living.account')}</p>
        </Card>
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'dinacharya', label: t('living.tabDinacharya'), icon: <Sparkles className="h-4 w-4" />, count: dinacharya.data?.items.length },
          { id: 'practices', label: t('living.tabPractices'), icon: <Leaf className="h-4 w-4" />, count: practices.data?.practices.length },
        ]}
      />

      {loading ? <LoadingBlock label={t('common.loading')} /> : null}
      {loadError ? (
        <ErrorState
          message={loadError}
          onRetry={() => {
            dinacharya.reload();
            practices.reload();
          }}
        />
      ) : null}

      {tab === 'dinacharya' && !loading && !loadError ? (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-600">{dinacharya.data?.items.length ?? 0} · {t('living.dinacharyaTabNote')}</p>
            <Badge tone="amber">{t('common.traditionalKnowledge')}</Badge>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {(dinacharya.data?.items ?? []).map((practice) => (
              <DinacharyaCard
                key={practice.id}
                practice={practice}
                inRoutine={selected.includes(practice.id)}
                done={doneToday.has(practice.id)}
                expanded={expanded.has(practice.id)}
                busy={busyId === practice.id}
                onToggleExpand={() => toggleExpanded(practice.id)}
                onAdd={() => void addToRoutine(practice.id, practice.timeOfDay)}
                onRemove={() => void removeFromRoutine(practice.id)}
                onDone={() => void toggleDone(practice.id, practice.title)}
                onReminder={() => void createReminder(practice.id, practice.title, practice.timeOfDay)}
              />
            ))}
          </div>
          {dinacharya.data?.note ? <p className="mt-3 text-xs leading-relaxed text-ink-500">{dinacharya.data.note}</p> : null}
        </section>
      ) : null}

      {tab === 'practices' && !loading && !loadError ? (
        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${category === 'all' ? 'border-brand-400 bg-brand-50 text-brand-900' : 'border-ink-200 bg-white text-ink-600'}`}
            >
              {t('living.filterAll')}
            </button>
            {(practices.data?.categories ?? []).map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setCategory(entry.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${category === entry.id ? 'border-brand-400 bg-brand-50 text-brand-900' : 'border-ink-200 bg-white text-ink-600'}`}
              >
                {entry.title}
              </button>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {filteredPractices.map((practice) => (
              <SustainableCard
                key={practice.id}
                practice={practice}
                inRoutine={selected.includes(practice.id)}
                done={doneToday.has(practice.id)}
                expanded={expanded.has(practice.id)}
                busy={busyId === practice.id}
                onToggleExpand={() => toggleExpanded(practice.id)}
                onAdd={() => void addToRoutine(practice.id, 'any')}
                onRemove={() => void removeFromRoutine(practice.id)}
                onDone={() => void toggleDone(practice.id, practice.title)}
                onReminder={() => void createReminder(practice.id, practice.title, 'any')}
              />
            ))}
          </div>
          {filteredPractices.length === 0 ? <EmptyState title={t('common.noData')} className="mt-3" /> : null}
          {practices.data?.note ? <p className="mt-3 text-xs leading-relaxed text-ink-500">{practices.data.note}</p> : null}
        </section>
      ) : null}

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="max-w-2xl text-xs leading-relaxed text-ink-500">{t('living.evidenceNote')}</p>
          <Button variant="outline" size="sm" onClick={() => window.location.assign('/seasonal')}>{t('living.exploreSeasonal')}</Button>
        </div>
      </Card>
    </div>
  );
}

function ActionRow({
  id,
  inRoutine,
  done,
  busy,
  onAdd,
  onRemove,
  onDone,
  onReminder,
}: {
  id: string;
  inRoutine: boolean;
  done: boolean;
  busy: boolean;
  onAdd: () => void;
  onRemove: () => void;
  onDone: () => void;
  onReminder: () => void;
}) {
  const { t } = useSettings();
  return (
    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink-100 pt-3">
      {inRoutine ? (
        <Button variant="soft" size="sm" onClick={onRemove} disabled={busy}>
          <Minus className="h-3.5 w-3.5" />
          {t('living.inRoutine')}
        </Button>
      ) : (
        <Button variant="soft" size="sm" onClick={onAdd} disabled={busy}>
          <Plus className="h-3.5 w-3.5" />
          {t('living.addToRoutine')}
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={onDone} disabled={busy}>
        <Check className="h-3.5 w-3.5" />
        {done ? t('living.doneToday') : t('living.markDone')}
      </Button>
      <Button variant="ghost" size="sm" onClick={onReminder} disabled={busy}>
        <Bell className="h-3.5 w-3.5" />
        {t('living.addReminder')}
      </Button>
      <span className="sr-only">{id}</span>
    </div>
  );
}

function References({ references }: { references: Array<{ title: string; organisation: string; url: string }> }) {
  const { t } = useSettings();
  if (references.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('common.references')}</p>
      <ul className="mt-1 space-y-1">
        {references.map((reference) => (
          <li key={reference.url}>
            <a href={reference.url} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand-700 hover:underline">
              {reference.organisation} — {reference.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DinacharyaCard({
  practice,
  inRoutine,
  done,
  expanded,
  busy,
  onToggleExpand,
  onAdd,
  onRemove,
  onDone,
  onReminder,
}: {
  practice: DinacharyaPractice;
  inRoutine: boolean;
  done: boolean;
  expanded: boolean;
  busy: boolean;
  onToggleExpand: () => void;
  onAdd: () => void;
  onRemove: () => void;
  onDone: () => void;
  onReminder: () => void;
}) {
  const { t } = useSettings();
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <ContentIcon name={practice.icon} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-base font-bold text-ink-950">{practice.title}</h3>
            {done ? <Badge tone="brand">{t('common.done')}</Badge> : null}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-600">{practice.summary}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone="amber">{t('common.traditional')}</Badge>
        <Badge tone="neutral">{practice.timeOfDay}</Badge>
        <SpeakButton text={`${practice.title}. ${practice.summary}. ${practice.science}`} label={t('living.speakSummary')} />
      </div>

      {expanded ? (
        <div className="mt-4 space-y-3 border-t border-ink-100 pt-3 text-sm">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">{t('living.traditional')}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-700">{practice.traditional}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('living.steps')}</p>
            <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-ink-700">
              {practice.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('living.benefits')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-700">
              {practice.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}
            </ul>
          </div>
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800">{t('living.science')}</p>
            <p className="mt-1 text-xs leading-relaxed text-sky-950">{practice.science}</p>
          </div>
          <div>
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-red-700"><ShieldAlert className="h-3.5 w-3.5" />{t('living.precautions')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-700">
              {practice.precautions.map((precaution) => <li key={precaution}>{precaution}</li>)}
            </ul>
          </div>
          <References references={practice.references} />
        </div>
      ) : null}

      <div className="mt-auto">
        <ActionRow id={practice.id} inRoutine={inRoutine} done={done} busy={busy} onAdd={onAdd} onRemove={onRemove} onDone={onDone} onReminder={onReminder} />
        <button type="button" onClick={onToggleExpand} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
          <BookOpen className="h-3.5 w-3.5" />
          {expanded ? t('seasonal.hideDetails') : t('seasonal.readMore')}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
    </Card>
  );
}

function SustainableCard({
  practice,
  inRoutine,
  done,
  expanded,
  busy,
  onToggleExpand,
  onAdd,
  onRemove,
  onDone,
  onReminder,
}: {
  practice: SustainablePractice;
  inRoutine: boolean;
  done: boolean;
  expanded: boolean;
  busy: boolean;
  onToggleExpand: () => void;
  onAdd: () => void;
  onRemove: () => void;
  onDone: () => void;
  onReminder: () => void;
}) {
  const { t } = useSettings();
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Leaf className="h-5 w-5" /></span>
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-base font-bold text-ink-950">{practice.title}</h3>
            {done ? <Badge tone="brand">{t('common.done')}</Badge> : null}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-600">{practice.summary}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone="brand">{t(`living.category.${practice.category}` as never)}</Badge>
        <Badge tone="neutral">{practice.references.length} {t('common.sources').toLowerCase()}</Badge>
      </div>

      {expanded ? (
        <div className="mt-4 space-y-3 border-t border-ink-100 pt-3 text-sm">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('common.why')}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-700">{practice.why}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('common.how')}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-700">{practice.how}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('living.steps')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-700">
              {practice.examples.map((example) => <li key={example}>{example}</li>)}
            </ul>
          </div>
          {practice.precautions ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-amber-800">{t('living.precautions')}</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-950">{practice.precautions}</p>
            </div>
          ) : null}
          <References references={practice.references} />
        </div>
      ) : null}

      <div className="mt-auto">
        <ActionRow id={practice.id} inRoutine={inRoutine} done={done} busy={busy} onAdd={onAdd} onRemove={onRemove} onDone={onDone} onReminder={onReminder} />
        <button type="button" onClick={onToggleExpand} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
          <BookOpen className="h-3.5 w-3.5" />
          {expanded ? t('seasonal.hideDetails') : t('seasonal.readMore')}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>
    </Card>
  );
}
