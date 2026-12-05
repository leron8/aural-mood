import { Box, Button, CloseButton, Flex, HStack, Text, VStack } from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';

const EMOJIS = ['😣', '😕', '😐', '🙂', '😌'];

function thanksMessage(t, before, after) {
  if (after > before) return t('checkin.thanksBetter', { from: EMOJIS[before - 1], to: EMOJIS[after - 1] });
  if (after === before) return t('checkin.thanksSame');
  return t('checkin.thanksWorse');
}

export default function MoodCheckin({ prompt, onAnswer, onDismiss }) {
  const { t } = useI18n();
  if (!prompt) return null;
  const question = prompt.phase === 'thanks' ? '' : t(`checkin.${prompt.phase}`);

  return (
    <Box
      width="100%"
      borderRadius="2xl"
      bg="rgba(8, 16, 28, 0.55)"
      border="1px solid"
      borderColor="whiteAlpha.300"
      px={4}
      py={3}
      role="region"
      aria-label={t('checkin.region')}
    >
      {prompt.phase === 'thanks' ? (
        <Text fontSize="sm" color="whiteAlpha.900" aria-live="polite">
          {thanksMessage(t, prompt.before, prompt.after)}
        </Text>
      ) : (
        <VStack spacing={2} align="stretch">
          <Flex align="center" justify="space-between">
            <Text fontSize="sm" fontWeight="600" color="whiteAlpha.900">
              {question}
            </Text>
            <CloseButton
              size="sm"
              color="whiteAlpha.700"
              aria-label={t('checkin.skip')}
              onClick={onDismiss}
            />
          </Flex>
          <HStack spacing={1} justify="space-between" role="group" aria-label={question}>
            {EMOJIS.map((emoji, index) => {
              const score = index + 1;
              const label = t(`checkin.score${score}`);
              return (
                <Button
                  key={score}
                  flex={1}
                  // Shrink to fit five per row on small phones; labels wrap.
                  minW={0}
                  px={1}
                  whiteSpace="normal"
                  variant="ghost"
                  height="auto"
                  py={2}
                  flexDirection="column"
                  gap={1}
                  color="white"
                  aria-label={label}
                  onClick={() => onAnswer(score)}
                  _hover={{ bg: 'whiteAlpha.200' }}
                  _active={{ bg: 'whiteAlpha.300' }}
                >
                  <Text fontSize="2xl" lineHeight={1}>
                    {emoji}
                  </Text>
                  <Text fontSize="2xs" fontWeight="normal" color="whiteAlpha.700" lineHeight="short">
                    {label}
                  </Text>
                </Button>
              );
            })}
          </HStack>
        </VStack>
      )}
    </Box>
  );
}
