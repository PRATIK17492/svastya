import { apiFetch } from './api';
import type { PushSyncResponse, Reminder } from '../types';

export interface PushReminderSchedule {
  id: string;
  title: string;
  body: string;
  time: string;
  days: number[] | null;
  startDate: string | null;
  endDate: string | null;
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function subscriptionStorageKey(uid: string): string {
  return `svasthya.push.${uid}`;
}

export function isBackgroundPushMarked(uid: string): boolean {
  try {
    return localStorage.getItem(subscriptionStorageKey(uid)) === 'enabled';
  } catch {
    return false;
  }
}

export function markBackgroundPush(uid: string, enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(subscriptionStorageKey(uid), 'enabled');
    else localStorage.removeItem(subscriptionStorageKey(uid));
  } catch {
    // The subscription still works for this session if storage is unavailable.
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let index = 0; index < rawData.length; index += 1) {
    output[index] = rawData.charCodeAt(index);
  }
  return output;
}

async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service workers are not available in this browser.');
  }
  return navigator.serviceWorker.ready;
}

export async function getExistingPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const registration = await serviceWorkerRegistration();
    return registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!('Notification' in window)) {
    throw new Error('Notifications are not supported in this browser.');
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.requestPermission();
}

export async function subscribeToPush(publicKey: string): Promise<PushSubscription> {
  if (!pushSupported()) {
    throw new Error('Web Push or service workers are not supported in this browser.');
  }
  if (!window.isSecureContext) {
    throw new Error('Background reminders require HTTPS (or localhost) in this browser.');
  }
  const permission = await requestNotificationPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  const registration = await serviceWorkerRegistration();
  const existing = await registration.pushManager.getSubscription();
  if (existing) return existing;

  try {
    return await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? `This browser could not create a push subscription: ${error.message}`
        : 'This browser could not create a push subscription.',
    );
  }
}

export async function removePushSubscription(): Promise<void> {
  const subscription = await getExistingPushSubscription();
  if (!subscription) return;
  try {
    await subscription.unsubscribe();
  } catch {
    // The subscription may already be invalid; the server record is removed separately.
  }
}

export function scheduleFromReminders(reminders: Reminder[]): PushReminderSchedule[] {
  const schedule: PushReminderSchedule[] = [];
  for (const reminder of reminders) {
    if (!reminder.enabled) continue;
    let days: number[] | null = null;
    if (reminder.repeat === 'weekdays') days = [1, 2, 3, 4, 5];
    else if (reminder.repeat === 'weekly' || reminder.repeat === 'custom') days = reminder.days;
    else if (reminder.repeat === 'once') {
      const weekday = new Date(`${reminder.startDate}T12:00:00`).getDay();
      days = Number.isFinite(weekday) ? [weekday] : null;
    }

    reminder.times.forEach((time, index) => {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
      schedule.push({
        id: `${reminder.id}:${index}`,
        title: reminder.title,
        body: reminder.description,
        time,
        days,
        startDate: reminder.startDate || null,
        endDate: reminder.repeat === 'once' ? reminder.startDate : reminder.endDate,
      });
    });
  }
  return schedule;
}

export async function syncPushSchedule(reminders: Reminder[]): Promise<PushSyncResponse> {
  const subscription = await getExistingPushSubscription();
  if (!subscription) {
    throw new Error('This browser is not subscribed to background reminders yet.');
  }
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) {
    throw new Error('The browser push subscription is incomplete. Please disable and re-enable background reminders.');
  }

  return apiFetch<PushSyncResponse>('/push/sync', {
    method: 'POST',
    body: {
      subscription: {
        endpoint: json.endpoint,
        keys: { p256dh, auth },
      },
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      enabled: true,
      reminders: scheduleFromReminders(reminders),
    },
  });
}

export async function unsubscribePushSchedule(endpoint: string): Promise<void> {
  await apiFetch<{ removed: boolean }>('/push/unsubscribe', {
    method: 'POST',
    body: { endpoint },
  });
}

export async function sendTestPush(endpoint: string): Promise<void> {
  await apiFetch<{ sent: boolean }>('/push/test', {
    method: 'POST',
    body: { endpoint },
  });
}
