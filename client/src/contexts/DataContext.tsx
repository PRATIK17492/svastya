import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { useSettings } from './SettingsContext';
import {
  COLLECTION_NAMES,
  createDefaultProfile,
  createRepository,
  type CollectionMap,
  type CollectionName,
  type DataRepository,
} from '../lib/repository';
import type { UserProfile } from '../types';

export type DataCollections = { [K in CollectionName]: CollectionMap[K][] };

interface DataContextValue {
  profile: UserProfile | null;
  data: DataCollections;
  loading: boolean;
  error: string | null;
  storageMode: 'firebase' | 'local';
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  addRecord: <K extends CollectionName>(
    collection: K,
    value: Omit<CollectionMap[K], 'id' | 'userId'>,
  ) => Promise<CollectionMap[K]>;
  updateRecord: <K extends CollectionName>(
    collection: K,
    id: string,
    patch: Partial<CollectionMap[K]>,
  ) => Promise<void>;
  removeRecord: (collection: CollectionName, id: string) => Promise<void>;
  deleteAllData: () => Promise<void>;
  reloadCollections: () => Promise<void>;
}

function emptyCollections(): DataCollections {
  return COLLECTION_NAMES.reduce((accumulator, name) => {
    accumulator[name] = [] as never;
    return accumulator;
  }, {} as DataCollections);
}

