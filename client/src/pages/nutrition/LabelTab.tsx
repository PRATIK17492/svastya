import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ExternalLink, PackageSearch, ScanBarcode, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiErrorMessage, apiFetch, ApiError } from '../../lib/api';
import { useConfig } from '../../contexts/ConfigContext';
import { useData } from '../../contexts/DataContext';
import { useSettings } from '../../contexts/SettingsContext';
import { defaultMealType } from '../../lib/meals';
import type {
  BarcodeResponse,
  FoodEstimateResponse,
  LabelAnalysisResponse,
  MealRecord,
  MealType,
  Nutrients,
  PackagedProduct,
} from '../../types';
import { ImagePicker } from '../../components/ImagePicker';
import { MealTypeSelect } from '../../components/MealTypeSelect';
import { NutrientGrid } from '../../components/Nutrients';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InfoNote,
  Input,
  Select,
} from '../../components/ui';

interface LabelDraft {
  productName: string;
  servingSize: string;
  energyKcal: string;
  proteinG: string;
  carbohydrateG: string;
  fatG: string;
  sugarG: string;
  fibreG: string;
  sodiumMg: string;
}

const EMPTY_DRAFT: LabelDraft = {
  productName: '',
  servingSize: '',
  energyKcal: '',
  proteinG: '',
  carbohydrateG: '',
  fatG: '',
  sugarG: '',
  fibreG: '',
  sodiumMg: '',
};

function stringValue(value: number | null): string {
  return value === null || value === undefined ? '' : String(value);
}

