import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiErrorMessage, apiFetch } from '../lib/api';
import { useConfig } from '../contexts/ConfigContext';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { displayDate, displayTime, lastNDays, normalizeList, todayISO } from '../lib/utils';
import { MEAL_TYPES, mealLabelKey } from '../lib/meals';
import type {
  EnrichedPlanResponse,
  FoodPreference,
  MealPlan,
  MealStatus,
  MealType,
  Nutrients,
  PlanItem,
  PlannedMeal,
  RecoveryResponse,
  RecoveryResult,
} from '../types';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  InfoNote,
  Input,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui';
import { NutrientGrid } from '../components/Nutrients';

interface PlanView {
  meals: PlannedMeal[];
  summary: string;
  safetyNote: string;
  dayTotals: Nutrients | null;
  nutritionNote: string;
}

const FOOD_PREFERENCES: Array<[FoodPreference, 'pref.vegetarian' | 'pref.eggetarian' | 'pref.nonVegetarian' | 'pref.vegan']> = [
  ['vegetarian', 'pref.vegetarian'],
  ['eggetarian', 'pref.eggetarian'],
  ['non_vegetarian', 'pref.nonVegetarian'],
  ['vegan', 'pref.vegan'],
];

const STATUS_OPTIONS: Array<[MealStatus, 'diet.markCompleted' | 'diet.markSkipped' | 'diet.markDelayed' | 'diet.markReplaced']> = [
  ['completed', 'diet.markCompleted'],
  ['skipped', 'diet.markSkipped'],
  ['delayed', 'diet.markDelayed'],
  ['replaced', 'diet.markReplaced'],
];

