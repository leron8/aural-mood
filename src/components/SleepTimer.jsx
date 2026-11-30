import { Button, ButtonGroup, Flex, Text, VStack } from '@chakra-ui/react';

const OPTIONS = [
  { minutes: 0, label: 'Off' },
  { minutes: 15, label: '15m' },
  { minutes: 30, label: '30m' },
  { minutes: 60, label: '60m' },
];

function formatTime(epochMs) {
  return new Date(epochMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function SleepTimer({ minutes, onChange, endsAt }) {
  return (
    <VStack spacing={3} width="100%" align="stretch">
      <Flex align="center" justify="space-between">
        <Text fontSize="sm" fontWeight="600" color="whiteAlpha.800">
          Sleep timer
        </Text>
        <Text fontSize="xs" color="whiteAlpha.600" aria-live="polite">
          {endsAt ? `Fades out at ${formatTime(endsAt)}` : minutes ? 'Starts when you press play' : ''}
        </Text>
      </Flex>
      <ButtonGroup size="sm" isAttached variant="outline" width="100%" role="radiogroup" aria-label="Sleep timer">
        {OPTIONS.map((option) => {
          const selected = option.minutes === minutes;
          return (
            <Button
              key={option.minutes}
              flex={1}
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.minutes)}
              color="white"
              borderColor="whiteAlpha.300"
              bg={selected ? 'teal.400' : 'whiteAlpha.100'}
              _hover={{ bg: selected ? 'teal.500' : 'whiteAlpha.200' }}
              _active={{ bg: selected ? 'teal.600' : 'whiteAlpha.300' }}
            >
              {option.label}
            </Button>
          );
        })}
      </ButtonGroup>
    </VStack>
  );
}
