import { useMemo } from 'react';
import { useI18n } from '../i18n/context.js';

/** The same mood data with label/description in the current language (keys stay in English). */
export default function useLocalizedMoods(moods) {
  const { t } = useI18n();
  return useMemo(
    () =>
      Object.fromEntries(
        Object.entries(moods).map(([key, data]) => [
          key,
          { ...data, label: t(`moods.${key}.label`), description: t(`moods.${key}.description`) },
        ])
      ),
    [moods, t]
  );
}
