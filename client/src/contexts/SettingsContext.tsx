import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Language } from '../types';
import { translate, type TranslationKey } from '../i18n';

type FontSize = 'normal' | 'large' | 'xlarge';

interface StoredSettings {
  fontSize: FontSize;
  highContrast: boolean;
  reduceMotion: boolean;
  language: Language;
}

interface SettingsContextValue extends StoredSettings {
  setFontSize: (value: FontSize) => void;
  setHighContrast: (value: boolean) => void;
  setReduceMotion: (value: boolean) => void;
  setLanguage: (value: Language) => void;
  t: (key: TranslationKey, values?: Record<string, string | number>) => string;
}

const STORAGE_KEY = 'svasthya.settings';

const DEFAULTS: StoredSettings = {
  fontSize: 'normal',
  highContrast: false,
  reduceMotion: false,
  language: 'en',
};

function readSettings(): StoredSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<StoredSettings>;
    const fontSize: FontSize =
      parsed.fontSize === 'large' || parsed.fontSize === 'xlarge' ? parsed.fontSize : 'normal';
    const language: Language =
      parsed.language === 'hi' || parsed.language === 'kn' ? parsed.language : 'en';
    return {
      fontSize,
      highContrast: Boolean(parsed.highContrast),
      reduceMotion: Boolean(parsed.reduceMotion),
      language,
    };
  } catch {
    return DEFAULTS;
  }
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<StoredSettings>(readSettings);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.fontsize = settings.fontSize;
    root.dataset.contrast = settings.highContrast ? 'high' : 'normal';
    root.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false';
    root.lang = settings.language;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Settings simply will not persist if storage is unavailable.
    }
  }, [settings]);

  useEffect(() => {
    if (!window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!media.matches) return;
    setSettings((current) =>
      current.reduceMotion ? current : { ...current, reduceMotion: true },
    );
  }, []);

  const setFontSize = useCallback((fontSize: FontSize) => {
    setSettings((current) => ({ ...current, fontSize }));
  }, []);
  const setHighContrast = useCallback((highContrast: boolean) => {
    setSettings((current) => ({ ...current, highContrast }));
  }, []);
  const setReduceMotion = useCallback((reduceMotion: boolean) => {
    setSettings((current) => ({ ...current, reduceMotion }));
  }, []);
  const setLanguage = useCallback((language: Language) => {
    setSettings((current) => (current.language === language ? current : { ...current, language }));
  }, []);

  const t = useCallback(
    (key: TranslationKey, values?: Record<string, string | number>) =>
      translate(settings.language, key, values),
    [settings.language],
  );

  const value = useMemo<SettingsContextValue>(
    () => ({
      ...settings,
      setFontSize,
      setHighContrast,
      setReduceMotion,
      setLanguage,
      t,
    }),
    [settings, setFontSize, setHighContrast, setReduceMotion, setLanguage, t],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}
