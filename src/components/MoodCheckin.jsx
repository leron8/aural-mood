import { Box, Button, CloseButton, Flex, HStack, Text, VStack } from '@chakra-ui/react';

const SCALE = [
  { score: 1, emoji: '😣', label: 'Very bad' },
  { score: 2, emoji: '😕', label: 'Bad' },
  { score: 3, emoji: '😐', label: 'Okay' },
  { score: 4, emoji: '🙂', label: 'Good' },
  { score: 5, emoji: '😌', label: 'Great' },
];

const QUESTIONS = {
  before: 'How do you feel right now?',
  after: 'And how do you feel now?',
};

function thanksMessage(before, after) {
  if (after > before) return `You went from ${SCALE[before - 1].emoji} to ${SCALE[after - 1].emoji}. Glad it helped.`;
  if (after === before) return 'Thanks for checking in. Every session counts.';
  return 'Thanks for being honest. Be gentle with yourself today.';
}

export default function MoodCheckin({ prompt, onAnswer, onDismiss }) {
  if (!prompt) return null;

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
      aria-label="Mood check-in"
    >
      {prompt.phase === 'thanks' ? (
        <Text fontSize="sm" color="whiteAlpha.900" aria-live="polite">
          {thanksMessage(prompt.before, prompt.after)}
        </Text>
      ) : (
        <VStack spacing={2} align="stretch">
          <Flex align="center" justify="space-between">
            <Text fontSize="sm" fontWeight="600" color="whiteAlpha.900">
              {QUESTIONS[prompt.phase]}
            </Text>
            <CloseButton size="sm" color="whiteAlpha.700" aria-label="Skip check-in" onClick={onDismiss} />
          </Flex>
          <HStack spacing={1} justify="space-between" role="group" aria-label={QUESTIONS[prompt.phase]}>
            {SCALE.map(({ score, emoji, label }) => (
              <Button
                key={score}
                flex={1}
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
                <Text fontSize="2xl" lineHeight={1}>{emoji}</Text>
                <Text fontSize="2xs" fontWeight="normal" color="whiteAlpha.700">{label}</Text>
              </Button>
            ))}
          </HStack>
        </VStack>
      )}
    </Box>
  );
}
