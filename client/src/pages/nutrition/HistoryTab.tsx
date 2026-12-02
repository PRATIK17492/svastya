import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { History, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useData } from '../../contexts/DataContext';
import { useSettings } from '../../contexts/SettingsContext';
import { displayTime, todayISO } from '../../lib/utils';
import { mealLabelKey } from '../../lib/meals';
import type { MealRecord, Nutrients } from '../../types';
import { NutrientGrid } from '../../components/Nutrients';
import { Badge, Button, Card, ConfirmDialog, EmptyState } from '../../components/ui';

function aggregate(records: MealRecord[]): Nutrients | null {
  const withValues = records.filter((record) => record.nutrition);
  if (withValues.length === 0) return null;
  return withValues.reduce<Nutrients>(
    (total, record) => {
      const value = record.nutrition!;
      return {
        kcal: total.kcal + value.kcal,
        protein: Math.round((total.protein + value.protein) * 10) / 10,
        carbs: Math.round((total.carbs + value.carbs) * 10) / 10,
        fat: Math.round((total.fat + value.fat) * 10) / 10,
        fibre: Math.round((total.fibre + value.fibre) * 10) / 10,
      };
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 },
  );
}

export function HistoryTab() {
  const { t } = useSettings();
  const { data, removeRecord } = useData();
  const [deleteTarget, setDeleteTarget] = useState<MealRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const today = todayISO();

  const grouped = useMemo(() => {
    const sorted = [...data.mealRecords].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    const groups = new Map<string, MealRecord[]>();
    for (const record of sorted) {
      const key = format(new Date(record.timestamp), 'yyyy-MM-dd');
      const records = groups.get(key) ?? [];
      records.push(record);
      groups.set(key, records);
    }
    return Array.from(groups.entries());
  }, [data.mealRecords]);

  const todayTotal = aggregate(data.mealRecords.filter((record) => format(new Date(record.timestamp), 'yyyy-MM-dd') === today));

  const doDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeRecord('mealRecords', deleteTarget.id);
      toast.success(t('nutrition.deleted'));
      setDeleteTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-950">{t('nutrition.historyTitle')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">{t('nutrition.historyText')}</p>
          </div>
          <Badge tone="neutral">{data.mealRecords.length} {t('nutrition.tabHistory').toLowerCase()}</Badge>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-[200px_1fr]">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-500">{t('nutrition.todayTotal')}</p>
            {todayTotal ? (
              <p className="mt-1 text-3xl font-bold text-ink-950">{Math.round(todayTotal.kcal)} <span className="text-sm text-ink-500">kcal</span></p>
            ) : (
              <p className="mt-1 text-sm text-ink-500">{t('common.noData')}</p>
            )}
          </div>
          <div>{todayTotal ? <NutrientGrid nutrients={todayTotal} compact /> : null}</div>
        </div>
      </Card>

      {grouped.length === 0 ? (
        <EmptyState icon={<History className="h-5 w-5" />} title={t('nutrition.noHistory')} text={t('nutrition.historyText')} />
      ) : (
        grouped.map(([date, records]) => (
          <section key={date} className="space-y-2">
            <div className="flex items-center gap-2 px-1 pt-2">
              <h3 className="text-sm font-bold text-ink-900">
                {date === today ? t('common.today') : format(parseISO(date), 'EEE, d MMM yyyy')}
              </h3>
              <span className="text-xs text-ink-400">{records.length}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {records.map((record) => (
                <Card key={record.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink-950">{record.foodName}</p>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {displayTime(format(new Date(record.timestamp), 'HH:mm'))} · {t(mealLabelKey(record.mealType))} · {record.quantity}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Badge tone={record.source === 'scan' ? 'brand' : record.source === 'database' ? 'blue' : 'neutral'}>
                        {record.source === 'scan'
                          ? t('nutrition.sourceScan')
                          : record.source === 'database'
                            ? t('nutrition.sourceDatabase')
                            : record.source === 'ingredients'
                              ? t('nutrition.sourceIngredients')
                              : record.source === 'plan'
                                ? t('nutrition.sourcePlan')
                                : t('nutrition.sourceManual')}
                      </Badge>
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-700"
                        onClick={() => setDeleteTarget(record)}
                        aria-label={t('common.delete')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {record.ingredients.length > 0 ? (
                    <p className="mt-1.5 line-clamp-2 text-xs text-ink-500">{record.ingredients.join(', ')}</p>
                  ) : null}
                  <div className="mt-2">
                    {record.nutrition ? <NutrientGrid nutrients={record.nutrition} compact /> : <p className="text-xs text-ink-500">{t('common.estimated')}: {t('common.notAvailable')}</p>}
                  </div>
                  {record.notes ? <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{record.notes}</p> : null}
                </Card>
              ))}
            </div>
          </section>
        ))
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void doDelete()}
        title={t('common.delete')}
        description={t('nutrition.deleteMealConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        busy={deleting}
        danger
      />
    </div>
  );
}