function numericValue(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function LabelTab() {
  const { t, language } = useSettings();
  const { config } = useConfig();
  const { addRecord } = useData();
  const [image, setImage] = useState<File | null>(null);
  const [mealType, setMealType] = useState<MealType>(() => defaultMealType());
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LabelAnalysisResponse | null>(null);
  const [draft, setDraft] = useState<LabelDraft>(EMPTY_DRAFT);
  const [basis, setBasis] = useState<'100g' | 'serving'>('100g');
  const [servingGrams, setServingGrams] = useState('100');
  const [consumedGrams, setConsumedGrams] = useState('100');

  const [barcode, setBarcode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [product, setProduct] = useState<PackagedProduct | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [productGrams, setProductGrams] = useState('100');
  const [scanning, setScanning] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const aiUnavailable = config ? !config.capabilities.ai : false;

  useEffect(() => {
    return () => {
      if (scanTimerRef.current) window.clearInterval(scanTimerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const analyze = async () => {
    if (!image) return;
    setAnalyzing(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append('image', image);
      formData.append('language', language);
      const response = await apiFetch<LabelAnalysisResponse>('/nutrition/analyze-label', { method: 'POST', formData });
      setResult(response);
      const extraction = response.extraction;
      setDraft({
        productName: extraction.productName ?? '',
        servingSize: extraction.servingSize ?? '',
        energyKcal: stringValue(extraction.energyKcal),
        proteinG: stringValue(extraction.proteinG),
        carbohydrateG: stringValue(extraction.carbohydrateG),
        fatG: stringValue(extraction.fatG),
        sugarG: stringValue(extraction.sugarG),
        fibreG: stringValue(extraction.fibreG),
        sodiumMg: stringValue(extraction.sodiumMg),
      });
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setAnalyzing(false);
    }
  };

  const recordLabel = async () => {
    const name = draft.productName.trim();
    if (!name) {
      setError(t('nutrition.productName'));
      return;
    }
    const grams = numericValue(consumedGrams) ?? 0;
    if (grams <= 0) {
      setError(t('common.portion'));
      return;
    }
    const serving = numericValue(servingGrams) ?? 0;
    if (basis === 'serving' && serving <= 0) {
      setError(t('nutrition.servingSize'));
      return;
    }
    const factor = basis === '100g' ? grams / 100 : grams / serving;
    const energy = numericValue(draft.energyKcal);
    const protein = numericValue(draft.proteinG);
    const carbs = numericValue(draft.carbohydrateG);
    const fat = numericValue(draft.fatG);
    const fibre = numericValue(draft.fibreG);
    const nutrition: Nutrients | null =
      energy !== null && protein !== null && carbs !== null && fat !== null && fibre !== null
        ? {
            kcal: Math.round(energy * factor),
            protein: Math.round(protein * factor * 10) / 10,
            carbs: Math.round(carbs * factor * 10) / 10,
            fat: Math.round(fat * factor * 10) / 10,
            fibre: Math.round(fibre * factor * 10) / 10,
          }
        : null;

    const notes = [
      `Label values per ${basis === '100g' ? '100 g' : `${serving} g serving`}`,
      numericValue(draft.sugarG) !== null ? `sugar ${draft.sugarG} g` : '',
      numericValue(draft.sodiumMg) !== null ? `sodium ${draft.sodiumMg} mg` : '',
      nutrition ? '' : 'Incomplete label values were not converted into nutrition totals.',
    ]
      .filter(Boolean)
      .join(' · ');

    setSaving(true);
    setError(null);
    try {
      await addRecord('mealRecords', {
        foodName: name,
        ingredients: result?.extraction.ingredientList ?? [],
        mealType,
        quantity: `${grams} g`,
        grams,
        nutrition,
        matchedFoodId: null,
        source: 'manual',
        notes,
        timestamp: new Date().toISOString(),
        imageReference: null,
      } satisfies Omit<MealRecord, 'id' | 'userId'>);
      toast.success(t('nutrition.labelSaved'));
      setResult(null);
      setDraft(EMPTY_DRAFT);
      setImage(null);
    } catch (saveError) {
      setError(apiErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const lookup = async (code = barcode) => {
    const clean = code.replace(/\D/g, '');
    if (!/^\d{8,14}$/.test(clean)) {
      setBarcodeError(t('nutrition.barcodePlaceholder'));
      return;
    }
    setLookingUp(true);
    setBarcodeError(null);
    setProduct(null);
    try {
      const response = await apiFetch<BarcodeResponse>(`/nutrition/barcode/${clean}`);
      setProduct(response.product);
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'PRODUCT_NOT_FOUND') {
        setBarcodeError(t('nutrition.barcodeNotFound'));
      } else {
        setBarcodeError(apiErrorMessage(requestError));
      }
    } finally {
      setLookingUp(false);
    }
  };

  const stopScan = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  };

  const startScan = async () => {
    setScannerError(null);
    const Detector = (window as unknown as {
      BarcodeDetector?: new (options: { formats: string[] }) => {
        detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
      };
    }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setScannerError(t('nutrition.barcodeCameraUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setScanning(true);
      const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
      scanTimerRef.current = window.setInterval(() => {
        if (!videoRef.current) return;
        detector
          .detect(videoRef.current)
          .then((codes) => {
            const value = codes[0]?.rawValue;
            if (value) {
              setBarcode(value);
              stopScan();
              void lookup(value);
            }
          })
          .catch(() => undefined);
      }, 500);
    } catch {
      setScannerError(t('nutrition.barcodeCameraError'));
      stopScan();
    }
  };

  const recordProduct = async () => {
    if (!product) return;
    const grams = numericValue(productGrams) ?? 0;
    if (grams <= 0) {
      setBarcodeError(t('common.portion'));
      return;
    }
    const per100 = product.nutritionPer100g;
    const nutrition: Nutrients | null =
      per100 && per100.energyKcal !== null && per100.protein !== null && per100.carbs !== null && per100.fat !== null && per100.fibre !== null
        ? {
            kcal: Math.round((per100.energyKcal * grams) / 100),
            protein: Math.round(((per100.protein * grams) / 100) * 10) / 10,
            carbs: Math.round(((per100.carbs * grams) / 100) * 10) / 10,
            fat: Math.round(((per100.fat * grams) / 100) * 10) / 10,
            fibre: Math.round(((per100.fibre * grams) / 100) * 10) / 10,
            ...(per100.sodium !== null ? { sodium: Math.round((per100.sodium * grams) / 100) } : {}),
          }
        : null;
    setSaving(true);
    setBarcodeError(null);
    try {
      await addRecord('mealRecords', {
        foodName: product.productName ?? `Barcode ${product.barcode}`,
        ingredients: product.ingredientsText ? [product.ingredientsText] : [],
        mealType,
        quantity: `${grams} g`,
        grams,
        nutrition,
        matchedFoodId: null,
        source: 'manual',
        notes: `${t('common.sources')}: Open Food Facts · ${product.note}`,
        timestamp: new Date().toISOString(),
        imageReference: null,
      } satisfies Omit<MealRecord, 'id' | 'userId'>);
      toast.success(t('nutrition.labelSaved'));
      setProduct(null);
    } catch (saveError) {
      setBarcodeError(apiErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-ink-950">{t('nutrition.labelTitle')}</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('nutrition.labelText')}</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><ScanBarcode className="h-5 w-5" /></span>
            </div>
            <div className="mt-4"><ImagePicker file={image} onFile={setImage} disabled={analyzing || saving} /></div>
            {error ? <div className="mt-3"><ErrorState message={error} /></div> : null}
            {aiUnavailable ? <InfoNote tone="warning" className="mt-3">{t('nutrition.aiNoticeText')}</InfoNote> : null}
            <Button className="mt-3 w-full" onClick={() => void analyze()} loading={analyzing} disabled={!image || aiUnavailable}>
              <ScanBarcode className="h-4 w-4" />
              {analyzing ? t('nutrition.labelAnalyzing') : t('nutrition.labelAnalyze')}
            </Button>
          </div>

          <div>
            {!result ? (
              <EmptyState icon={<ScanBarcode className="h-5 w-5" />} title={t('nutrition.labelTitle')} text={t('nutrition.labelText')} className="h-full" />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={result.extraction.confidence === 'high' ? 'brand' : result.extraction.confidence === 'medium' ? 'amber' : 'red'}>
                      {t('common.confidence')}: {result.extraction.confidence}
                    </Badge>
                    {result.extraction.missingFields.length > 0 ? (
                      <Badge tone="outline">{t('nutrition.labelExtracted')}: {result.extraction.missingFields.length} {t('common.notAvailable').toLowerCase()}</Badge>
                    ) : null}
                  </div>
                  <Button size="sm" onClick={() => void recordLabel()} loading={saving} disabled={!draft.productName.trim()}>
                    <CheckCircle2 className="h-4 w-4" /> {t('nutrition.recordProduct')}
                  </Button>
                </div>

                <InfoNote tone="warning">{t('nutrition.labelCorrections')}</InfoNote>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label={t('nutrition.productName')} value={draft.productName} onChange={(event) => setDraft({ ...draft, productName: event.target.value })} maxLength={160} />
                  <Input label={t('nutrition.servingSize')} value={draft.servingSize} onChange={(event) => setDraft({ ...draft, servingSize: event.target.value })} maxLength={80} placeholder="30 g" />
                  <Input label={`${t('nutrition.energy')} (kcal)`} type="number" min={0} value={draft.energyKcal} onChange={(event) => setDraft({ ...draft, energyKcal: event.target.value })} />
                  <Input label={`${t('common.protein')} (g)`} type="number" min={0} step="0.1" value={draft.proteinG} onChange={(event) => setDraft({ ...draft, proteinG: event.target.value })} />
                  <Input label={`${t('common.carbs')} (g)`} type="number" min={0} step="0.1" value={draft.carbohydrateG} onChange={(event) => setDraft({ ...draft, carbohydrateG: event.target.value })} />
                  <Input label={`${t('common.fat')} (g)`} type="number" min={0} step="0.1" value={draft.fatG} onChange={(event) => setDraft({ ...draft, fatG: event.target.value })} />
                  <Input label={`${t('nutrition.sugar')} (g)`} type="number" min={0} step="0.1" value={draft.sugarG} onChange={(event) => setDraft({ ...draft, sugarG: event.target.value })} />
                  <Input label={`${t('common.fibre')} (g)`} type="number" min={0} step="0.1" value={draft.fibreG} onChange={(event) => setDraft({ ...draft, fibreG: event.target.value })} />
                  <Input label={`${t('common.sodium')} (mg)`} type="number" min={0} value={draft.sodiumMg} onChange={(event) => setDraft({ ...draft, sodiumMg: event.target.value })} />
                </div>

                {result.extraction.ingredientList && result.extraction.ingredientList.length > 0 ? (
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{t('nutrition.ingredientsList')}</p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-600">{result.extraction.ingredientList.join(', ')}</p>
                  </div>
                ) : null}

                <div className="grid gap-3 rounded-xl border border-ink-100 bg-ink-50/50 p-3 sm:grid-cols-3">
                  <Select label={t('nutrition.labelBasis')} value={basis} onChange={(event) => setBasis(event.target.value as '100g' | 'serving')}>
                    <option value="100g">{t('nutrition.per100g')}</option>
                    <option value="serving">{t('nutrition.perServing')}</option>
                  </Select>
                  {basis === 'serving' ? (
                    <Input label={`${t('nutrition.servingSize')} (g)`} type="number" min={1} value={servingGrams} onChange={(event) => setServingGrams(event.target.value)} />
                  ) : null}
                  <Input label={`${t('common.portion')} (g)`} type="number" min={1} max={3000} value={consumedGrams} onChange={(event) => setConsumedGrams(event.target.value)} />
                  <MealTypeSelect value={mealType} onChange={setMealType} className="sm:col-span-1" />
                </div>

                {result.extraction.notes ? <p className="text-xs leading-relaxed text-ink-500">{result.extraction.notes}</p> : null}
                <p className="text-xs leading-relaxed text-ink-500">{result.extraction.disclaimer} {result.sourceNote}</p>
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-950">{t('nutrition.barcodeTitle')}</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-500">{t('nutrition.barcodeText')}</p>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sand-100 text-sand-800"><PackageSearch className="h-5 w-5" /></span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <Input
            label={t('nutrition.barcodeTitle')}
            inputMode="numeric"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
            placeholder={t('nutrition.barcodePlaceholder')}
            maxLength={14}
          />
          <div className="flex items-end"><Button onClick={() => void lookup()} loading={lookingUp}>{t('nutrition.lookupBarcode')}</Button></div>
          <div className="flex items-end">
            {scanning ? (
              <Button variant="outline" onClick={stopScan}><X className="h-4 w-4" />{t('nutrition.stopScan')}</Button>
            ) : (
              <Button variant="outline" onClick={() => void startScan()}><Camera className="h-4 w-4" />{t('nutrition.scanBarcode')}</Button>
            )}
          </div>
        </div>

        {scanning ? (
          <div className="mt-3 overflow-hidden rounded-xl border border-ink-200 bg-ink-950">
            <video ref={videoRef} className="mx-auto max-h-64 w-full object-contain" muted playsInline />
          </div>
        ) : null}

        {scannerError ? <InfoNote tone="warning" className="mt-3">{scannerError}</InfoNote> : null}
        {barcodeError ? <InfoNote tone="warning" className="mt-3">{barcodeError}</InfoNote> : null}

        {product ? (
          <div className="mt-4 rounded-xl border border-ink-100 p-4">
            <div className="flex flex-wrap items-start gap-4">
              {product.imageUrl ? <img src={product.imageUrl} alt="" className="h-24 w-24 rounded-lg border object-cover" /> : null}
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-ink-950">{product.productName ?? `Barcode ${product.barcode}`}</h3>
                <p className="text-xs text-ink-500">{[product.brand, product.quantity, product.barcode].filter(Boolean).join(' · ')}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {product.allergens.map((allergen) => <Badge key={allergen} tone="amber">{allergen}</Badge>)}
                </div>
                {product.ingredientsText ? <p className="mt-2 text-xs leading-relaxed text-ink-600">{product.ingredientsText}</p> : null}
              </div>
            </div>

            {product.nutritionPer100g &&
            product.nutritionPer100g.energyKcal !== null &&
            product.nutritionPer100g.protein !== null &&
            product.nutritionPer100g.carbs !== null &&
            product.nutritionPer100g.fat !== null &&
            product.nutritionPer100g.fibre !== null ? (
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{t('nutrition.nutritionPer100g')}</p>
                <NutrientGrid
                  nutrients={{
                    kcal: product.nutritionPer100g.energyKcal,
                    protein: product.nutritionPer100g.protein,
                    carbs: product.nutritionPer100g.carbs,
                    fat: product.nutritionPer100g.fat,
                    fibre: product.nutritionPer100g.fibre,
                    sodium: product.nutritionPer100g.sodium ?? undefined,
                  }}
                  compact
                  className="mt-1"
                />
              </div>
            ) : (
              <InfoNote tone="warning" className="mt-3">{t('nutrition.noMatchText')}</InfoNote>
            )}

            <div className="mt-3 grid gap-3 sm:grid-cols-[140px_1fr_auto] sm:items-end">
              <Input label={`${t('common.portion')} (g)`} type="number" min={1} max={3000} value={productGrams} onChange={(event) => setProductGrams(event.target.value)} />
              <MealTypeSelect value={mealType} onChange={setMealType} />
              <Button onClick={() => void recordProduct()} loading={saving}><CheckCircle2 className="h-4 w-4" />{t('nutrition.recordProduct')}</Button>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-ink-500">{product.note}</p>
              <a href={product.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                {t('nutrition.openFoodFacts')} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
