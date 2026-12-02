import type { Reminder } from '../types';
import { todayISO } from './utils';

export function isReminderActiveOn(reminder: Reminder, date: Date): boolean {
  const iso = todayISO(date);
  if (reminder.startDate && iso < reminder.startDate) return false;
  if (reminder.endDate && iso > reminder.endDate) return false;
  const day = date.getDay();
  if (reminder.repeat === 'once') return iso === reminder.startDate;
  if (reminder.repeat === 'daily') return true;
  if (reminder.repeat === 'weekdays') return day >= 1 && day <= 5;
  if (reminder.repeat === 'weekly' || reminder.repeat === 'custom') {
    return reminder.days.includes(day);
  }
  return true;
}

export interface ReminderOccurrence {
  reminder: Reminder;
  date: string;
  time: string;
  at: Date;
}

export function occurrencesForDate(reminder: Reminder, date: Date): ReminderOccurrence[] {
  if (!reminder.enabled || !isReminderActiveOn(reminder, date)) return [];
  const iso = todayISO(date);
  return reminder.times
    .map((time) => {
      const [hour, minute] = time.split(':').map(Number);
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0);
      return { reminder, date: iso, time, at };
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function nextOccurrence(reminder: Reminder, from = new Date()): ReminderOccurrence | null {
  for (let offset = 0; offset < 15; offset += 1) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
    const occurrences = occurrencesForDate(reminder, date);
    const next = occurrences.find((occurrence) => occurrence.at.getTime() > from.getTime());
    if (next) return next;
  }
  return null;
}

export function upcomingOccurrences(reminders: Reminder[], from = new Date(), limit = 5): ReminderOccurrence[] {
  return reminders
    .map((reminder) => nextOccurrence(reminder, from))
    .filter((occurrence): occurrence is ReminderOccurrence => occurrence !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, limit);
}

export function todaysUpcoming(reminders: Reminder[], now = new Date()): ReminderOccurrence[] {
  return reminders
    .flatMap((reminder) => occurrencesForDate(reminder, now))
    .filter((occurrence) => occurrence.at.getTime() >= now.getTime() - 60_000)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

export function todaysMissed(reminders: Reminder[], historyKeys: Set<string>, now = new Date()): ReminderOccurrence[] {
  return reminders
    .flatMap((reminder) => occurrencesForDate(reminder, now))
    .filter((occurrence) => occurrence.at.getTime() < now.getTime() - 60_000)
    .filter((occurrence) => !historyKeys.has(`${occurrence.reminder.id}:${occurrence.date}:${occurrence.time}`))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

export function nextTimeLabel(reminder: Reminder): string {
  const occurrence = nextOccurrence(reminder);
  if (!occurrence) return '';
  return `${occurrence.date} ${occurrence.time}`;
}

export function reminderDaysForRepeat(
  repeat: Reminder['repeat'],
  days: number[],
): number[] {
  if (repeat === 'daily') return [0, 1, 2, 3, 4, 5, 6];
  if (repeat === 'weekdays') return [1, 2, 3, 4, 5];
  if (repeat === 'weekly' || repeat === 'custom') return days;
  return [];
}
