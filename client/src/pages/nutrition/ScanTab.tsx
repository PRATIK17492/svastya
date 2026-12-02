import { useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, ScanLine } from 'lucide-react';
import { toast } from 'sonner';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { useConfig } from '../../contexts/ConfigContext';
import { useData } from '../../contexts/DataContext';
import { useSettings } from '../../contexts/SettingsContext';
import { defaultMealType, mealLabelKey } from '../../lib/meals';
import type { AnalysisFood, FoodAnalysisResponse, FoodEstimateResponse, MealRecord, MealType } from '../../types';
import { ImagePicker } from '../../components/ImagePicker';
import { MealTypeSelect } from '../../components/MealTypeSelect';
import { NutrientGrid } from '../../components/Nutrients';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  InfoNote,
  Input,
  Textarea,
} from '../../components/ui';

type Selection = { selected: boolean; name: string; grams: string };

export function ScanTab() {
  const { t, language } = useSettings();
  const { config } = useConfig();
  const { addRecord } = useData();
  const [image, setImage] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [mealType, setMealType] = useState<MealType>(() => defaultMealType());
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FoodAnalysisResponse | null>(null);
  const [selections, setSelections] = useState<Selection[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);

  const aiUnavailable = config ? !config.capabilities.ai : false;

  const analyze = async () => {
    if (!image) return;
    setAnalyzing(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append('image', image);
      formData.append('language', language);
      formData.append('notes', notes.trim());
      const response = await apiFetch<FoodAnalysisResponse>('/nutrition/analyze-image', {
        method: 'POST',
        formData,
      });
      setResult(response);
      setSelections(
        response.foods.map((food) => ({
          selected: true,
          name: food.name,
          grams: food.match.estimatedGrams ? String(food.match.estimatedGrams) : '',
        })),
      );
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setAnalyzing(false);
    }
  };

  const updateSelection = (index: number, patch: Partial<Selection>) => {
    setSelections((current) => current.map((entry, entryIndex) => (entryIndex === index ? { ...entry, ...patch } : entry)));
  };

  const save = async () => {
    if (!result) return;
    const chosen = selections
      .map((selection, index) => ({ selection, food: result.foods[index] }))
      .filter((entry) => entry.selection.selected && entry.food);
    if (chosen.length === 0) {
      setError(t('nutrition.selectFoods'));
      return;
    }
    setSaving(true);
    setError(null);
    let savedCount = 0;
    try {
      for (const { selection, food } of chosen) {
        const name = selection.name.trim() || food.name;
        const parsedGrams = Number(selection.grams);
        const grams = Number.isFinite(parsedGrams) && parsedGrams > 0 ? Math.round(parsedGrams) : food.match.estimatedGrams ?? undefined;
        let nutrition = food.match.nutrition;
        let matchedFoodId = food.match.matchedFoodId;
        let matchedFoodName = food.match.matchedFoodName;
        try {
          const estimate = await apiFetch<FoodEstimateResponse>('/nutrition/estimate', {
            method: 'POST',
            body: { name, grams },
          });
          nutrition = estimate.estimate.nutrition;
          matchedFoodId = estimate.estimate.matchedFoodId;
          matchedFoodName = estimate.estimate.matchedFoodName;
        } catch {
          // Keep the database match returned with the analysis; never invent values.
        }

        await addRecord('mealRecords', {
          foodName: name,
          ingredients: food.ingredients,
          mealType,
          quantity: grams ? `${grams} g` : t('nutrition.portionUnknown'),
          grams: grams ?? null,
          nutrition,
          matchedFoodId,
          source: 'scan',
          notes: [food.notes, matchedFoodName ? `Matched: ${matchedFoodName}` : ''].filter(Boolean).join(' · ') || undefined,
          timestamp: new Date().toISOString(),
          imageReference: null,
        } satisfies Omit<MealRecord, 'id' | 'userId'>);
        savedCount += 1;
      }
      toast.success(t('nutrition.savedToHistory'));
      setResult(null);
      setSelections([]);
      setImage(null);
      setNotes('');
    } catch (saveError) {
      setError(
        savedCount > 0
          ? `${savedCount} ${t('nutrition.savedToHistory')} ${apiErrorMessage(saveError)}`
          : apiErrorMessage(saveError),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
      <Card className="h-fit p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-950">{t('nutrition.scanTitle')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('nutrition.scanText')}</p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Camera className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="mt-4">
          <ImagePicker file={image} onFile={setImage} onError={setImageError} disabled={analyzing || saving} />
        </div>

        <div className="mt-4">
          <Textarea
            label={t('nutrition.notesLabel')}
            placeholder={t('nutrition.notesPlaceholder')}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={300}
            rows={2}
          />
        </div>

        {imageError ? <InfoNote tone="warning" className="mt-3">{imageError}</InfoNote> : null}
        {error ? <ErrorState message={error} onRetry={image ? () => void analyze() : undefined} /> : null}
        {aiUnavailable ? <InfoNote tone="warning" className="mt-3">{t('nutrition.aiNoticeText')}</InfoNote> : null}

        <Button className="mt-4 w-full" onClick={() => void analyze()} loading={analyzing} disabled={!image || aiUnavailable}>
          <ScanLine className="h-4 w-4" aria-hidden="true" />
          {analyzing ? t('nutrition.analyzing') : t('nutrition.analyze')}
        </Button>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-500">{t('nutrition.aiDisclaimer')}</p>
      </Card>

      <div className="space-y-4">
        {!result ? (
          <Card className="p-5">
            <EmptyState
              icon={<Camera className="h-5 w-5" />}
              title={t('nutrition.scanTitle')}
              text={t('nutrition.portionNotice')}
              action={image ? <Button onClick={() => void analyze()} loading={analyzing} disabled={aiUnavailable}>{t('nutrition.analyze')}</Button> : undefined}
            />
          </Card>
        ) : (
          <>
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink-950">{t('nutrition.identifiedFoods')}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge tone={result.analysis.imageQuality === 'clear' ? 'brand' : result.analysis.imageQuality === 'acceptable' ? 'amber' : 'red'}>
                      {t('nutrition.imageQuality')}: {result.analysis.imageQuality}
                    </Badge>
                    <Badge tone="neutral">{result.foods.length} {t('common.new').toLowerCase()}</Badge>
                    <MealTypeSelect value={mealType} onChange={setMealType} className="w-44" />
                  </div>
                </div>
                <Button onClick={() => void save()} loading={saving} disabled={selections.every((entry) => !entry.selected)}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {saving ? t('nutrition.saving') : t('nutrition.saveAll')}
                </Button>
              </div>
              {result.analysis.notes ? <p className="mt-3 rounded-xl bg-ink-50 px-3 py-2 text-sm leading-relaxed text-ink-700">{result.analysis.notes}</p> : null}
            </Card>

            {result.foods.map((food, index) => {
              const selection = selections[index] ?? { selected: true, name: food.name, grams: '' };
              return (
                <FoodResultCard
                  key={`${food.name}-${index}`}
                  food={food}
                  selection={selection}
                  onChange={(patch) => updateSelection(index, patch)}
                />
              );
            })}

            <InfoNote tone="neutral" title={t('nutrition.portionNotice')}>
              {result.portionNote} {result.nutritionSourceNote}
            </InfoNote>
            <p className="text-xs leading-relaxed text-ink-500">{result.analysis.disclaimer}</p>
          </>
        )}
      </div>
    </div>
  );
}

function FoodResultCard({
  food,
  selection,
  onChange,
}: {
  food: AnalysisFood;
  selection: Selection;
  onChange: (patch: Partial<Selection>) => void;
}) {
  const { t } = useSettings();
  const confidenceTone = food.confidence === 'high' ? 'brand' : food.confidence === 'medium' ? 'amber' : 'red';
  const portionLabel =
    food.portionEstimate === 'small'
      ? t('nutrition.portionSmall')
      : food.portionEstimate === 'medium'
        ? t('nutrition.portionMedium')
        : food.portionEstimate === 'large'
          ? t('nutrition.portionLarge')
          : t('nutrition.portionUnknown');

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <Checkbox
          label=""
          checked={selection.selected}
          onChange={(event) => onChange({ selected: event.target.checked })}
          aria-label={food.name}
          className="mt-1 p-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={selection.name}
              onChange={(event) => onChange({ name: event.target.value })}
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-base font-bold text-ink-950 hover:border-ink-200 focus:border-brand-300 focus:outline-none"
              aria-label={t('nutrition.foodName')}
              maxLength={120}
            />
            <Badge tone={confidenceTone}>{t('nutrition.confidence')}: {food.confidence}</Badge>
          </div>
          <p className="mt-1 text-xs text-ink-500">{food.dishType} · {food.preparation} · {t('nutrition.portionEstimate')}: {portionLabel}</p>

          {food.ingredients.length > 0 ? (
            <div className="mt-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{t('nutrition.ingredientsFound')}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {food.ingredients.map((ingredient) => <Badge key={ingredient} tone="outline">{ingredient}</Badge>)}
              </div>
            </div>
          ) : null}

          {food.notes ? <p className="mt-2 text-xs leading-relaxed text-ink-600">{food.notes}</p> : null}

          {food.match.nutrition ? (
            <div className="mt-3 rounded-xl border border-ink-100 bg-ink-50/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink-700">
                  {t('nutrition.matchedFood')}: <span className="text-brand-800">{food.match.matchedFoodName}</span>
                </p>
                <Badge tone={food.match.matchConfidence === 'high' ? 'brand' : food.match.matchConfidence === 'medium' ? 'amber' : 'red'}>
                  {t('common.confidence')}: {food.match.matchConfidence}
                </Badge>
              </div>
              <div className="mt-2">
                <NutrientGrid nutrients={food.match.nutrition} compact />
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold text-amber-950"><AlertTriangle className="h-3.5 w-3.5" /> {t('nutrition.noMatch')}</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-900">{t('nutrition.noMatchText')}</p>
            </div>
          )}

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Input
              label={t('common.portion')}
              type="number"
              min={1}
              max={3000}
              value={selection.grams}
              onChange={(event) => onChange({ grams: event.target.value })}
              hint={t('nutrition.gramsHint')}
              placeholder={food.match.estimatedGrams ? String(food.match.estimatedGrams) : '100'}
            />
            <div className="flex items-end pb-1 text-xs leading-relaxed text-ink-500">
              {t('nutrition.portionNotice')}
            </div>
          </div>
          <p className="mt-1 text-[11px] text-ink-400">{food.match.caveat}</p>
        </div>
      </div>
    </Card>
  );
}
