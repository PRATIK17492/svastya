import { useSettings } from '../contexts/SettingsContext';
import { useApiResource } from '../lib/hooks';
import type {
  DinacharyaResponse,
  PracticesResponse,
  RitucharyaResponse,
  SeasonalResponse,
} from '../types';

export function useDinacharya() {
  const { language } = useSettings();
  return useApiResource<DinacharyaResponse>(`/wellness/dinacharya?lang=${language}`);
}

export function usePractices() {
  const { language } = useSettings();
  return useApiResource<PracticesResponse>(`/wellness/practices?lang=${language}`);
}

export function useRitucharya(season?: string) {
  const { language } = useSettings();
  const query = season ? `&season=${encodeURIComponent(season)}` : '';
  return useApiResource<RitucharyaResponse>(`/wellness/ritucharya?lang=${language}${query}`);
}

export function useSeasonalAwareness() {
  const { language } = useSettings();
  return useApiResource<SeasonalResponse>(`/wellness/seasonal?lang=${language}`);
}
