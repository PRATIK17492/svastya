import type { MealType } from '../types';
import { useSettings } from '../contexts/SettingsContext';
import { MEAL_TYPES } from '../lib/meals';
import { Select } from './ui';

export function MealTypeSelect({
  value,
  onChange,
  label,
  className,
}: {
  value: MealType;
  onChange: (value: MealType) => void;
  label?: string;
  className?: string;
}) {
  const { t } = useSettings();
  return (
    <Select
      label={label ?? t('nutrition.mealType')}
      value={value}
      onChange={(event) => onChange(event.target.value as MealType)}
      fieldClassName={className}
    >
      {MEAL_TYPES.map((entry) => (
        <option key={entry.id} value={entry.id}>{t(entry.labelKey)}</option>
      ))}
    </Select>
  );
}
