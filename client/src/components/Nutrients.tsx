import { Badge } from './ui';
import { useSettings } from '../contexts/SettingsContext';
import type { Nutrients } from '../types';
import { cn } from '../lib/utils';

export function NutrientGrid({
  nutrients,
  className,
  compact = false,
}: {
  nutrients: Nutrients | null;
  className?: string;
  compact?: boolean;
}) {
  const { t } = useSettings();
  if (!nutrients) {
    return (
      <div className={cn('rounded-xl border border-dashed border-ink-200 bg-ink-50 px-3 py-3 text-xs text-ink-500', className)}>
        {t('common.notAvailable')}
      </div>
    );
  }
  const rows = [
    { label: t('common.kcal'), value: Math.round(nutrients.kcal), unit: 'kcal' },
    { label: t('common.protein'), value: nutrients.protein, unit: 'g' },
    { label: t('common.carbs'), value: nutrients.carbs, unit: 'g' },
    { label: t('common.fat'), value: nutrients.fat, unit: 'g' },
    { label: t('common.fibre'), value: nutrients.fibre, unit: 'g' },
    ...(nutrients.iron != null ? [{ label: t('common.iron'), value: nutrients.iron, unit: 'mg' }] : []),
    ...(nutrients.calcium != null ? [{ label: t('common.calcium'), value: nutrients.calcium, unit: 'mg' }] : []),
    ...(nutrients.vitaminC != null ? [{ label: t('common.vitaminC'), value: nutrients.vitaminC, unit: 'mg' }] : []),
    ...(nutrients.sodium != null ? [{ label: t('common.sodium'), value: nutrients.sodium, unit: 'mg' }] : []),
  ];
  return (
    <dl className={cn('grid grid-cols-2 gap-2 sm:grid-cols-3', compact ? 'text-xs' : 'text-sm', className)}>
      {rows.map((row) => (
        <div key={row.label} className="rounded-lg bg-ink-50 px-3 py-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-500">{row.label}</dt>
          <dd className="mt-0.5 font-bold text-ink-900">
            {row.value}
            <span className="ml-0.5 text-[11px] font-medium text-ink-500">{row.unit}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function MacroBars({ nutrients }: { nutrients: Nutrients }) {
  const { t } = useSettings();
  const total = nutrients.protein * 4 + nutrients.carbs * 4 + nutrients.fat * 9;
  if (total <= 0) return null;
  const parts = [
    { label: t('common.protein'), grams: nutrients.protein, kcal: nutrients.protein * 4, color: 'bg-brand-500' },
    { label: t('common.carbs'), grams: nutrients.carbs, kcal: nutrients.carbs * 4, color: 'bg-sand-400' },
    { label: t('common.fat'), grams: nutrients.fat, kcal: nutrients.fat * 9, color: 'bg-sky-400' },
  ];
  return (
    <div className="space-y-2">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
        {parts.map((part) => (
          <span key={part.label} className={part.color} style={{ width: `${(part.kcal / total) * 100}%` }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600">
        {parts.map((part) => (
          <span key={part.label} className="inline-flex items-center gap-1.5">
            <span className={cn('h-2 w-2 rounded-full', part.color)} aria-hidden="true" />
            {part.label} {part.grams} g
          </span>
        ))}
      </div>
    </div>
  );
}

export function EstimatedBadge() {
  const { t } = useSettings();
  return <Badge tone="amber">{t('common.estimated')}</Badge>;
}
