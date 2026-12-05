import { Button, ButtonGroup, Flex, Text, VStack } from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';

const OPTIONS = [0, 15, 30, 60];

function formatTime(epochMs, language) {
  return new Date(epochMs).toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit' });
}

export default function SleepTimer({ minutes, onChange, endsAt }) {
  const { t, language } = useI18n();
  return (
    <VStack spacing={3} width="100%" align="stretch">
      <Flex align="center" justify="space-between">
        <Text fontSize="sm" fontWeight="600" color="whiteAlpha.800">
          {t('sleep.label')}
        </Text>
        <Text fontSize="xs" color="whiteAlpha.600" aria-live="polite">
          {endsAt
            ? t('sleep.fadesAt', { time: formatTime(endsAt, language) })
            : minutes
              ? t('sleep.startsOnPlay')
              : ''}
        </Text>
      </Flex>
      <ButtonGroup size="sm" isAttached variant="outline" width="100%" role="radiogroup" aria-label={t('sleep.label')}>
        {OPTIONS.map((option) => {
          const selected = option === minutes;
          return (
            <Button
              key={option}
              flex={1}
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option)}
              color="white"
              borderColor="whiteAlpha.500"
              bg={selected ? 'teal.400' : 'blackAlpha.400'}
              _hover={{ bg: selected ? 'teal.500' : 'blackAlpha.500' }}
              _active={{ bg: selected ? 'teal.600' : 'blackAlpha.600' }}
            >
              {option ? t('sleep.minutes', { minutes: option }) : t('sleep.off')}
            </Button>
          );
        })}
      </ButtonGroup>
    </VStack>
  );
}
