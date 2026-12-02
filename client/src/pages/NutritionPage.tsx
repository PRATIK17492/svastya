import { useState } from 'react';
import { Camera, FlaskConical, History, PackageSearch, ScanBarcode, UtensilsCrossed } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useConfig } from '../contexts/ConfigContext';
import { useSettings } from '../contexts/SettingsContext';
import { InfoNote, PageHeader, Tabs } from '../components/ui';
import { ScanTab } from './nutrition/ScanTab';
import { IngredientsTab } from './nutrition/IngredientsTab';
import { LabelTab } from './nutrition/LabelTab';
import { DatabaseTab } from './nutrition/DatabaseTab';
import { HistoryTab } from './nutrition/HistoryTab';

type NutritionTab = 'scan' | 'ingredients' | 'label' | 'database' | 'history';

export function NutritionPage() {
  const { t } = useSettings();
  const { config } = useConfig();
  const { data } = useData();
  const [tab, setTab] = useState<NutritionTab>('scan');

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('nutrition.eyebrow')} title={t('nutrition.title')} text={t('nutrition.subtitle')} />

      {!config?.capabilities.ai ? (
        <InfoNote tone="warning" title={t('nutrition.aiNoticeTitle')}>
          {t('nutrition.aiNoticeText')}
        </InfoNote>
      ) : null}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'scan', label: t('nutrition.tabScan'), icon: <Camera className="h-4 w-4" aria-hidden="true" /> },
          { id: 'ingredients', label: t('nutrition.tabIngredients'), icon: <FlaskConical className="h-4 w-4" aria-hidden="true" /> },
          { id: 'label', label: t('nutrition.tabLabel'), icon: <ScanBarcode className="h-4 w-4" aria-hidden="true" /> },
          { id: 'database', label: t('nutrition.tabDatabase'), icon: <PackageSearch className="h-4 w-4" aria-hidden="true" /> },
          { id: 'history', label: t('nutrition.tabHistory'), icon: <History className="h-4 w-4" aria-hidden="true" />, count: data.mealRecords.length },
        ]}
      />

      {tab === 'scan' ? <ScanTab /> : null}
      {tab === 'ingredients' ? <IngredientsTab /> : null}
      {tab === 'label' ? <LabelTab /> : null}
      {tab === 'database' ? <DatabaseTab /> : null}
      {tab === 'history' ? <HistoryTab /> : null}

      <div className="flex items-start gap-2 rounded-xl border border-ink-100 bg-white px-4 py-3 text-xs leading-relaxed text-ink-500">
        <UtensilsCrossed className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
        <span>{t('common.medicalDisclaimer')} {t('diet.planDisclaimer')}</span>
      </div>
    </div>
  );
}
