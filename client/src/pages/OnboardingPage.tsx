import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Clock, Leaf, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import type { FoodPreference, Language } from '../types';
import { normalizeList } from '../lib/utils';
import { Badge, Button, Card, InfoNote, Input, LoadingBlock, Select } from '../components/ui';
import { LanguageSelect } from '../components/LanguageSelect';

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

export function OnboardingPage() {
  const { t, setLanguage } = useSettings();
  const { profile, loading, error, updateProfile } = useData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const initialized = useRef(false);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    ageRange: '',
    region: '',
    language: 'en' as Language,
    foodPreference: 'vegetarian' as FoodPreference,
    allergies: '',
    dislikes: '',
    wakeTime: '06:30',
    sleepTime: '22:30',
  });

  useEffect(() => {
    if (!profile || initialized.current) return;
    initialized.current = true;
    setForm({
      name: profile.name || user?.name || '',
      ageRange: profile.ageRange ?? '',
      region: profile.region ?? '',
      language: profile.language,
      foodPreference: profile.foodPreference,
      allergies: profile.allergies.join(', '),
      dislikes: profile.dislikes.join(', '),
      wakeTime: profile.wakeTime || '06:30',
      sleepTime: profile.sleepTime || '22:30',
    });
  }, [profile, user?.name]);

  if (loading) return <div className="mx-auto flex min-h-screen max-w-md items-center p-6"><LoadingBlock label={t('common.loading')} /></div>;
  if (error) return <div className="mx-auto max-w-lg p-6"><InfoNote tone="warning">{error}</InfoNote></div>;
  if (!profile) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <InfoNote tone="warning" title={t('auth.loginRequired')}>{t('auth.loginRequired')}</InfoNote>
        <Link to="/login" className="mt-4 inline-block text-sm font-semibold text-brand-700 hover:underline">{t('nav.login')}</Link>
      </div>
    );
  }

  const update = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  const save = async (skip = false) => {
    setBusy(true);
    setFormError(null);
    try {
      if (skip) {
        await updateProfile({ onboarded: true });
        navigate('/dashboard');
        return;
      }
      await updateProfile({
        name: form.name.trim(),
        ageRange: form.ageRange,
        region: form.region.trim(),
        language: form.language,
        foodPreference: form.foodPreference,
        allergies: normalizeList(form.allergies.split(',')),
        dislikes: normalizeList(form.dislikes.split(',')),
        wakeTime: form.wakeTime || '06:30',
        sleepTime: form.sleepTime || '22:30',
        onboarded: true,
      });
      toast.success(t('common.saved'));
      navigate('/dashboard');
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('onboarding.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hero-wash min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <img src="/logo.svg" alt="" className="h-9 w-9" />
            <span className="text-lg font-bold text-ink-950">{t('brand.name')}</span>
          </Link>
          <LanguageSelect
            onChange={(value) => {
              update({ language: value });
              setLanguage(value);
            }}
          />
        </div>

        <div className="mt-8 text-center">
          <Badge tone="brand">{t('onboarding.step', { current: step, total: 3 })}</Badge>
          <h1 className="mt-3 text-2xl font-bold text-ink-950 sm:text-3xl">{t('onboarding.title')}</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-ink-600">{t('onboarding.subtitle')}</p>
        </div>

        <div className="mt-6 flex gap-2" aria-hidden="true">
          {[1, 2, 3].map((number) => (
            <div key={number} className={`h-1.5 flex-1 rounded-full ${number <= step ? 'bg-brand-500' : 'bg-ink-200'}`} />
          ))}
        </div>

        <Card className="mt-5 p-5 sm:p-7">
          {formError ? <InfoNote tone="warning" className="mb-5">{formError}</InfoNote> : null}

          {step === 1 ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><UserRound className="h-5 w-5" aria-hidden="true" /></span>
                <div>
                  <h2 className="text-base font-bold text-ink-950">{t('onboarding.aboutTitle')}</h2>
                  <p className="text-xs text-ink-500">{t('onboarding.aboutText')}</p>
                </div>
              </div>
              <Input
                label={t('onboarding.nameLabel')}
                placeholder={t('onboarding.namePlaceholder')}
                value={form.name}
                onChange={(event) => update({ name: event.target.value })}
                maxLength={80}
                autoComplete="name"
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label={t('onboarding.ageRange')} value={form.ageRange} onChange={(event) => update({ ageRange: event.target.value })}>
                  {AGE_RANGES.map(([value, key]) => (
                    <option key={value || 'none'} value={value}>
                      {t(key)}
                    </option>
                  ))}
                </Select>
                <Input
                  label={t('onboarding.region')}
                  placeholder={t('onboarding.regionPlaceholder')}
                  value={form.region}
                  onChange={(event) => update({ region: event.target.value })}
                  maxLength={80}
                />
              </div>
              <div>
                <p className="text-sm font-semibold text-ink-800">{t('onboarding.language')}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(['en', 'hi', 'kn'] as Language[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => { update({ language: code }); setLanguage(code); }}
                      aria-pressed={form.language === code}
                      className={`rounded-xl border px-4 py-2 text-sm font-semibold ${form.language === code ? 'border-brand-400 bg-brand-50 text-brand-900' : 'border-ink-200 bg-white text-ink-700'}`}
                    >
                      {code === 'en' ? t('common.english') : code === 'hi' ? t('common.hindi') : t('common.kannada')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Leaf className="h-5 w-5" aria-hidden="true" /></span>
                <div>
                  <h2 className="text-base font-bold text-ink-950">{t('onboarding.prefTitle')}</h2>
                  <p className="text-xs text-ink-500">{t('onboarding.prefText')}</p>
                </div>
              </div>
              <Select
                label={t('onboarding.foodPreference')}
                value={form.foodPreference}
                onChange={(event) => update({ foodPreference: event.target.value as FoodPreference })}
              >
                {FOOD_PREFERENCES.map(([value, key]) => (
                  <option key={value} value={value}>{t(key)}</option>
                ))}
              </Select>
              <Input
                label={t('onboarding.allergies')}
                hint={t('onboarding.allergiesHint')}
                value={form.allergies}
                onChange={(event) => update({ allergies: event.target.value })}
                placeholder="peanut, dairy, gluten"
              />
              <Input
                label={t('onboarding.dislikes')}
                value={form.dislikes}
                onChange={(event) => update({ dislikes: event.target.value })}
                placeholder="bitter gourd, mushrooms"
              />
              <InfoNote tone="neutral">{t('onboarding.optionalNote')}</InfoNote>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Clock className="h-5 w-5" aria-hidden="true" /></span>
                <div>
                  <h2 className="text-base font-bold text-ink-950">{t('onboarding.routineTitle')}</h2>
                  <p className="text-xs text-ink-500">{t('onboarding.routineText')}</p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label={t('onboarding.wakeTime')}
                  type="time"
                  value={form.wakeTime}
                  onChange={(event) => update({ wakeTime: event.target.value })}
                />
                <Input
                  label={t('onboarding.sleepTime')}
                  type="time"
                  value={form.sleepTime}
                  onChange={(event) => update({ sleepTime: event.target.value })}
                />
              </div>
              <InfoNote tone="info">{t('onboarding.skipNote')}</InfoNote>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-4">
            <Button variant="ghost" onClick={() => void save(true)} disabled={busy}>
              {t('onboarding.skip')}
            </Button>
            <div className="flex gap-2">
              {step > 1 ? (
                <Button variant="outline" onClick={() => setStep((value) => value - 1)} disabled={busy}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  {t('common.back')}
                </Button>
              ) : null}
              {step < 3 ? (
                <Button onClick={() => setStep((value) => value + 1)}>
                  {t('common.next')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button onClick={() => void save(false)} loading={busy}>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {busy ? t('onboarding.saving') : t('onboarding.finish')}
                </Button>
              )}
            </div>
          </div>
        </Card>

        <p className="mt-4 text-center text-xs leading-relaxed text-ink-500">{t('common.medicalDisclaimer')}</p>
      </div>
    </div>
  );
}
