import type { MealType } from '../types';
import type { TranslationKey } from '../i18n';

export const MEAL_TYPES: Array<{ id: MealType; labelKey: TranslationKey; defaultTime: string }> = [
  { id: 'breakfast', labelKey: 'meal.breakfast', defaultTime: '08:00' },
  { id: 'mid_morning', labelKey: 'meal.midMorning', defaultTime: '11:00' },
  { id: 'lunch', labelKey: 'meal.lunch', defaultTime: '13:00' },
  { id: 'evening_snack', labelKey: 'meal.eveningSnack', defaultTime: '17:00' },
  { id: 'dinner', labelKey: 'meal.dinner', defaultTime: '20:00' },
];

export function mealLabelKey(mealType: MealType): TranslationKey {
  return MEAL_TYPES.find((entry) => entry.id === mealType)?.labelKey ?? 'meal.lunch';
}

export function defaultMealType(date = new Date()): MealType {
  const hour = date.getHours();
  if (hour < 10) return 'breakfast';
  if (hour < 12) return 'mid_morning';
  if (hour < 15) return 'lunch';
  if (hour < 18) return 'evening_snack';
  return 'dinner';
}
