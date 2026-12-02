import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { firebaseDb } from './firebase';
import { uid } from './utils';
import type {
  ActivityRecord,
  ChatSession,
  DailyPractice,
  HydrationRecord,
  MealPlan,
  MealRecord,
  Reminder,
  ReminderHistory,
  SleepRecord,
  UserProfile,
} from '../types';

export type CollectionName =
  | 'mealRecords'
  | 'mealPlans'
  | 'activityRecords'
  | 'hydrationRecords'
  | 'sleepRecords'
  | 'reminders'
  | 'reminderHistory'
  | 'dailyPractices'
  | 'chatHistory';

export interface CollectionMap {
  mealRecords: MealRecord;
  mealPlans: MealPlan;
  activityRecords: ActivityRecord;
  hydrationRecords: HydrationRecord;
  sleepRecords: SleepRecord;
  reminders: Reminder;
  reminderHistory: ReminderHistory;
  dailyPractices: DailyPractice;
  chatHistory: ChatSession;
}

export const COLLECTION_NAMES: CollectionName[] = [
  'mealRecords',
  'mealPlans',
  'activityRecords',
  'hydrationRecords',
  'sleepRecords',
  'reminders',
  'reminderHistory',
  'dailyPractices',
  'chatHistory',
];

export interface DataRepository {
  mode: 'firebase' | 'local';
  getProfile(): Promise<UserProfile | null>;
  saveProfile(profile: UserProfile): Promise<void>;
  list<K extends CollectionName>(collection: K): Promise<CollectionMap[K][]>;
  add<K extends CollectionName>(collection: K, data: Omit<CollectionMap[K], 'id' | 'userId'>): Promise<CollectionMap[K]>;
  update<K extends CollectionName>(collection: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void>;
  remove(collection: CollectionName, id: string): Promise<void>;
  deleteAll(): Promise<void>;
}

export function createDefaultProfile(uidValue: string, name = '', email = '', language: UserProfile['language'] = 'en'): UserProfile {
  const now = new Date().toISOString();
  return {
    uid: uidValue,
    name,
    email,
    ageRange: '',
    language,
    region: '',
    foodPreference: 'vegetarian',
    allergies: [],
    dislikes: [],
    cuisines: [],
    activityPreferences: [],
    wakeTime: '06:30',
    sleepTime: '22:30',
    reminderPreferences: { browser: false, background: false },
    selectedPractices: [],
    practiceTimes: {},
    dashboardWidgets: ['meals', 'hydration', 'activity', 'sleep', 'reminders', 'practices', 'charts', 'seasonal'],
    onboarded: false,
    createdAt: now,
    updatedAt: now,
  };
}

function localKey(uidValue: string, collection: CollectionName) {
  return `svasthya.data.${uidValue}.${collection}`;
}

function localRead<T>(uidValue: string, collection: CollectionName): T[] {
  try {
    const raw = localStorage.getItem(localKey(uidValue, collection));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function localWrite(uidValue: string, collection: CollectionName, records: unknown[]) {
  try {
    localStorage.setItem(localKey(uidValue, collection), JSON.stringify(records));
  } catch (error) {
    throw new Error('Browser storage is full or unavailable. Export your data and free some space.');
  }
}

export class LocalRepository implements DataRepository {
  mode = 'local' as const;
  private uid: string;

  constructor(uidValue: string) {
    this.uid = uidValue;
  }

  async getProfile(): Promise<UserProfile | null> {
    try {
      const raw = localStorage.getItem(`svasthya.profile.${this.uid}`);
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  }

  async saveProfile(profile: UserProfile): Promise<void> {
    localStorage.setItem(`svasthya.profile.${this.uid}`, JSON.stringify(profile));
  }

  async list<K extends CollectionName>(collection: K): Promise<CollectionMap[K][]> {
    return localRead<CollectionMap[K]>(this.uid, collection).sort((a, b) => {
      const aTime = 'timestamp' in a ? String(a.timestamp) : 'updatedAt' in a ? String(a.updatedAt) : '';
      const bTime = 'timestamp' in b ? String(b.timestamp) : 'updatedAt' in b ? String(b.updatedAt) : '';
      return aTime.localeCompare(bTime);
    });
  }

  async add<K extends CollectionName>(collection: K, data: Omit<CollectionMap[K], 'id' | 'userId'>): Promise<CollectionMap[K]> {
    const records = localRead<CollectionMap[K]>(this.uid, collection);
    const record = { ...data, id: uid(), userId: this.uid } as CollectionMap[K];
    records.push(record);
    localWrite(this.uid, collection, records);
    return record;
  }

  async update<K extends CollectionName>(collection: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void> {
    const records = localRead<CollectionMap[K]>(this.uid, collection);
    const index = records.findIndex((record) => record.id === id);
    if (index === -1) return;
    records[index] = { ...records[index], ...patch, id, userId: this.uid } as CollectionMap[K];
    localWrite(this.uid, collection, records);
  }

  async remove(collection: CollectionName, id: string): Promise<void> {
    const records = localRead<{ id: string }>(this.uid, collection).filter((record) => record.id !== id);
    localWrite(this.uid, collection, records);
  }

  async deleteAll(): Promise<void> {
    for (const collectionName of COLLECTION_NAMES) {
      localStorage.removeItem(localKey(this.uid, collectionName));
    }
    localStorage.removeItem(`svasthya.profile.${this.uid}`);
    localStorage.removeItem(`svasthya.notified.${this.uid}`);
    localStorage.removeItem(`svasthya.push.${this.uid}`);
  }
}

export class FirestoreRepository implements DataRepository {
  mode = 'firebase' as const;
  private uid: string;

  constructor(uidValue: string) {
    if (!firebaseDb) throw new Error('Firebase is not configured.');
    this.uid = uidValue;
  }

  private db() {
    if (!firebaseDb) throw new Error('Firebase is not configured.');
    return firebaseDb;
  }

  async getProfile(): Promise<UserProfile | null> {
    const snapshot = await getDoc(doc(this.db(), 'users', this.uid));
    if (!snapshot.exists()) return null;
    return snapshot.data() as UserProfile;
  }

  async saveProfile(profile: UserProfile): Promise<void> {
    await setDoc(doc(this.db(), 'users', this.uid), { ...profile, updatedAt: new Date().toISOString() }, { merge: true });
  }

  async list<K extends CollectionName>(collectionName: K): Promise<CollectionMap[K][]> {
    const snapshot = await getDocs(query(collection(this.db(), collectionName), where('userId', '==', this.uid)));
    return snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }) as CollectionMap[K]);
  }

  async add<K extends CollectionName>(collectionName: K, data: Omit<CollectionMap[K], 'id' | 'userId'>): Promise<CollectionMap[K]> {
    const payload = { ...data, userId: this.uid };
    const created = await addDoc(collection(this.db(), collectionName), payload);
    return { ...payload, id: created.id } as CollectionMap[K];
  }

  async update<K extends CollectionName>(collectionName: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void> {
    await updateDoc(doc(this.db(), collectionName, id), patch as Record<string, unknown>);
  }

  async remove(collectionName: CollectionName, id: string): Promise<void> {
    await deleteDoc(doc(this.db(), collectionName, id));
  }

  async deleteAll(): Promise<void> {
    for (const collectionName of COLLECTION_NAMES) {
      const snapshot = await getDocs(query(collection(this.db(), collectionName), where('userId', '==', this.uid)));
      if (snapshot.empty) continue;
      for (let index = 0; index < snapshot.docs.length; index += 450) {
        const batch = writeBatch(this.db());
        snapshot.docs.slice(index, index + 450).forEach((entry) => batch.delete(entry.ref));
        await batch.commit();
      }
    }
    await deleteDoc(doc(this.db(), 'users', this.uid));
  }
}

export function createRepository(uidValue: string, mode: 'firebase' | 'local'): DataRepository {
  return mode === 'firebase' ? new FirestoreRepository(uidValue) : new LocalRepository(uidValue);
}
