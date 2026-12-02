import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { differenceInMinutes, format, parseISO, startOfWeek, subDays } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function todayISO(date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}

export function nowTime(): string {
  return format(new Date(), 'HH:mm');
}

export function displayDate(value: string | Date, pattern = 'EEE, d MMM yyyy'): string {
  const date = typeof value === 'string' ? parseISO(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return format(date, pattern);
}

export function displayTime(value: string): string {
  const [hourRaw, minute] = value.split(':');
  const hour = Number(hourRaw);
  if (!Number.isFinite(hour)) return value;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${minute ?? '00'} ${suffix}`;
}

export function formatMinutes(total: number): string {
  const minutes = Math.max(0, Math.round(total));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}

export function sleepDurationMinutes(bedtime: string, wakeTime: string): number {
  const [bh, bm] = bedtime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  if (![bh, bm, wh, wm].every((value) => Number.isFinite(value))) return 0;
  let minutes = wh * 60 + wm - (bh * 60 + bm);
  if (minutes <= 0) minutes += 24 * 60;
  return minutes;
}

export function lastNDays(n: number): string[] {
  const today = new Date();
  return Array.from({ length: n }, (_, index) => todayISO(subDays(today, n - 1 - index)));
}

export function currentWeekDates(): string[] {
  const start = startOfWeek(new Date(), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, index) => todayISO(new Date(start.getTime() + index * 86400000)));
}

export function isSameLocalDay(timestamp: string, date = new Date()): boolean {
  const value = new Date(timestamp);
  return format(value, 'yyyy-MM-dd') === todayISO(date);
}

export function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'S'
  );
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function spokenLang(language: 'en' | 'hi' | 'kn'): string {
  return language === 'hi' ? 'hi-IN' : language === 'kn' ? 'kn-IN' : 'en-IN';
}

export function dayName(index: number, language: 'en' | 'hi' | 'kn' = 'en'): string {
  const names = {
    en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
    kn: ['ಭಾನು', 'ಸೋಮ', 'ಮಂಗಳ', 'ಬುಧ', 'ಗುರು', 'ಶುಕ್ರ', 'ಶನಿ'],
  };
  return names[language][index] ?? names.en[index] ?? '';
}

export function minutesSinceMidnight(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
  return hour * 60 + minute;
}

export function timeUntil(time: string): string {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const target = minutesSinceMidnight(time);
  let diff = target - nowMinutes;
  if (diff < 0) diff += 24 * 60;
  if (diff === 0) return 'now';
  return formatMinutes(diff);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function minutesBetweenTimes(start: string, end: string): number {
  return differenceInMinutes(new Date(`2000-01-01T${end}:00`), new Date(`2000-01-01T${start}:00`));
}

export function normalizeList(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}
