import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch } from '../lib/api';
import type { AppConfig, PushConfig } from '../types';

interface ConfigContextValue {
  config: AppConfig | null;
  push: PushConfig | null;
  loading: boolean;
  apiReachable: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const ConfigContext = createContext<ConfigContextValue | null>(null);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [push, setPush] = useState<PushConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiReachable, setApiReachable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [configResult, pushResult] = await Promise.allSettled([
      apiFetch<AppConfig>('/config'),
      apiFetch<PushConfig>('/push/config'),
    ]);
    if (configResult.status === 'fulfilled') {
      setConfig(configResult.value);
      setApiReachable(true);
      setError(null);
    } else {
      setConfig(null);
      setApiReachable(false);
      setError(
        configResult.reason instanceof Error
          ? configResult.reason.message
          : 'The Svasthya API is not reachable.',
      );
    }
    setPush(pushResult.status === 'fulfilled' ? pushResult.value : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<ConfigContextValue>(
    () => ({ config, push, loading, apiReachable, error, refresh }),
    [config, push, loading, apiReachable, error, refresh],
  );

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

export function useConfig(): ConfigContextValue {
  const context = useContext(ConfigContext);
  if (!context) throw new Error('useConfig must be used inside ConfigProvider');
  return context;
}
