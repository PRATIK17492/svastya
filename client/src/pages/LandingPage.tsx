import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  BookOpenCheck,
  Camera,
  Check,
  HeartPulse,
  Leaf,
  LockKeyhole,
  MessageCircle,
  Moon,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Sun,
  UtensilsCrossed,
  Waves,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useSettings } from '../contexts/SettingsContext';
import { LANGUAGE_LABELS } from '../i18n';
import type { Language } from '../types';
import { Badge, Button, Card } from '../components/ui';
import { cn } from '../lib/utils';

const FEATURE_ICONS = [
  Camera,
  UtensilsCrossed,
  HeartPulse,
  Sun,
  Leaf,
  MessageCircle,
  Waves,
  Bell,
  ShieldCheck,
  LockKeyhole,
];

export function LandingPage() {
  const { t, language, setLanguage } = useSettings();
  const { user } = useAuth();
  const { config } = useConfig();
  const navigate = useNavigate();

  const start = () => navigate(user ? '/dashboard' : '/login');
  const features = Array.from({ length: 10 }, (_, index) => ({
    title: t(`landing.feature${index + 1}Title` as never),
    text: t(`landing.feature${index + 1}Text` as never),
    icon: FEATURE_ICONS[index],
  }));

  const languages = (Object.keys(LANGUAGE_LABELS) as Language[]).map((code, index) => ({
    code,
    name: LANGUAGE_LABELS[code],
    text: [t('landing.languagesText'), 'पोषण, दिनचर्या और मौसम के अनुसार मार्गदर्शन — अपनी भाषा में।', 'ಪೋಷಣೆ, ದಿನಚರ್ಯೆ ಮತ್ತು ಋತುಸೂಕ್ತ ಮಾರ್ಗದರ್ಶನ — ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ.'][index],
  }));

  return (
    <div>
      <section className="hero-wash relative overflow-hidden border-b border-brand-100">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:py-20">
          <div>
            <Badge tone="brand" className="bg-white/80">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t('landing.badge')}
            </Badge>
            <h1 className="mt-5 text-balance text-4xl font-bold leading-[1.06] tracking-tight text-ink-950 sm:text-5xl lg:text-6xl">
              {t('landing.title')}{' '}
              <span className="relative inline-block text-brand-700">
                {t('landing.titleAccent')}
                <span className="absolute inset-x-0 -bottom-1 h-2 rounded-full bg-brand-200/70" aria-hidden="true" />
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-600 sm:text-lg">{t('landing.subtitle')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button size="lg" onClick={start}>
                {t('landing.ctaPrimary')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button variant="outline" size="lg" onClick={() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })}>
                {t('landing.ctaSecondary')}
              </Button>
            </div>
            <p className="mt-4 text-xs font-medium text-ink-500">{t('landing.trustedNote')}</p>

            <dl className="mt-9 grid max-w-lg grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { value: '10', label: t('landing.statModules') },
                { value: config ? String(config.foodDatabaseSize) : '—', label: t('landing.statFoods') },
                { value: '3', label: t('landing.statLanguages') },
                { value: '5+', label: t('landing.statEvidence') },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-white/70 bg-white/65 px-3 py-3 backdrop-blur-sm">
                  <dt className="text-xl font-bold text-brand-800">{stat.value}</dt>
                  <dd className="mt-1 text-[11px] font-medium leading-snug text-ink-600">{stat.label}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative mx-auto w-full max-w-md">
            <div className="absolute -inset-4 rounded-[2.5rem] bg-gradient-to-br from-brand-200/60 via-sand-200/40 to-transparent blur-2xl" aria-hidden="true" />
            <Card className="relative overflow-hidden rounded-3xl border-white/80 bg-white/95 p-5 shadow-lift">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-700">{t('nutrition.eyebrow')}</p>
                  <p className="mt-1 text-lg font-bold text-ink-950">{t('meal.breakfast')}</p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <ScanLine className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-4 rounded-2xl bg-gradient-to-br from-sand-100 via-brand-50 to-white p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-3xl shadow-sm">🥣</div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink-900">Poha with peanuts</p>
                    <p className="text-xs text-ink-500">{t('common.estimated')} · 1 bowl (180 g)</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    { label: 'kcal', value: '247' },
                    { label: t('common.protein'), value: '6.4 g' },
                    { label: t('common.fibre'), value: '3.1 g' },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg bg-white/80 px-2 py-1.5 text-center">
                      <p className="text-[10px] text-ink-500">{item.label}</p>
                      <p className="text-sm font-bold text-ink-900">{item.value}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                <p className="text-[11px] leading-relaxed text-amber-900">{t('nutrition.portionNotice')}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3">
                <p className="text-xs font-semibold text-ink-700">{t('dashboard.practiceChecklist')}</p>
                <div className="flex gap-1.5">
                  {[0, 1, 2].map((index) => (
                    <span key={index} className={cn('flex h-6 w-6 items-center justify-center rounded-full text-white', index < 2 ? 'bg-brand-600' : 'bg-ink-200')}>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  ))}
                </div>
              </div>
            </Card>
            <div className="absolute -bottom-5 -left-4 hidden rounded-xl border border-ink-100 bg-white px-3 py-2 shadow-soft sm:block">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-800">
                <Moon className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" /> 7 h 40 min {t('activity.sleepLastNight').toLowerCase()}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6">
        <div className="max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">{t('landing.featureEyebrow')}</p>
          <h2 className="mt-2 text-3xl font-bold text-ink-950 sm:text-4xl">{t('landing.featureTitle')}</h2>
          <p className="mt-3 text-base leading-relaxed text-ink-600">{t('landing.featureText')}</p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.title} className="group p-5 transition-all hover:border-brand-200 hover:shadow-lift">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 group-hover:bg-brand-100">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold text-ink-300">{String(index + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="mt-3 text-base font-bold text-ink-950">{feature.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{feature.text}</p>
              </Card>
            );
          })}
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-24 border-y border-ink-100 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">{t('landing.howEyebrow')}</p>
              <h2 className="mt-2 text-3xl font-bold text-ink-950 sm:text-4xl">{t('landing.howTitle')}</h2>
              <p className="mt-3 max-w-md text-base leading-relaxed text-ink-600">{t('landing.howText')}</p>
              <Button className="mt-6" onClick={start}>
                {t('landing.ctaPrimary')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <ol className="grid gap-4 sm:grid-cols-3">
              {[1, 2, 3].map((step) => (
                <li key={step} className="relative rounded-2xl border border-ink-100 bg-[var(--page-bg)] p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white">{step}</span>
                  <h3 className="mt-3 text-base font-bold text-ink-950">{t(`landing.step${step}Title` as never)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{t(`landing.step${step}Text` as never)}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">{t('landing.traditionEyebrow')}</p>
            <h2 className="mt-2 text-3xl font-bold text-ink-950 sm:text-4xl">{t('landing.traditionTitle')}</h2>
            <p className="mt-3 text-base leading-relaxed text-ink-600">{t('landing.traditionText')}</p>
            <ul className="mt-5 space-y-2.5">
              {[1, 2, 3].map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm text-ink-700">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-800">
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                  {t(`landing.traditionPoint${point}` as never)}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="p-5">
              <Badge tone="amber">{t('common.traditionalKnowledge')}</Badge>
              <h3 className="mt-3 text-base font-bold text-ink-950">{t('seasonal.ayurvedicView')}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">
                Dinacharya and Ritucharya are presented with their traditional context. Optional practices are clearly marked as traditional knowledge.
              </p>
            </Card>
            <Card className="p-5">
              <Badge tone="blue">{t('common.scientificEvidence')}</Badge>
              <h3 className="mt-3 text-base font-bold text-ink-950">{t('seasonal.modernView')}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">
                Public-health guidance is separated from tradition and linked to organisations such as WHO, ICMR–NIN, MoHFW and NCDC.
              </p>
            </Card>
          </div>
        </div>
      </section>

      <section id="privacy" className="scroll-mt-24 border-y border-ink-100 bg-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">{t('profile.privacy')}</p>
            <h2 className="mt-2 text-3xl font-bold text-ink-950 sm:text-4xl">{t('landing.privacyTitle')}</h2>
            <p className="mt-3 text-base leading-relaxed text-ink-600">{t('landing.privacyText')}</p>
            <ul className="mt-5 space-y-2.5">
              {[1, 2, 3].map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-sm text-ink-700">
                  <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
                  {t(`landing.privacyPoint${point}` as never)}
                </li>
              ))}
            </ul>
            <Button variant="outline" className="mt-6" onClick={() => navigate('/privacy')}>
              {t('profile.viewPrivacy')}
            </Button>
          </div>
          <Card className="mesh-card p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-brand-700 shadow-sm">
                <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink-950">{t('config.settings')}</p>
                <p className="text-xs text-ink-500">Real capabilities, honest disclosure</p>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              {[
                { label: t('profile.aiConfigured'), ok: config?.capabilities.ai ?? false },
                { label: t('profile.firebaseConfigured'), ok: config?.capabilities.firebaseClient ?? false },
                { label: t('profile.pushConfigured'), ok: config?.capabilities.webPush ?? false },
                { label: t('profile.firebaseConfigured') + ' (Admin)', ok: config?.capabilities.firebaseAdmin ?? false },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between rounded-lg bg-white/80 px-3 py-2 text-sm">
                  <span className="text-ink-700">{item.label}</span>
                  <Badge tone={item.ok ? 'brand' : 'neutral'}>{item.ok ? t('common.on') : t('common.off')}</Badge>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-ink-500">{t('config.aiText')}</p>
          </Card>
        </div>
      </section>

      <section id="languages" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-700">{t('common.language')}</p>
            <h2 className="mt-2 text-3xl font-bold text-ink-950 sm:text-4xl">{t('landing.languagesTitle')}</h2>
            <p className="mt-3 text-base leading-relaxed text-ink-600">{t('landing.languagesText')}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {languages.map((entry) => (
              <button
                key={entry.code}
                type="button"
                onClick={() => setLanguage(entry.code)}
                className={cn(
                  'rounded-2xl border p-4 text-left transition-all hover:shadow-soft',
                  language === entry.code ? 'border-brand-400 bg-brand-50 ring-2 ring-brand-200' : 'border-ink-100 bg-white',
                )}
                aria-pressed={language === entry.code}
              >
                <p className="text-lg font-bold text-ink-950">{entry.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-600">{entry.text}</p>
                {language === entry.code ? (
                  <Badge tone="brand" className="mt-3">{t('common.active')}</Badge>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-700 to-brand-900 px-6 py-12 text-center text-white shadow-lift sm:px-10">
          <h2 className="mx-auto max-w-2xl text-balance text-3xl font-bold sm:text-4xl">{t('landing.finalTitle')}</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-brand-100 sm:text-base">{t('landing.finalText')}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button size="lg" variant="secondary" className="bg-white text-brand-900 hover:bg-brand-50" onClick={start}>
              {t('landing.finalCta')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {!user ? (
              <Button size="lg" variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20" onClick={() => navigate('/login?guest=1')}>
                {t('auth.continueGuest')}
              </Button>
            ) : null}
          </div>
          <p className="mx-auto mt-5 max-w-xl text-xs leading-relaxed text-brand-200">{t('landing.footerDisclaimer')}</p>
        </div>
      </section>
    </div>
  );
}
