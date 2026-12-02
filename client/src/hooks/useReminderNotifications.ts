import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { Reminder } from '../types';
import { isReminderActiveOn } from '../lib/reminders';
import { useSettings } from '../contexts/SettingsContext';

const PRUNE_DAYS = 4;

function readNotified(uid: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(`svasthya.notified.${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Checks reminders while the app is open. This is intentionally separate from
 * Web Push: in-page notifications work without VAPID keys, but only while a tab
 * is open. The same scheduled time is never announced twice.
 */
export function useReminderNotifications(reminders: Reminder[], uid: string | undefined) {
  const { t } = useSettings();
  const notifiedRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!uid) return;
    notifiedRef.current = readNotified(uid);
  }, [uid]);

  useEffect(() => {
    if (!uid || reminders.length === 0) return;

    const check = () => {
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const nowMs = Date.now();
      let changed = false;

      for (const reminder of reminders) {
        if (!reminder.enabled || !reminder.times.includes(time)) continue;
        if (!isReminderActiveOn(reminder, now)) continue;
        const key = `${reminder.id}:${now.toISOString().slice(0, 10)}:${time}`;
        if (notifiedRef.current[key]) continue;
        notifiedRef.current[key] = nowMs;
        changed = true;

        toast(reminder.title, {
          description: reminder.description || t('reminders.notificationBody'),
          duration: 12_000,
          action: {
            label: t('nav.reminders'),
            onClick: () => {
              window.location.assign('/reminders');
            },
          },
        });

        if (reminder.notification.browser && 'Notification' in window && Notification.permission === 'granted') {
          try {
            const notification = new Notification(reminder.title, {
              body: reminder.description || t('reminders.notificationBody'),
              icon: '/logo.svg',
              tag: key,
            });
            notification.onclick = () => {
              window.focus();
              window.location.assign('/reminders');
              notification.close();
            };
          } catch {
            // Some browsers only allow notifications from a service worker.
          }
        }
      }

      if (changed) {
        const cutoff = nowMs - PRUNE_DAYS * 86_400_000;
        for (const [key, timestamp] of Object.entries(notifiedRef.current)) {
          if (timestamp < cutoff) delete notifiedRef.current[key];
        }
        try {
          localStorage.setItem(`svasthya.notified.${uid}`, JSON.stringify(notifiedRef.current));
        } catch {
          // Keep the in-memory copy for this session.
        }
      }
    };

    check();
    const timer = window.setInterval(check, 20_000);
    return () => window.clearInterval(timer);
  }, [reminders, uid, t]);
}
