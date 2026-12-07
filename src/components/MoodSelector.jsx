import { Box, Button, Flex, Text, VStack, chakra, shouldForwardProp } from '@chakra-ui/react';
import { AnimatePresence, isValidMotionProp, motion } from 'framer-motion';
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

// A Chakra box that also takes framer-motion props (animate, exit...).
const MotionBox = chakra(motion.div, {
  shouldForwardProp: (prop) => isValidMotionProp(prop) || shouldForwardProp(prop),
});

const EASE = [0.4, 0, 0.2, 1];
const FADE_SECONDS = 0.45;
// Having an onUpdate listener makes framer-motion animate opacity itself
// instead of handing it to the browser (WAAPI). With WAAPI, the inline
// opacity stays at its starting 0 during the fade and showed through for one
// frame when the fade-in finished: a visible blink.
const RUN_IN_JS = () => {};

/**
 * The prompt and the mood buttons. While `focused` (a mood is playing) the
 * whole block fades and folds away, since the player below already shows the
 * mood; when focus ends it unfolds again.
 */
export default function MoodSelector({ moods, selectedMood, onSelect, focused = false }) {
  const { t } = useI18n();

  return (
    <AnimatePresence initial={false}>
      {!focused && (
        <MotionBox
          key="mood-selector"
          maxW="916px"
          // Folding needs overflow hidden; widen by the inner padding so the
          // buttons' shadows aren't clipped and the row stays where it was.
          width="calc(100% + 16px)"
          mx={-2}
          zIndex={2}
          overflow="hidden"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: FADE_SECONDS, ease: EASE }}
          onUpdate={RUN_IN_JS}
        >
          {/* Spacing lives inside the folding box, so nothing is left behind when it closes. */}
          <VStack spacing={4} align="stretch" pt={4} pb={3} px={2}>
            <Text fontSize={['lg', 'xl']} fontWeight="600" color="whiteAlpha.800" textAlign="center">
              {t('app.tagline')}
            </Text>
            {/* Fixed-width cards in a centred, wrapping row: 3 per row on mobile, 5 on desktop. */}
            <Flex wrap="wrap" justify="center" gap={3}>
              {Object.entries(moods).map(([key, mood]) => {
                const isSelected = selectedMood === key;
                return (
                  <Box
                    key={key}
                    flex={{ base: '0 0 calc((100% - 24px) / 3)', md: '0 0 calc((100% - 48px) / 5)' }}
                  >
                    <Button
                      onClick={() => onSelect(key)}
                      aria-pressed={isSelected}
                      width="100%"
                      borderRadius="2xl"
                      // Labels vary a lot in length across languages: stack on mobile and let text wrap.
                      height="auto"
                      minW={0}
                      py={{ base: 3, md: 6 }}
                      px={{ base: 2, md: 4 }}
                      flexDirection={{ base: 'column', md: 'row' }}
                      whiteSpace="normal"
                      // Inactive: dark frosted glass so it reads on bright photos and dark gradients alike.
                      bg={isSelected ? mood.color : 'rgba(8, 16, 28, 0.45)'}
                      backdropFilter="blur(10px)"
                      color="white"
                      textShadow={isSelected ? undefined : '0 1px 2px rgba(0,0,0,0.5)'}
                      boxShadow={isSelected ? 'lg' : 'md'}
                      border={isSelected ? '2px' : '1px'}
                      borderColor={isSelected ? adjustBrightness(mood.color, 30) : 'whiteAlpha.500'}
                      _hover={{
                        bg: isSelected ? adjustBrightness(mood.color, -20) : 'rgba(8, 16, 28, 0.6)',
                        borderColor: isSelected ? undefined : 'whiteAlpha.700',
                      }}
                      _active={{ bg: isSelected ? adjustBrightness(mood.color, -30) : 'rgba(8, 16, 28, 0.7)' }}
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
                  </Box>
                );
              })}
            </Flex>
          </VStack>
        </MotionBox>
      )}
    </AnimatePresence>
  );
}
