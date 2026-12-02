import { useEffect, useState } from 'react';
import { CheckCircle2, Search, UtensilsCrossed } from 'lucide-react';
import { toast } from 'sonner';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { useData } from '../../contexts/DataContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useApiResource, useDebouncedValue } from '../../lib/hooks';
import { defaultMealType } from '../../lib/meals';
import type { FoodEstimateResponse, FoodItem, FoodSearchResponse, MealRecord, MealType } from '../../types';
import { MealTypeSelect } from '../../components/MealTypeSelect';
import { NutrientGrid } from '../../components/Nutrients';
import { Badge, Button, Card, EmptyState, ErrorState, Input, LoadingBlock, Modal } from '../../components/ui';

export function DatabaseTab() {
  const { t } = useSettings();
  const { addRecord } = useData();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 350);
  const search = useApiResource<FoodSearchResponse>(`/nutrition/foods?limit=40&q=${encodeURIComponent(debouncedQuery)}`);
  const [selected, setSelected] = useState<FoodItem | null>(null);
  const [grams, setGrams] = useState('100');
  const [portionIndex, setPortionIndex] = useState('custom');
  const [mealType, setMealType] = useState<MealType>(() => defaultMealType());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selected) return;
    setGrams(String(selected.defaultPortionGrams));
    setPortionIndex('custom');
    setError(null);
  }, [selected]);

  const choosePortion = (value: string) => {
    setPortionIndex(value);
    if (value !== 'custom' && selected) {
      const portion = selected.portions[Number(value)];
      if (portion) setGrams(String(portion.grams));
    }
  };

  const add = async () => {
    if (!selected) return;
    const parsed = Number(grams);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError(t('common.portion'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const estimate = await apiFetch<FoodEstimateResponse>('/nutrition/estimate', {
        method: 'POST',
        body: { name: selected.name, grams: parsed },
      });
      await addRecord('mealRecords', {
        foodName: selected.name,
        ingredients: [selected.name],
        mealType,
        quantity: `${Math.round(parsed)} g`,
        grams: Math.round(parsed),
        nutrition: estimate.estimate.nutrition,
        matchedFoodId: estimate.estimate.matchedFoodId,
        source: 'database',
        notes: selected.note,
        timestamp: new Date().toISOString(),
        imageReference: null,
      } satisfies Omit<MealRecord, 'id' | 'userId'>);
      toast.success(t('nutrition.addedToMeal'));
      setSelected(null);
    } catch (saveError) {
      setError(apiErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-950">{t('nutrition.dbTitle')}</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-500">{t('nutrition.dbText')}</p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><UtensilsCrossed className="h-5 w-5" /></span>
        </div>
        <div className="relative mt-4 max-w-xl">
          <Search className="pointer-events-none absolute left-3 top-[38px] h-4 w-4 text-ink-400" aria-hidden="true" />
          <Input
            label={t('nutrition.searchFoods')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('nutrition.searchPlaceholder')}
            className="pl-9"
            maxLength={80}
          />
        </div>
      </Card>

      {search.loading ? <LoadingBlock label={t('common.loading')} /> : null}
      {search.error ? <ErrorState message={search.error} onRetry={search.reload} /> : null}

      {!search.loading && !search.error && search.data ? (
        search.data.foods.length === 0 ? (
          <EmptyState icon={<Search className="h-5 w-5" />} title={t('nutrition.noResults')} />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {search.data.foods.map((food) => (
                <button
                  key={food.id}
                  type="button"
                  onClick={() => setSelected(food)}
                  className="rounded-2xl border border-ink-100 bg-white p-4 text-left shadow-sm transition-all hover:border-brand-300 hover:shadow-soft"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-ink-950">{food.name}</p>
                      <p className="mt-0.5 text-xs text-ink-500">{food.category} · {food.portions[0]?.label ?? `${food.defaultPortionGrams} g`}</p>
                    </div>
                    <Badge tone={food.diet === 'non_vegetarian' ? 'red' : food.diet === 'eggetarian' ? 'amber' : 'brand'}>{food.diet.replace('_', ' ')}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-md bg-ink-50 px-2 py-1 font-semibold text-ink-700">{food.per100g.kcal} kcal</span>
                    <span className="rounded-md bg-ink-50 px-2 py-1 text-ink-600">P {food.per100g.protein} g</span>
                    <span className="rounded-md bg-ink-50 px-2 py-1 text-ink-600">C {food.per100g.carbs} g</span>
                    <span className="rounded-md bg-ink-50 px-2 py-1 text-ink-600">F {food.per100g.fat} g</span>
                  </div>
                  {food.localNames?.hi || food.localNames?.kn ? (
                    <p className="mt-2 text-xs text-ink-500">{[food.localNames?.hi, food.localNames?.kn].filter(Boolean).join(' · ')}</p>
                  ) : null}
                  {food.allergens.length > 0 ? (
                    <p className="mt-2 text-[11px] font-medium text-amber-800">Allergens: {food.allergens.join(', ')}</p>
                  ) : null}
                </button>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-ink-500">{search.data.sourceNote}</p>
          </>
        )
      ) : null}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ''}
        description={selected ? `${selected.category} · ${selected.diet.replace('_', ' ')}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)}>{t('common.cancel')}</Button>
            <Button onClick={() => void add()} loading={saving}>
              <CheckCircle2 className="h-4 w-4" />
              {t('nutrition.addToMeal')}
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{t('nutrition.nutritionPer100g')}</p>
              <div className="mt-2"><NutrientGrid nutrients={selected.per100g} /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-ink-800" htmlFor="portion-select">{t('nutrition.choosePortion')}</label>
                <select
                  id="portion-select"
                  value={portionIndex}
                  onChange={(event) => choosePortion(event.target.value)}
                  className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2.5 text-sm"
                >
                  {selected.portions.map((portion, index) => (
                    <option key={portion.label} value={String(index)}>{portion.label}</option>
                  ))}
                  <option value="custom">{t('nutrition.customGrams')}</option>
                </select>
              </div>
              <Input label={t('nutrition.customGrams')} type="number" min={1} max={3000} value={grams} onChange={(event) => { setGrams(event.target.value); setPortionIndex('custom'); }} />
            </div>
            <MealTypeSelect value={mealType} onChange={setMealType} />
            {selected.allergens.length > 0 ? <p className="text-xs font-medium text-amber-800">{t('nutrition.allergenWarning')}: {selected.allergens.join(', ')}</p> : null}
            {selected.note ? <p className="text-xs leading-relaxed text-ink-500">{selected.note}</p> : null}
            {error ? <ErrorState message={error} /> : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
