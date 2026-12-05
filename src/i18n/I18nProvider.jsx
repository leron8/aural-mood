import { useEffect, useMemo, useState } from 'react';
import { ChakraProvider, extendTheme } from '@chakra-ui/react';
import { I18nContext } from './context.js';
import { DEFAULT_LANGUAGE, LANGUAGES, detectLanguage, saveLanguage, translator } from './i18n.js';

/**
 * Provides t(), the current language and setLanguage(). Also owns
 * ChakraProvider so the theme direction follows the language (Arabic is RTL).
 */
export default function I18nProvider({ children }) {
  const [language, setLanguageState] = useState(detectLanguage);
  const dir = LANGUAGES[language]?.dir ?? 'ltr';

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  const value = useMemo(
    () => ({
      language,
      dir,
      t: translator(language),
      setLanguage: (code) => {
        const next = LANGUAGES[code] ? code : DEFAULT_LANGUAGE;
        saveLanguage(next);
        setLanguageState(next);
      },
    }),
    [language, dir]
  );

  const theme = useMemo(() => extendTheme({ direction: dir }), [dir]);

  return (
    <I18nContext.Provider value={value}>
      <ChakraProvider theme={theme}>{children}</ChakraProvider>
    </I18nContext.Provider>
  );
}