function round(value: number, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function recalculate(plan: PlanView): PlanView {
  const meals = plan.meals.map((meal) => {
    const values = meal.items.map((item) => item.nutrition);
    if (values.every((value) => value === null)) return { ...meal, mealTotals: null };
    return {
      ...meal,
      mealTotals: {
        kcal: Math.round(values.reduce((total, value) => total + (value?.kcal ?? 0), 0)),
        protein: round(values.reduce((total, value) => total + (value?.protein ?? 0), 0)),
        carbs: round(values.reduce((total, value) => total + (value?.carbs ?? 0), 0)),
        fat: round(values.reduce((total, value) => total + (value?.fat ?? 0), 0)),
        fibre: round(values.reduce((total, value) => total + (value?.fibre ?? 0), 0)),
      },
    };
  });
  const totals = meals.map((meal) => meal.mealTotals);
  const dayTotals = totals.every((value) => value === null)
    ? null
    : {
        kcal: Math.round(totals.reduce((total, value) => total + (value?.kcal ?? 0), 0)),
        protein: round(totals.reduce((total, value) => total + (value?.protein ?? 0), 0)),
        carbs: round(totals.reduce((total, value) => total + (value?.carbs ?? 0), 0)),
        fat: round(totals.reduce((total, value) => total + (value?.fat ?? 0), 0)),
        fibre: round(totals.reduce((total, value) => total + (value?.fibre ?? 0), 0)),
      };
  return { ...plan, meals, dayTotals };
}

export function DietPlannerPage() {
  const { t, language } = useSettings();
  const { config } = useConfig();
  const { profile, data, addRecord, updateRecord, removeRecord } = useData();
  const [prefsOpen, setPrefsOpen] = useState(true);
  const [foodPreference, setFoodPreference] = useState<FoodPreference>(profile?.foodPreference ?? 'vegetarian');
  const [allergies, setAllergies] = useState((profile?.allergies ?? []).join(', '));
  const [dislikes, setDislikes] = useState((profile?.dislikes ?? []).join(', '));
  const [cuisines, setCuisines] = useState((profile?.cuisines ?? []).join(', '));
  const [region, setRegion] = useState(profile?.region ?? '');
  const [notes, setNotes] = useState('');
  const [mealTimes, setMealTimes] = useState<Record<MealType, string>>({
    breakfast: '08:00',
    mid_morning: '11:00',
    lunch: '13:00',
    evening_snack: '17:00',
    dinner: '20:00',
  });
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [planDate, setPlanDate] = useState(todayISO());
  const [savedPlanId, setSavedPlanId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [regeneratingMeal, setRegeneratingMeal] = useState<MealType | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MealPlan | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [recoveryMeal, setRecoveryMeal] = useState<MealType | null>(null);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<RecoveryResult | null>(null);

  const aiUnavailable = config ? !config.capabilities.ai : false;

  const weeklyPlans = useMemo(() => {
    const cutoff = lastNDays(7)[0];
    return data.mealPlans
      .filter((entry) => entry.date >= cutoff)
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  }, [data.mealPlans]);

  const buildPreferences = () => ({
    foodPreference,
    allergies: normalizeList(allergies.split(',')),
    dislikes: normalizeList(dislikes.split(',')),
    cuisines: normalizeList(cuisines.split(',')),
    region: region.trim() || undefined,
    mealTimings: mealTimes,
    notes: notes.trim() || undefined,
    language,
  });

  const generate = async (onlyMeal?: MealType) => {
    if (onlyMeal) setRegeneratingMeal(onlyMeal);
    else setGenerating(true);
    setError(null);
    try {
      const response = await apiFetch<EnrichedPlanResponse>('/diet/generate', {
        method: 'POST',
        body: { preferences: buildPreferences(), date: todayISO(), ...(onlyMeal ? { onlyMeal } : {}) },
      });
      const meals = response.plan.meals.map((meal) => ({ ...meal, status: meal.status ?? 'planned' })) as PlannedMeal[];
      if (onlyMeal && plan) {
        const replacement = meals.find((meal) => meal.mealType === onlyMeal);
        const next = recalculate({
          ...plan,
          meals: replacement ? plan.meals.map((meal) => (meal.mealType === onlyMeal ? replacement : meal)) : plan.meals,
        });
        setPlan(next);
        if (savedPlanId) await updateRecord('mealPlans', savedPlanId, { meals: next.meals, dayTotals: next.dayTotals, updatedAt: new Date().toISOString() });
        toast.success(t('diet.regenerating'));
      } else {
        setPlan({
          meals,
          summary: response.plan.summary,
          safetyNote: response.plan.safetyNote,
          dayTotals: response.plan.dayTotals,
          nutritionNote: response.plan.nutritionNote,
        });
        setPlanDate(todayISO());
        setSavedPlanId(null);
        toast.success(t('diet.planTitle', { date: format(new Date(), 'd MMM') }));
      }
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setGenerating(false);
      setRegeneratingMeal(null);
    }
  };

  const savePlan = async () => {
    if (!plan) return;
    setSaving(true);
    setError(null);
    try {
      if (savedPlanId) {
        await updateRecord('mealPlans', savedPlanId, {
          meals: plan.meals,
          summary: plan.summary,
          safetyNote: plan.safetyNote,
          dayTotals: plan.dayTotals,
          updatedAt: new Date().toISOString(),
        });
      } else {
        const created = await addRecord('mealPlans', {
          date: planDate,
          meals: plan.meals,
          preferences: buildPreferences() as Record<string, unknown>,
          summary: plan.summary,
          safetyNote: plan.safetyNote,
          dayTotals: plan.dayTotals,
          source: 'ai',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        setSavedPlanId(created.id);
      }
      toast.success(t('diet.planSaved'));
    } catch (saveError) {
      setError(apiErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const loadPlan = (saved: MealPlan) => {
    setPlan({
      meals: saved.meals,
      summary: saved.summary,
      safetyNote: saved.safetyNote,
      dayTotals: saved.dayTotals,
      nutritionNote: t('diet.nutritionNote'),
    });
    setPlanDate(saved.date);
    setSavedPlanId(saved.id);
    setError(null);
    setRecovery(null);
  };

  const setStatus = async (mealType: MealType, status: MealStatus) => {
    if (!plan) return;
    const next = { ...plan, meals: plan.meals.map((meal) => (meal.mealType === mealType ? { ...meal, status } : meal)) };
    setPlan(next);
    setRecovery(null);
    setRecoveryMeal(status === 'skipped' || status === 'delayed' || status === 'replaced' ? mealType : null);
    if (savedPlanId) {
      try {
        await updateRecord('mealPlans', savedPlanId, { meals: next.meals, updatedAt: new Date().toISOString() });
        toast.success(t('diet.statusSaved'));
      } catch (saveError) {
        toast.error(apiErrorMessage(saveError));
      }
    } else {
      toast.success(t('diet.statusSaved'));
    }
  };

  const useAlternative = (mealType: MealType, itemIndex: number, alternativeIndex: number) => {
    if (!plan) return;
    const next = recalculate({
      ...plan,
      meals: plan.meals.map((meal) => {
        if (meal.mealType !== mealType) return meal;
        return {
          ...meal,
          items: meal.items.map((item, index) => {
            if (index !== itemIndex) return item;
            const alt = item.alternatives[alternativeIndex];
            if (!alt) return item;
            return {
              ...item,
              name: alt.name,
              quantity: alt.quantity,
              grams: alt.grams,
              nutrition: alt.nutrition,
              matchedFoodId: alt.matchedFoodId,
              matchedFoodName: alt.matchedFoodName,
              estimatedGrams: alt.estimatedGrams,
              matchConfidence: alt.matchConfidence,
              allergens: [],
            } satisfies PlanItem;
          }),
        };
      }),
    });
    setPlan(next);
    if (savedPlanId) updateRecord('mealPlans', savedPlanId, { meals: next.meals, dayTotals: next.dayTotals, updatedAt: new Date().toISOString() }).catch(() => undefined);
  };

  const requestRecovery = async (meal: PlannedMeal) => {
    if (!plan) return;
    setRecoveryLoading(true);
    setRecoveryError(null);
    setRecovery(null);
    setRecoveryMeal(meal.mealType);
    try {
      const remaining = plan.meals
        .filter((entry) => entry.time > meal.time && entry.mealType !== meal.mealType)
        .map((entry) => ({ mealType: entry.mealType, time: entry.time, items: entry.items.map((item) => item.name) }));
      const response = await apiFetch<RecoveryResponse>('/diet/recover', {
        method: 'POST',
        body: {
          missedMeal: {
            mealType: meal.mealType,
            plannedTime: meal.time,
            items: meal.items.map((item) => item.name),
          },
          status: meal.status === 'delayed' ? 'delayed' : meal.status === 'replaced' ? 'replaced' : 'skipped',
          preferences: buildPreferences(),
          remainingMeals: remaining,
          availableIngredients: normalizeList(recoveryInput.split(',')),
          localTime: format(new Date(), 'HH:mm'),
          recentMeals: data.mealRecords.slice(-6).map((record) => record.foodName),
        },
      });
      setRecovery(response.recovery);
    } catch (recoveryRequestError) {
      setRecoveryError(apiErrorMessage(recoveryRequestError));
    } finally {
      setRecoveryLoading(false);
    }
  };

  const addMealReminders = async () => {
    if (!plan) return;
    try {
      let added = 0;
      for (const meal of plan.meals) {
        const title = `${t(mealLabelKey(meal.mealType))} · ${t('brand.name')}`;
        const exists = data.reminders.some((reminder) => reminder.title === title && reminder.times.includes(meal.time));
        if (exists) continue;
        await addRecord('reminders', {
          title,
          description: meal.items.map((item) => item.name).join(', '),
          category: 'meal',
          times: [meal.time],
          repeat: 'daily',
          days: [0, 1, 2, 3, 4, 5, 6],
          startDate: todayISO(),
          endDate: null,
          enabled: true,
          notification: { browser: profile?.reminderPreferences.browser ?? false },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        added += 1;
      }
      toast.success(added > 0 ? t('diet.remindersAdded') : t('reminders.saved'));
    } catch (reminderError) {
      toast.error(apiErrorMessage(reminderError));
    }
  };

  const deletePlan = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeRecord('mealPlans', deleteTarget.id);
      if (savedPlanId === deleteTarget.id) setSavedPlanId(null);
      setDeleteTarget(null);
      toast.success(t('common.done'));
    } catch (deleteError) {
      toast.error(apiErrorMessage(deleteError));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('diet.eyebrow')} title={t('diet.title')} text={t('diet.subtitle')} />

      {!config?.capabilities.ai ? (
        <InfoNote tone="warning" title={t('config.aiTitle')}>{t('config.aiText')}</InfoNote>
      ) : null}
      {error ? <ErrorState message={error} onRetry={plan ? () => void generate() : undefined} /> : null}

      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="space-y-4">
          <Card className="p-5">
            <button type="button" onClick={() => setPrefsOpen((value) => !value)} className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={prefsOpen}>
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('diet.preferencesTitle')}</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('diet.preferencesText')}</p>
              </div>
              {prefsOpen ? <ChevronUp className="h-5 w-5 text-ink-400" /> : <ChevronDown className="h-5 w-5 text-ink-400" />}
            </button>

            {prefsOpen ? (
              <div className="mt-4 space-y-3">
                <Select label={t('diet.foodPreference')} value={foodPreference} onChange={(event) => setFoodPreference(event.target.value as FoodPreference)}>
                  {FOOD_PREFERENCES.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
                </Select>
                <Input label={t('diet.allergies')} hint={t('diet.allergiesHint')} value={allergies} onChange={(event) => setAllergies(event.target.value)} placeholder="peanut, dairy" />
                <Input label={t('diet.dislikes')} value={dislikes} onChange={(event) => setDislikes(event.target.value)} placeholder="bitter gourd" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label={t('diet.cuisines')} value={cuisines} onChange={(event) => setCuisines(event.target.value)} placeholder="South Indian, Bengali" />
                  <Input label={t('diet.region')} value={region} onChange={(event) => setRegion(event.target.value)} placeholder={t('onboarding.regionPlaceholder')} />
                </div>
                <div>
                  <p className="mb-1.5 text-sm font-semibold text-ink-800">{t('diet.mealTimes')}</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {MEAL_TYPES.map((entry) => (
                      <Input
                        key={entry.id}
                        label={t(entry.labelKey)}
                        type="time"
                        value={mealTimes[entry.id]}
                        onChange={(event) => setMealTimes((current) => ({ ...current, [entry.id]: event.target.value }))}
                      />
                    ))}
                  </div>
                </div>
                <Textarea label={t('diet.notes')} placeholder={t('diet.notesPlaceholder')} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={400} rows={2} />
                <Button className="w-full" onClick={() => void generate()} loading={generating} disabled={aiUnavailable}>
                  <Sparkles className="h-4 w-4" />
                  {generating ? t('diet.generating') : t('diet.generate')}
                </Button>
              </div>
            ) : null}
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink-950">{t('diet.weeklyTitle')}</h2>
              <Badge tone="neutral">{weeklyPlans.length}</Badge>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('diet.weeklyText')}</p>
            {weeklyPlans.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-ink-200 bg-ink-50 px-3 py-4 text-xs text-ink-500">{t('diet.noWeeklyPlans')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-ink-100">
                {weeklyPlans.map((saved) => (
                  <li key={saved.id} className="flex items-center gap-2 py-2.5">
                    <button type="button" onClick={() => loadPlan(saved)} className="min-w-0 flex-1 text-left">
                      <p className="text-sm font-semibold text-ink-900">{displayDate(saved.date, 'EEE, d MMM')}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-ink-500">{saved.summary || saved.meals.map((meal) => meal.mealType).join(' · ')}</p>
                    </button>
                    {saved.dayTotals ? <Badge tone="outline">{Math.round(saved.dayTotals.kcal)} kcal</Badge> : null}
                    <button type="button" onClick={() => setDeleteTarget(saved)} className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-700" aria-label={t('common.delete')}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {!plan ? (
            <Card className="p-5">
              <EmptyState
                icon={<UtensilsCrossed className="h-5 w-5" />}
                title={t('diet.noPlanTitle')}
                text={t('diet.noPlanText')}
                action={<Button onClick={() => void generate()} loading={generating} disabled={aiUnavailable}>{t('diet.generate')}</Button>}
              />
            </Card>
          ) : (
            <>
              <Card className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-ink-950">{t('diet.planTitle', { date: displayDate(planDate, 'd MMM') })}</h2>
                    <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-600">{plan.summary}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => void addMealReminders()}><Clock className="h-4 w-4" />{t('diet.addToReminders')}</Button>
                    <Button variant="outline" size="sm" onClick={() => void generate()} loading={generating}><RefreshCw className="h-4 w-4" />{t('diet.regenerateAll')}</Button>
                    <Button size="sm" onClick={() => void savePlan()} loading={saving}><Check className="h-4 w-4" />{savedPlanId ? t('common.saved') : t('diet.savePlan')}</Button>
                  </div>
                </div>
                {plan.dayTotals ? (
                  <div className="mt-4 rounded-xl border border-brand-100 bg-brand-50/60 p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-brand-800">{t('diet.dayTotals')}</p>
                    <div className="mt-2"><NutrientGrid nutrients={plan.dayTotals} /></div>
                  </div>
                ) : null}
                <p className="mt-3 text-xs leading-relaxed text-ink-500">{plan.nutritionNote || t('diet.nutritionNote')}</p>
              </Card>

              {plan.meals.map((meal) => (
                <Card key={`${meal.mealType}-${meal.time}`} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-ink-950">{t(mealLabelKey(meal.mealType))}</h3>
                        <Badge tone="neutral"><Clock className="h-3 w-3" />{displayTime(meal.time)}</Badge>
                        {meal.mealTotals ? <Badge tone="outline">{Math.round(meal.mealTotals.kcal)} kcal</Badge> : null}
                        <Badge tone={meal.status === 'completed' ? 'brand' : meal.status === 'skipped' || meal.status === 'delayed' ? 'amber' : meal.status === 'replaced' ? 'red' : 'neutral'}>
                          {meal.status}
                        </Badge>
                      </div>
                      {meal.note ? <p className="mt-1 text-xs leading-relaxed text-ink-500">{meal.note}</p> : null}
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => void generate(meal.mealType)} loading={regeneratingMeal === meal.mealType}>
                      <RefreshCw className="h-3.5 w-3.5" />{t('diet.regenerateMeal')}
                    </Button>
                  </div>

                  <ul className="mt-3 space-y-2">
                    {meal.items.map((item, itemIndex) => (
                      <li key={`${item.name}-${itemIndex}`} className="rounded-xl border border-ink-100 bg-white p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink-900">{item.name} <span className="font-normal text-ink-500">· {item.quantity}</span></p>
                            {item.matchedFoodName && item.matchConfidence !== 'none' ? (
                              <p className="text-[11px] text-brand-700">{t('nutrition.matchedFood')}: {item.matchedFoodName} ({item.matchConfidence})</p>
                            ) : (
                              <p className="text-[11px] text-amber-700">{t('nutrition.noMatchText')}</p>
                            )}
                            {item.allergens.length > 0 ? <p className="text-[11px] font-medium text-amber-800">{t('nutrition.allergenWarning')}: {item.allergens.join(', ')}</p> : null}
                          </div>
                          {item.nutrition ? <div className="w-full sm:w-72"><NutrientGrid nutrients={item.nutrition} compact /></div> : <Badge tone="amber">{t('common.estimated')}</Badge>}
                        </div>
                        {item.alternatives.length > 0 ? (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-ink-500">{t('diet.alternatives')}:</span>
                            {item.alternatives.map((alternative, alternativeIndex) => (
                              <button
                                key={`${alternative.name}-${alternativeIndex}`}
                                type="button"
                                onClick={() => useAlternative(meal.mealType, itemIndex, alternativeIndex)}
                                className="rounded-full border border-ink-200 bg-white px-2.5 py-1 text-[11px] font-medium text-ink-700 hover:border-brand-300 hover:text-brand-800"
                              >
                                {alternative.name} · {alternative.quantity}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-ink-100 pt-3">
                    <span className="mr-1 text-xs font-semibold text-ink-500">{t('diet.status')}:</span>
                    {STATUS_OPTIONS.map(([status, key]) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => void setStatus(meal.mealType, status)}
                        aria-pressed={meal.status === status}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${meal.status === status ? 'border-brand-400 bg-brand-50 text-brand-900' : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300'}`}
                      >
                        {t(key)}
                      </button>
                    ))}
                  </div>

                  {recoveryMeal === meal.mealType && ['skipped', 'delayed', 'replaced'].includes(meal.status) ? (
                    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                      <h4 className="flex items-center gap-2 text-sm font-bold text-amber-950"><AlertTriangle className="h-4 w-4" /> {t('diet.recoveryTitle')}</h4>
                      <p className="mt-1 text-xs leading-relaxed text-amber-900">{t('diet.recoveryText')}</p>
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                        <Input
                          label={t('diet.availableIngredients')}
                          hint={t('diet.availableHint')}
                          value={recoveryInput}
                          onChange={(event) => setRecoveryInput(event.target.value)}
                          fieldClassName="flex-1"
                        />
                        <Button size="sm" onClick={() => void requestRecovery(meal)} loading={recoveryLoading}>
                          {recoveryLoading ? t('diet.recovering') : t('diet.getRecovery')}
                        </Button>
                      </div>
                      {recoveryError ? <div className="mt-2"><ErrorState message={recoveryError} /></div> : null}
                      {recovery ? (
                        <div className="mt-3 space-y-2 rounded-lg border border-amber-200 bg-white p-3">
                          <p className="text-sm leading-relaxed text-ink-800">{recovery.message}</p>
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">{t('diet.nextStep')}</p>
                            <p className="text-sm leading-relaxed text-ink-800">{recovery.nextStep}</p>
                          </div>
                          {recovery.snackSuggestion ? (
                            <div><p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('diet.snackIdea')}</p><p className="text-sm text-ink-700">{recovery.snackSuggestion}</p></div>
                          ) : null}
                          {recovery.timingAdjustment ? (
                            <div><p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('diet.timingAdjustment')}</p><p className="text-sm text-ink-700">{recovery.timingAdjustment}</p></div>
                          ) : null}
                          {recovery.encouragement ? <p className="rounded-lg bg-brand-50 px-3 py-2 text-xs leading-relaxed text-brand-900"><span className="font-bold">{t('diet.encouragement')}:</span> {recovery.encouragement}</p> : null}
                          <p className="text-[11px] leading-relaxed text-ink-500">{recovery.disclaimer}</p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </Card>
              ))}

              <Card className="p-4">
                <p className="text-xs font-bold text-ink-700">{plan.safetyNote || t('diet.planDisclaimer')}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('diet.planDisclaimer')}</p>
                <p className="mt-2 text-xs leading-relaxed text-ink-500">{t('diet.saveBeforeLeaving')}</p>
              </Card>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void deletePlan()}
        title={t('common.delete')}
        description={t('diet.weeklyText')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        busy={deleting}
        danger
      />
    </div>
  );
}
