import { Button, SimpleGrid, Text, VStack } from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';

// Helper function to adjust color brightness
function adjustBrightness(color, amount) {
  // Simple brightness adjustment for hex colors
  const usePound = color[0] === '#';
  const col = usePound ? color.slice(1) : color;

  const num = parseInt(col, 16);
  let r = (num >> 16) + amount;
  let g = (num >> 8 & 0x00FF) + amount;
  let b = (num & 0x0000FF) + amount;

  r = r > 255 ? 255 : r < 0 ? 0 : r;
  g = g > 255 ? 255 : g < 0 ? 0 : g;
  b = b > 255 ? 255 : b < 0 ? 0 : b;

  return (usePound ? '#' : '') + (r << 16 | g << 8 | b).toString(16);
}

export default function MoodSelector({ moods, selectedMood, onSelect }) {
  const { t } = useI18n();
  return (
    <VStack spacing={4} align="stretch" maxW="900px" width="100%" zIndex={2}>
      <Text fontSize={["lg", "xl"]} fontWeight="600" color="whiteAlpha.800" textAlign="center">
        {t('app.tagline')}
      </Text>
      <SimpleGrid columns={{ base: 3, md: 5 }} spacing={3}>
        {Object.entries(moods).map(([key, mood]) => (
          <Button
            key={key}
            onClick={() => onSelect(key)}
            borderRadius="2xl"
            // Labels vary a lot in length across languages: stack on mobile and let text wrap.
            height="auto"
            minW={0}
            py={{ base: 3, md: 6 }}
            px={{ base: 2, md: 4 }}
            flexDirection={{ base: 'column', md: 'row' }}
            whiteSpace="normal"
            // Inactive: dark frosted glass so it reads on bright photos and dark gradients alike.
            bg={selectedMood === key ? mood.color : 'rgba(8, 16, 28, 0.45)'}
            backdropFilter="blur(10px)"
            color="white"
            textShadow={selectedMood === key ? undefined : '0 1px 2px rgba(0,0,0,0.5)'}
            boxShadow={selectedMood === key ? 'lg' : 'md'}
            border={selectedMood === key ? '2px' : '1px'}
            borderColor={selectedMood === key ? adjustBrightness(mood.color, 30) : 'whiteAlpha.500'}
            _hover={{
              bg: selectedMood === key ? adjustBrightness(mood.color, -20) : 'rgba(8, 16, 28, 0.6)',
              borderColor: selectedMood === key ? undefined : 'whiteAlpha.700',
            }}
            _active={{ bg: selectedMood === key ? adjustBrightness(mood.color, -30) : 'rgba(8, 16, 28, 0.7)' }}
            transition="all 0.3s ease"
          >
            <Text fontSize="3xl">{mood.emoji}</Text>
            <Text
              mt={{ base: 1, md: 2 }}
              fontSize={{ base: 'xs', md: 'sm' }}
              fontWeight="600"
              textAlign="center"
              overflowWrap="anywhere"
              hyphens="auto"
            >
              {mood.label}
            </Text>
          </Button>
        ))}
      </SimpleGrid>
    </VStack>
  );
}
