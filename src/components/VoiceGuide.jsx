import { Checkbox, Text } from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';

/** "Voice guide" on/off, shown for moods that have a guided session. */
export function VoiceGuideToggle({ enabled, onChange }) {
  const { t } = useI18n();
  return (
    <Checkbox
      isChecked={enabled}
      onChange={(event) => onChange(event.target.checked)}
      colorScheme="teal"
      color="whiteAlpha.900"
      size="md"
    >
      <Text as="span" fontSize="sm" fontWeight="600">
        {t('guide.toggle')}
      </Text>
    </Checkbox>
  );
}

/** What the guide is saying right now; empty between phrases. */
export function VoiceGuideCaption({ text }) {
  const { t } = useI18n();
  return (
    <Text
      role="status"
      aria-label={t('guide.captions')}
      minH={{ base: '4.5em', md: '3.5em' }}
      maxW="560px"
      mx="auto"
      py={4}
      px={2}
      fontSize={{ base: 'md', md: 'lg' }}
      fontStyle="italic"
      color="whiteAlpha.900"
      textAlign="center"
      opacity={text ? 1 : 0}
      transition="opacity 0.8s ease"
    >
      {text}
    </Text>
  );
}
