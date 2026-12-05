import { Select } from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';
import { LANGUAGES } from '../i18n/i18n.js';

export default function LanguageSelector() {
  const { t, language, setLanguage } = useI18n();

  return (
    <Select
      size="sm"
      width="auto"
      mx="auto"
      borderRadius="full"
      bg="blackAlpha.400"
      borderColor="whiteAlpha.400"
      color="whiteAlpha.900"
      aria-label={t('language.label')}
      value={language}
      onChange={(event) => setLanguage(event.target.value)}
      sx={{ '> option': { background: '#06121f', color: 'white' } }}
    >
      {Object.entries(LANGUAGES).map(([code, { name }]) => (
        <option key={code} value={code} lang={code}>
          {name}
        </option>
      ))}
    </Select>
  );
}
