import { useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Droplets,
  Leaf,
  MapPin,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  ThermometerSun,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../contexts/DataContext';
import { useSettings } from '../contexts/SettingsContext';
import { useRitucharya, useSeasonalAwareness } from '../hooks/useWellness';
import { cn } from '../lib/utils';
import type { AwarenessTopic, SeasonContent } from '../types';
import { SpeakButton } from '../components/SpeakButton';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InfoNote,
  Input,
  LoadingBlock,
  PageHeader,
} from '../components/ui';

const SEASON_ORDER = ['summer', 'monsoon', 'autumn', 'winter', 'spring'];

const SEASON_ICONS: Record<string, typeof Sun> = {
  summer: ThermometerSun,
  monsoon: Droplets,
  autumn: Leaf,
  winter: Moon,
  spring: Sun,
};

function SeasonIcon({ season, className }: { season: string; className?: string }) {
  const Icon = SEASON_ICONS[season] ?? Sparkles;
  return <Icon className={className} aria-hidden="true" />;
}

function References({ references }: { references: Array<{ title: string; organisation: string; url: string }> }) {
  const { t } = useSettings();
  if (references.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-ink-500">{t('seasonal.references')}</p>
      <ul className="mt-1.5 space-y-1">
        {references.map((reference) => (
          <li key={`${reference.organisation}-${reference.url}`}>
            <a
              href={reference.url}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-medium text-brand-700 underline-offset-2 hover:underline"
            >
              {reference.organisation} — {reference.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SeasonDetails({ season }: { season: SeasonContent }) {
  const { t } = useSettings();
  const groups = [
    {
      title: t('seasonal.foods'),
      icon: <UtensilsCrossed className="h-4 w-4" />,
      content: (
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {season.foods.map((food) => (
            <li key={food} className="flex items-start gap-2 text-sm leading-relaxed text-ink-700">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
              {food}
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: t('seasonal.hydration'),
      icon: <Droplets className="h-4 w-4" />,
      content: <p className="mt-2 text-sm leading-relaxed text-ink-700">{season.hydration}</p>,
    },
    {
      title: t('seasonal.activity'),
      icon: <Activity className="h-4 w-4" />,
      content: <p className="mt-2 text-sm leading-relaxed text-ink-700">{season.activity}</p>,
    },
    {
      title: t('seasonal.sleep'),
      icon: <Moon className="h-4 w-4" />,
      content: <p className="mt-2 text-sm leading-relaxed text-ink-700">{season.sleep}</p>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {groups.map((group) => (
          <Card key={group.title} className="p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink-950">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                {group.icon}
              </span>
              {group.title}
            </h3>
            {group.content}
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink-950">
            <ShieldCheck className="h-4 w-4 text-brand-700" aria-hidden="true" />
            {t('seasonal.hygiene')}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {season.hygiene.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm leading-relaxed text-ink-700">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="border-amber-200 bg-amber-50/40 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-950">
            <ShieldAlert className="h-4 w-4 text-amber-700" aria-hidden="true" />
            {t('seasonal.precautions')}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {season.precautions.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm leading-relaxed text-amber-950">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-amber-200 bg-amber-50/40 p-4">
          <Badge tone="amber">{t('seasonal.traditionalBadge')}</Badge>
          <h3 className="mt-2 text-sm font-bold text-amber-950">{t('seasonal.ayurvedicView')}</h3>
          <p className="mt-2 text-sm leading-relaxed text-amber-950/90">{season.traditional}</p>
        </Card>
        <Card className="border-sky-200 bg-sky-50/50 p-4">
          <Badge tone="blue">{t('seasonal.modernBadge')}</Badge>
          <h3 className="mt-2 text-sm font-bold text-sky-950">{t('seasonal.modernView')}</h3>
          <p className="mt-2 text-sm leading-relaxed text-sky-950/90">{season.modern}</p>
        </Card>
      </div>

      <Card className="p-4">
        <References references={season.references} />
      </Card>
    </div>
  );
}

function AwarenessCard({
  topic,
  open,
  onToggle,
}: {
  topic: AwarenessTopic;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useSettings();
  return (
    <Card className="p-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 text-left"
      >
        <span>
          <span className="block text-sm font-bold text-ink-950">{topic.title}</span>
          <span className="mt-1 block text-xs leading-relaxed text-ink-500">{topic.summary}</span>
        </span>
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-ink-500">
          {open ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        </span>
      </button>

      {open ? (
        <div className="mt-4 space-y-4 border-t border-ink-100 pt-4">
          <p className="text-sm leading-relaxed text-ink-700">{topic.explanation}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-amber-800">{t('seasonal.signs')}</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-amber-950">
                {topic.signs.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
            <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-brand-800">{t('seasonal.prevention')}</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-brand-950">
                {topic.prevention.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800">{t('seasonal.hygiene')}</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-sky-950">
              {topic.hygiene.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50 p-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-red-800">{t('seasonal.seekCare')}</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-red-950">
              {topic.seekCare.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
          <References references={topic.references} />
        </div>
      ) : null}
    </Card>
  );
}

export function SeasonalWellnessPage() {
  const { t, language } = useSettings();
  const { profile, updateProfile } = useData();
  const ritual = useRitucharya();
  const seasonal = useSeasonalAwareness();
  const [selectedSeason, setSelectedSeason] = useState<string | null>(null);
  const [region, setRegion] = useState(profile?.region ?? '');
  const [regionSaving, setRegionSaving] = useState(false);
  const [openTopics, setOpenTopics] = useState<Set<string>>(new Set());

  const seasons = useMemo(() => {
    const list = ritual.data?.seasons ?? [];
    return [...list].sort((a, b) => SEASON_ORDER.indexOf(a.season) - SEASON_ORDER.indexOf(b.season));
  }, [ritual.data]);

  const currentSeasonId = ritual.data?.currentSeason ?? null;
  const activeSeasonId = selectedSeason ?? currentSeasonId ?? seasons[0]?.season ?? null;
  const activeSeason = seasons.find((season) => season.season === activeSeasonId) ?? null;
  const currentSeason = seasons.find((season) => season.season === currentSeasonId) ?? null;
  const loading = ritual.loading || seasonal.loading;
  const loadError = ritual.error || seasonal.error;

  const saveRegion = async () => {
    const next = region.trim();
    if (next === (profile?.region ?? '')) return;
    setRegionSaving(true);
    try {
      await updateProfile({ region: next });
      toast.success(t('seasonal.savedRegion'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setRegionSaving(false);
    }
  };

  const toggleTopic = (id: string) => {
    setOpenTopics((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('seasonal.eyebrow')}
        title={t('seasonal.title')}
        text={t('seasonal.subtitle')}
        actions={
          <SpeakButton
            text={`${t('seasonal.title')}. ${t('seasonal.subtitle')}. ${currentSeason?.summary ?? ''}`}
            label={t('living.speakSummary')}
            variant="outline"
          />
        }
      />

      {loadError ? (
        <ErrorState
          message={loadError}
          onRetry={() => {
            ritual.reload();
            seasonal.reload();
          }}
        />
      ) : null}

      {loading ? <LoadingBlock label={t('common.loading')} /> : null}

      {!loading && !loadError && seasons.length === 0 ? (
        <EmptyState icon={<Sparkles className="h-5 w-5" />} title={t('common.noData')} text={t('common.tryAgain')} />
      ) : null}

      {currentSeason ? (
        <Card className={cn('mesh-card overflow-hidden p-5 sm:p-6')}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-sm">
                <SeasonIcon season={currentSeason.season} className="h-6 w-6" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{t('seasonal.currentSeason')}</p>
                <h2 className="mt-1 text-xl font-bold text-ink-950">
                  {t(`seasonal.season.${currentSeason.season}` as never)}
                </h2>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-600">{currentSeason.summary}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge tone="neutral">{t('seasonal.months')}: {currentSeason.months}</Badge>
                  {profile?.region ? <Badge tone="brand"><MapPin className="h-3 w-3" />{profile.region}</Badge> : null}
                </div>
              </div>
            </div>
            {currentSeason.season !== activeSeasonId ? (
              <Button variant="outline" size="sm" className="bg-white/80" onClick={() => setSelectedSeason(currentSeason.season)}>
                {t('seasonal.readMore')}
              </Button>
            ) : null}
          </div>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {seasons.map((season) => {
          const active = season.season === activeSeasonId;
          return (
            <button
              key={season.season}
              type="button"
              onClick={() => setSelectedSeason(season.season)}
              aria-pressed={active}
              className={cn(
                'rounded-2xl border p-4 text-left transition-colors',
                active
                  ? 'border-brand-400 bg-brand-50 ring-1 ring-brand-200'
                  : 'border-ink-100 bg-white hover:border-brand-200 hover:bg-brand-50/40',
              )}
            >
              <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', active ? 'bg-white text-brand-700' : 'bg-ink-50 text-ink-500')}>
                <SeasonIcon season={season.season} className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-sm font-bold text-ink-950">
                {t(`seasonal.season.${season.season}` as never)}
              </span>
              <span className="mt-0.5 block text-[11px] text-ink-500">{season.months}</span>
            </button>
          );
        })}
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Input
            label={t('seasonal.region')}
            hint={t('seasonal.regionHint')}
            placeholder={t('seasonal.regionPlaceholder')}
            value={region}
            onChange={(event) => setRegion(event.target.value)}
            onBlur={() => void saveRegion()}
            fieldClassName="flex-1"
            maxLength={80}
          />
          <Button variant="outline" onClick={() => void saveRegion()} loading={regionSaving}>
            {t('common.save')}
          </Button>
        </div>
      </Card>

      {activeSeason ? (
        <section className="space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-ink-950">
                {t(`seasonal.season.${activeSeason.season}` as never)}
              </h2>
              <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ink-600">{activeSeason.characteristics}</p>
            </div>
            {selectedSeason && selectedSeason !== currentSeasonId ? (
              <Button variant="ghost" size="sm" onClick={() => setSelectedSeason(null)}>
                {t('seasonal.currentSeason')}
              </Button>
            ) : null}
          </div>

          {activeSeason.challenges.length > 0 ? (
            <Card className="p-4">
              <h3 className="text-sm font-bold text-ink-950">{t('seasonal.challenges')}</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeSeason.challenges.map((challenge) => (
                  <Badge key={challenge} tone="amber">{challenge}</Badge>
                ))}
              </div>
            </Card>
          ) : null}

          <SeasonDetails season={activeSeason} />
        </section>
      ) : null}

      <InfoNote tone="neutral" title={t('seasonal.generalNote')}>
        {ritual.data?.disclaimer ?? t('seasonal.notDiagnosis')}
      </InfoNote>

      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-bold text-ink-950">{t('seasonal.awarenessTitle')}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ink-600">{t('seasonal.awarenessText')}</p>
        </div>
        {seasonal.data?.topics.length ? (
          <div className="space-y-2">
            {seasonal.data.topics.map((topic) => (
              <AwarenessCard
                key={topic.id}
                topic={topic}
                open={openTopics.has(topic.id)}
                onToggle={() => toggleTopic(topic.id)}
              />
            ))}
          </div>
        ) : null}
        {seasonal.data?.note ? <p className="text-xs leading-relaxed text-ink-500">{seasonal.data.note}</p> : null}
      </section>

      <Card className="p-4">
        <p className="text-xs leading-relaxed text-ink-500">
          {seasonal.data?.disclaimer ?? t('seasonal.notDiagnosis')}{' '}
          {language !== 'en' ? t('living.evidenceNote') : null}
        </p>
      </Card>
    </div>
  );
}
