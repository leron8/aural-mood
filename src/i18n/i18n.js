const STORAGE_KEY = 'auralmood:language';
export const DEFAULT_LANGUAGE = 'en';

// Native names so people can find their language whatever is selected.
export const LANGUAGES = {
  en: { name: 'English' },
  es: { name: 'Español' },
  fr: { name: 'Français' },
  de: { name: 'Deutsch' },
  pt: { name: 'Português' },
  it: { name: 'Italiano' },
  ar: { name: 'العربية', dir: 'rtl' },
  zh: { name: '中文（简体）' },
  ja: { name: '日本語' },
  ko: { name: '한국어' },
  hi: { name: 'हिन्दी' },
  ru: { name: 'Русский' },
};

// Each locale file is a flat { "key": "text" } map. Missing keys fall back to English.
const messages = Object.fromEntries(
  Object.entries(import.meta.glob('./locales/*.json', { eager: true, import: 'default' })).map(
    ([path, strings]) => [path.match(/([\w-]+)\.json$/)[1], strings]
  )
);

/**
 * Saved choice first, then the browser's preferred languages in order
 * (matching "es-MX" to "es"), then English.
 */
export function detectLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && LANGUAGES[saved]) return saved;
  } catch {
    // localStorage can be blocked (private mode, embedded webviews).
  }
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of preferred) {
    const base = tag?.toLowerCase().split('-')[0];
    if (base && LANGUAGES[base]) return base;
  }
  return DEFAULT_LANGUAGE;
}

export function saveLanguage(code) {
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Not persisted; the choice still applies for this visit.
  }
}

/** t('key', { name: 'value' }) replaces {name} placeholders. */
export function translator(language) {
  const strings = messages[language] ?? {};
  const fallback = messages[DEFAULT_LANGUAGE];
  return (key, vars) => {
    const text = strings[key] ?? fallback[key] ?? key;
    return vars ? text.replace(/\{(\w+)\}/g, (match, name) => vars[name] ?? match) : text;
  };
}