function normalizeProfile(raw: UserProfile, fallback: UserProfile): UserProfile {
  return {
    ...fallback,
    ...raw,
    reminderPreferences: {
      ...fallback.reminderPreferences,
      ...(raw.reminderPreferences ?? {}),
    },
    dashboardWidgets:
      Array.isArray(raw.dashboardWidgets) && raw.dashboardWidgets.length > 0
        ? raw.dashboardWidgets
        : fallback.dashboardWidgets,
    allergies: Array.isArray(raw.allergies) ? raw.allergies : [],
    dislikes: Array.isArray(raw.dislikes) ? raw.dislikes : [],
    cuisines: Array.isArray(raw.cuisines) ? raw.cuisines : [],
    activityPreferences: Array.isArray(raw.activityPreferences) ? raw.activityPreferences : [],
    selectedPractices: Array.isArray(raw.selectedPractices) ? raw.selectedPractices : [],
    practiceTimes: raw.practiceTimes ?? {},
    language: raw.language === 'hi' || raw.language === 'kn' ? raw.language : 'en',
  };
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { language, setLanguage } = useSettings();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [data, setData] = useState<DataCollections>(() => emptyCollections());
  const [loadedUid, setLoadedUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const repositoryRef = useRef<DataRepository | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const uid = user?.uid ?? null;
  // Treat a session as loading until its data has actually been read. Deriving
  // this (instead of setting a boolean in an effect) prevents route guards from
  // redirecting an already-onboarded user on a full page load.
  const loading = Boolean(uid) && loadedUid !== uid;

  useEffect(() => {
    let cancelled = false;
    if (!user || !uid) {
      repositoryRef.current = null;
      setProfile(null);
      setData(emptyCollections());
      setError(null);
      setLoadedUid(null);
      return;
    }

    const load = async () => {
      setLoadedUid(null);
      setError(null);
      try {
        const repository = createRepository(uid, user.isGuest ? 'local' : 'firebase');
        repositoryRef.current = repository;
        const fallback = createDefaultProfile(
          uid,
          user.name,
          user.email,
          language,
        );
        const stored = await repository.getProfile();
        const resolved = stored ? normalizeProfile(stored, fallback) : fallback;
        if (!stored) await repository.saveProfile(resolved);

        const results = await Promise.all(
          COLLECTION_NAMES.map(async (collectionName) => {
            try {
              return [collectionName, await repository.list(collectionName)] as const;
            } catch {
              return [collectionName, []] as const;
            }
          }),
        );

        if (cancelled) return;
        const collections = emptyCollections();
        for (const [collectionName, records] of results) {
          collections[collectionName] = records as never;
        }
        setProfile(resolved);
        setData(collections);
        setLanguage(resolved.language);
      } catch (loadError) {
        if (cancelled) return;
        setProfile(null);
        setData(emptyCollections());
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Your saved data could not be loaded. Please try again.',
        );
      } finally {
        if (!cancelled) setLoadedUid(uid);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
    // Language only seeds a brand-new profile; existing profiles keep their own choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, user?.isGuest]);

  // Keep the saved profile language in sync when the user changes it in settings.
  useEffect(() => {
    if (!profile || loading || profile.language === language) return;
    const repository = repositoryRef.current;
    const next = { ...profile, language, updatedAt: new Date().toISOString() };
    setProfile(next);
    if (repository) {
      repository.saveProfile(next).catch(() => {
        // The language still applies locally; persistence can be retried on save.
      });
    }
  }, [language, profile, loading]);

  const updateProfile = useCallback(async (patch: Partial<UserProfile>) => {
    const repository = repositoryRef.current;
    if (!repository) throw new Error('Your session is not ready yet.');
    setProfile((current) => {
      const base = current;
      if (!base) return current;
      const next: UserProfile = {
        ...base,
        ...patch,
        reminderPreferences: {
          ...base.reminderPreferences,
          ...(patch.reminderPreferences ?? {}),
        },
        updatedAt: new Date().toISOString(),
      };
      repository.saveProfile(next).catch((saveError) => {
        setError(
          saveError instanceof Error ? saveError.message : 'The profile could not be saved.',
        );
      });
      return next;
    });
  }, []);

  const addRecord = useCallback(
    async <K extends CollectionName>(
      collection: K,
      value: Omit<CollectionMap[K], 'id' | 'userId'>,
    ): Promise<CollectionMap[K]> => {
      const repository = repositoryRef.current;
      if (!repository) throw new Error('Your session is not ready yet.');
      const created = await repository.add(collection, value);
      if (mountedRef.current) {
        setData((current) => ({
          ...current,
          [collection]: [...current[collection], created],
        }));
      }
      return created;
    },
    [],
  );

  const updateRecord = useCallback(
    async <K extends CollectionName>(
      collection: K,
      id: string,
      patch: Partial<CollectionMap[K]>,
    ): Promise<void> => {
      const repository = repositoryRef.current;
      if (!repository) throw new Error('Your session is not ready yet.');
      await repository.update(collection, id, patch);
      if (mountedRef.current) {
        setData((current) => ({
          ...current,
          [collection]: current[collection].map((record) =>
            record.id === id ? ({ ...record, ...patch, id } as CollectionMap[K]) : record,
          ),
        }));
      }
    },
    [],
  );

  const removeRecord = useCallback(async (collection: CollectionName, id: string) => {
    const repository = repositoryRef.current;
    if (!repository) throw new Error('Your session is not ready yet.');
    await repository.remove(collection, id);
    if (mountedRef.current) {
      setData((current) => ({
        ...current,
        [collection]: (current[collection] as Array<{ id: string }>).filter(
          (record) => record.id !== id,
        ) as never,
      }));
    }
  }, []);

  const reloadCollections = useCallback(async () => {
    const repository = repositoryRef.current;
    if (!repository) return;
    const results = await Promise.all(
      COLLECTION_NAMES.map(async (collectionName) => {
        try {
          return [collectionName, await repository.list(collectionName)] as const;
        } catch {
          return [collectionName, []] as const;
        }
      }),
    );
    const collections = emptyCollections();
    for (const [collectionName, records] of results) {
      collections[collectionName] = records as never;
    }
    if (mountedRef.current) setData(collections);
  }, []);

  const deleteAllData = useCallback(async () => {
    const repository = repositoryRef.current;
    if (!repository) throw new Error('Your session is not ready yet.');
    await repository.deleteAll();
    if (mountedRef.current) {
      setData(emptyCollections());
      setProfile(null);
    }
  }, []);

  const value = useMemo<DataContextValue>(
    () => ({
      profile,
      data,
      loading,
      error,
      storageMode: user?.isGuest ? 'local' : 'firebase',
      updateProfile,
      addRecord,
      updateRecord,
      removeRecord,
      deleteAllData,
      reloadCollections,
    }),
    [
      profile,
      data,
      loading,
      error,
      user?.isGuest,
      updateProfile,
      addRecord,
      updateRecord,
      removeRecord,
      deleteAllData,
      reloadCollections,
    ],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData must be used inside DataProvider');
  return context;
}
