import { Globe2 } from 'lucide-react';
import { useSettings } from '../contexts/SettingsContext';
import { LANGUAGE_LABELS } from '../i18n';
import type { Language } from '../types';
import { cn } from '../lib/utils';

export function LanguageSelect({ className, onChange }: { className?: string; onChange?: (language: Language) => void }) {
  const { language, setLanguage, t } = useSettings();
  return (
    <label className={cn('relative inline-flex items-center', className)}>
      <span className="sr-only">{t('common.language')}</span>
      <Globe2 className="pointer-events-none absolute left-2.5 h-4 w-4 text-ink-500" aria-hidden="true" />
      <select
        value={language}
        onChange={(event) => {
          const value = event.target.value as Language;
          setLanguage(value);
          onChange?.(value);
        }}
        className="min-h-9 appearance-none rounded-lg border border-ink-200 bg-white py-1.5 pl-8 pr-7 text-sm font-semibold text-ink-700 shadow-sm hover:border-ink-300 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200"
      >
        {(Object.keys(LANGUAGE_LABELS) as Language[]).map((code) => (
          <option key={code} value={code}>
            {LANGUAGE_LABELS[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
