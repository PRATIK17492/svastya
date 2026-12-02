import {
  Activity,
  Apple,
  Bell,
  Bike,
  Dumbbell,
  Droplets,
  Footprints,
  Heart,
  Leaf,
  Monitor,
  Moon,
  Pill,
  Repeat,
  Salad,
  Smile,
  Sparkles,
  Sunrise,
  Utensils,
  Wind,
} from 'lucide-react';
import type { ReminderCategory } from '../types';

const ICONS = {
  sunrise: Sunrise,
  smile: Smile,
  droplets: Droplets,
  activity: Activity,
  wind: Wind,
  utensils: Utensils,
  monitor: Monitor,
  moon: Moon,
  sparkles: Sparkles,
  salad: Salad,
  footprints: Footprints,
  heart: Heart,
  leaf: Leaf,
  apple: Apple,
  bike: Bike,
  dumbbell: Dumbbell,
  pill: Pill,
  repeat: Repeat,
  bell: Bell,
} as const;

export function ContentIcon({
  name,
  className = 'h-5 w-5',
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICONS[name as keyof typeof ICONS] ?? Sparkles;
  return <Icon className={className} aria-hidden="true" />;
}

const CATEGORY_ICONS: Record<ReminderCategory, keyof typeof ICONS> = {
  medicine: 'pill',
  water: 'droplets',
  meal: 'utensils',
  exercise: 'dumbbell',
  sleep: 'moon',
  routine: 'repeat',
  seasonal: 'leaf',
  custom: 'bell',
};

export function ReminderIcon({ category, className }: { category: ReminderCategory; className?: string }) {
  return <ContentIcon name={CATEGORY_ICONS[category] ?? 'bell'} className={className} />;
}

const ACTIVITY_ICONS = {
  walking: 'footprints',
  running: 'activity',
  yoga: 'wind',
  exercise: 'dumbbell',
  cycling: 'bike',
  other: 'sparkles',
} as const;

export function ActivityIcon({ type, className }: { type: keyof typeof ACTIVITY_ICONS; className?: string }) {
  return <ContentIcon name={ACTIVITY_ICONS[type] ?? 'activity'} className={className} />;
}
