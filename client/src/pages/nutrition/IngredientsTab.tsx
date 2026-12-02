import { useState } from 'react';
import { FlaskConical, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { useConfig } from '../../contexts/ConfigContext';
import { useData } from '../../contexts/DataContext';
import { useSettings } from '../../contexts/SettingsContext';
import { defaultMealType } from '../../lib/meals';
import type { FoodEstimateResponse, IngredientAnalysisResponse, MealRecord, MealType } from '../../types';
import { ImagePicker } from '../../components/ImagePicker';
import { MealTypeSelect } from '../../components/MealTypeSelect';
import { NutrientGrid } from '../../components/Nutrients';
import { Badge, Button, Card, Checkbox, EmptyState, ErrorState, InfoNote, Input } from '../../components/ui';

interface IngredientRow {
  key: string;
  selected: boolean;
  name: string;
  grams: string;
  confidence: 'high' | 'medium' | 'low' | null;
  alternatives: string[];
  commonUses: string[];
  allergenWarnings: string[];
  nutritionNote: string;
  databaseMatch: IngredientAnalysisResponse['analysis']['ingredients'][number]['databaseMatch'];
  manual?: boolean;
}

export function IngredientsTab() {
  const { t, language } = useSettings();
  const { config } = useConfig();
  const { addRecord } = useData();
  const [image, setImage] = useState<File | null>(null);
  const [mealType, setMealType] = useState<MealType>(() => defaultMealType());
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IngredientAnalysisResponse | null>(null);
  const [rows, setRows] = useState<IngredientRow[]>([]);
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
      const response = await apiFetch<IngredientAnalysisResponse>('/ingredients/analyze', { method: 'POST', formData });
      setResult(response);
      setRows(
        response.analysis.ingredients.map((ingredient, index) => ({
          key: `ai-${index}-${ingredient.name}`,
          selected: true,
          name: ingredient.name,
          grams: '100',
          confidence: ingredient.confidence,
          alternatives: ingredient.alternatives,
          commonUses: ingredient.commonUses,
          allergenWarnings: ingredient.allergenWarnings,
          nutritionNote: ingredient.nutritionNote,
          databaseMatch: ingredient.databaseMatch,
        })),
      );
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setAnalyzing(false);
    }
  };

  const updateRow = (key: string, patch: Partial<IngredientRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    setRows((current) => [
      ...current,
      {
        key: `manual-${Date.now()}`,
        selected: true,
        name: '',
        grams: '100',
        confidence: null,
        alternatives: [],
        commonUses: [],
        allergenWarnings: [],
        nutritionNote: '',
        databaseMatch: null,
        manual: true,
      },
    ]);
  };

  const removeRow = (key: string) => setRows((current) => current.filter((row) => row.key !== key));

  const save = async () => {
    const chosen = rows.filter((row) => row.selected && row.name.trim());
    if (chosen.length === 0) {
      setError(t('nutrition.selectFoods'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      for (const row of chosen) {
        const name = row.name.trim();
        const parsed = Number(row.grams);
        const grams = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 100;
        const estimate = await apiFetch<FoodEstimateResponse>('/nutrition/estimate', {
          method: 'POST',
          body: { name, grams },
        });
        await addRecord('mealRecords', {
          foodName: name,
          ingredients: [name],
          mealType,
          quantity: `${grams} g`,
          grams,
          nutrition: estimate.estimate.nutrition,
          matchedFoodId: estimate.estimate.matchedFoodId,
          source: 'ingredients',
          notes: row.allergenWarnings.length ? `Allergens: ${row.allergenWarnings.join(', ')}` : undefined,
          timestamp: new Date().toISOString(),
          imageReference: null,
        } satisfies Omit<MealRecord, 'id' | 'userId'>);
      }
      toast.success(t('nutrition.savedToHistory'));
      setRows((current) => current.filter((row) => !row.selected).map((row) => ({ ...row, selected: true })));
      setImage(null);
      setResult(null);
    } catch (saveError) {
      setError(apiErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
      <Card className="h-fit p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-950">{t('nutrition.ingredientTitle')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('nutrition.ingredientText')}</p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><FlaskConical className="h-5 w-5" /></span>
        </div>
        <div className="mt-4"><ImagePicker file={image} onFile={setImage} disabled={analyzing || saving} /></div>
        {error ? <div className="mt-3"><ErrorState message={error} /></div> : null}
        {aiUnavailable ? <InfoNote tone="warning" className="mt-3">{t('nutrition.aiNoticeText')}</InfoNote> : null}
        <Button className="mt-4 w-full" onClick={() => void analyze()} loading={analyzing} disabled={!image || aiUnavailable}>
          <FlaskConical className="h-4 w-4" />
          {analyzing ? t('nutrition.ingredientAnalyzing') : t('nutrition.ingredientAnalyze')}
        </Button>
      </Card>

      <div className="space-y-4">
        {!result ? (
          <Card className="p-5">
            <EmptyState icon={<FlaskConical className="h-5 w-5" />} title={t('nutrition.ingredientTitle')} text={t('nutrition.ingredientText')} />
          </Card>
        ) : (
          <>
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink-950">
                    {result.analysis.dishGuess ? `${t('nutrition.dishGuess')}: ${result.analysis.dishGuess}` : t('nutrition.ingredientTitle')}
                  </h2>
                  {result.analysis.overallNotes ? <p className="mt-1 max-w-xl text-xs leading-relaxed text-ink-600">{result.analysis.overallNotes}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <MealTypeSelect value={mealType} onChange={setMealType} className="w-44" />
                  <Button size="sm" variant="outline" onClick={addRow}><Plus className="h-4 w-4" />{t('nutrition.addIngredient')}</Button>
                  <Button size="sm" onClick={() => void save()} loading={saving}><Save className="h-4 w-4" />{t('common.save')}</Button>
                </div>
              </div>
            </Card>

            {rows.map((row) => (
              <Card key={row.key} className="p-4">
                <div className="flex items-start gap-3">
                  <Checkbox label="" checked={row.selected} onChange={(event) => updateRow(row.key, { selected: event.target.checked })} className="mt-1 p-0" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={row.name}
                        onChange={(event) => updateRow(row.key, { name: event.target.value })}
                        placeholder={t('nutrition.foodName')}
                        className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-sm font-bold text-ink-950 hover:border-ink-200 focus:border-brand-300 focus:outline-none"
                        maxLength={80}
                        aria-label={t('nutrition.foodName')}
                      />
                      {row.confidence ? (
                        <Badge tone={row.confidence === 'high' ? 'brand' : row.confidence === 'medium' ? 'amber' : 'red'}>
                          {t('common.confidence')}: {row.confidence}
                        </Badge>
                      ) : <Badge tone="outline">{t('nutrition.sourceManual')}</Badge>}
                      <button type="button" onClick={() => removeRow(row.key)} className="text-ink-400 hover:text-red-600" aria-label={t('common.remove')}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {row.alternatives.length > 0 ? (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{t('nutrition.alternatives')}</p>
                        <div className="mt-1 flex flex-wrap gap-1.5">{row.alternatives.map((item) => <Badge key={item} tone="outline">{item}</Badge>)}</div>
                      </div>
                    ) : null}

                    {row.commonUses.length > 0 ? <p className="text-xs text-ink-600"><span className="font-semibold">{t('nutrition.commonUses')}:</span> {row.commonUses.join(', ')}</p> : null}
                    {row.allergenWarnings.length > 0 ? (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                        <span className="font-bold">{t('nutrition.allergenWarning')}:</span> {row.allergenWarnings.join(', ')}
                      </p>
                    ) : null}
                    {row.nutritionNote ? <p className="text-xs leading-relaxed text-ink-500">{row.nutritionNote}</p> : null}

                    <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                      <Input label={t('common.portion')} type="number" min={1} max={3000} value={row.grams} onChange={(event) => updateRow(row.key, { grams: event.target.value })} />
                      {row.databaseMatch ? (
                        <div className="rounded-lg border border-ink-100 bg-ink-50/60 p-2">
                          <p className="text-[11px] font-semibold text-ink-600">{t('nutrition.nutritionPer100g')} · {row.databaseMatch.name}</p>
                          <div className="mt-1"><NutrientGrid nutrients={row.databaseMatch.nutritionPer100g} compact /></div>
                        </div>
                      ) : (
                        <p className="self-center rounded-lg border border-dashed border-ink-200 bg-ink-50 px-3 py-2 text-xs text-ink-500">{t('nutrition.noMatchText')}</p>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            ))}

            <InfoNote tone="neutral">{result.nutritionSourceNote}</InfoNote>
            <p className="text-xs leading-relaxed text-ink-500">{result.analysis.disclaimer}</p>
          </>
        )}
      </div>
    </div>
  );
}
