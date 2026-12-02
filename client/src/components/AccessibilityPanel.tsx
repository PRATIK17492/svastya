import { useSettings } from '../contexts/SettingsContext';
import { Badge, Card, Toggle } from './ui';
import { cn } from '../lib/utils';

export function AccessibilityPanel({ className }: { className?: string }) {
  const {
    t,
    fontSize,
    setFontSize,
    highContrast,
    setHighContrast,
    reduceMotion,
    setReduceMotion,
  } = useSettings();

  const sizes = [
    { id: 'normal' as const, label: t('a11y.normal') },
    { id: 'large' as const, label: t('a11y.large') },
    { id: 'xlarge' as const, label: t('a11y.xlarge') },
  ];

  return (
    <Card className={cn('p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink-950">{t('a11y.title')}</h3>
          <p className="mt-1 text-sm leading-relaxed text-ink-600">{t('a11y.text')}</p>
        </div>
      </div>

      <div className="mt-5">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-500">{t('a11y.fontSize')}</p>
        <div className="inline-flex rounded-xl border border-ink-200 bg-ink-50 p-1" role="group" aria-label={t('a11y.fontSize')}>
          {sizes.map((size) => (
            <button
              key={size.id}
              type="button"
              aria-pressed={fontSize === size.id}
              onClick={() => setFontSize(size.id)}
              className={cn(
                'min-h-9 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors',
                fontSize === size.id ? 'bg-white text-brand-800 shadow-sm' : 'text-ink-600 hover:text-ink-900',
              )}
            >
              {size.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 divide-y divide-ink-100">
        <Toggle
          checked={highContrast}
          onChange={setHighContrast}
          label={t('a11y.highContrast')}
          description={t('a11y.highContrastDesc')}
        />
        <Toggle
          checked={reduceMotion}
          onChange={setReduceMotion}
          label={t('a11y.reduceMotion')}
          description={t('a11y.reduceMotionDesc')}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Badge tone="brand">{t('a11y.textToSpeech')}</Badge>
        <Badge tone="neutral">{t('a11y.voiceInput')}</Badge>
        <span className="text-xs text-ink-500">{t('a11y.languageHelp')}</span>
      </div>
    </Card>
  );
}
