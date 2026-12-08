import { useEffect, useRef, useState } from 'react';
import { Box, Text, VStack } from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';

const SMALL = 0.55;
const SOON_SECONDS = 5; // near the end of a rest, announce the next breath
// Smooth start and end of each breath, like the wind's swell.
const ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;

// Guided breaths are bright; get-ready and rest are dimmer, at rest size.
const OPACITY = { in: 0.85, out: 0.85, ready: 0.45, rest: 0.45 };

function labelFor(phase, count) {
  if (phase === 'in') return { title: 'breath.in' };
  if (phase === 'out') return { title: 'breath.out' };
  if (phase === 'ready') return { title: 'breath.ready', hint: 'breath.readyHint' };
  // rest
  return count <= SOON_SECONDS
    ? { title: 'breath.soon', hint: 'breath.restHint' }
    : { title: 'breath.rest', hint: 'breath.restHint' };
}

/**
 * A circle that grows while you breathe in and shrinks while you breathe
 * out, following the wind (the engine reports where the wind is in its
 * rhythm). It opens with a get-ready countdown and pauses now and then for
 * normal breathing. Runs on requestAnimationFrame and writes the size
 * straight to the DOM; React only re-renders when the text changes.
 */
export default function BreathingPacer({ getBreath, color }) {
  const { t } = useI18n();
  const circleRef = useRef(null);
  const [state, setState] = useState(null); // { phase, count }

  useEffect(() => {
    let frame;
    let lastKey = '';
    const tick = () => {
      const breath = getBreath();
      if (breath) {
        const eased = ease(Math.min(1, Math.max(0, breath.progress)));
        let size = SMALL;
        if (breath.phase === 'in') size = SMALL + (1 - SMALL) * eased;
        if (breath.phase === 'out') size = 1 - (1 - SMALL) * eased;
        const circle = circleRef.current;
        if (circle) {
          circle.style.transform = `scale(${size})`;
          circle.style.opacity = OPACITY[breath.phase];
        }
        const count = Math.max(1, Math.ceil(breath.seconds * (1 - breath.progress)));
        const key = `${breath.phase}${count}`;
        if (key !== lastKey) {
          lastKey = key;
          setState({ phase: breath.phase, count });
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [getBreath]);

  const label = state && labelFor(state.phase, state.count);

  return (
    <VStack spacing={3} py={4} role="group" aria-label={t('breath.label')}>
      <Box position="relative" boxSize={{ base: '150px', md: '180px' }}>
        {/* Ring: the size to breathe up to. */}
        <Box position="absolute" inset={0} borderRadius="full" border="2px solid" borderColor="whiteAlpha.500" />
        <Box
          ref={circleRef}
          position="absolute"
          inset={0}
          borderRadius="full"
          bg={color}
          border="3px solid"
          borderColor="whiteAlpha.700"
          boxShadow={`0 0 50px 8px ${color}`}
          opacity={OPACITY.ready}
          transform={`scale(${SMALL})`}
          transition="opacity 1s ease"
          willChange="transform"
        />
        {/* The countdown stays the same size while the circle breathes. */}
        <Text
          position="absolute"
          inset={0}
          display="flex"
          alignItems="center"
          justifyContent="center"
          fontSize={{ base: '5xl', md: '6xl' }}
          fontWeight="700"
          color="white"
          textShadow="0 2px 10px rgba(0,0,0,0.6)"
          sx={{ fontVariantNumeric: 'tabular-nums' }}
          aria-hidden="true"
        >
          {state?.count ?? ''}
        </Text>
      </Box>
      <Text fontSize={{ base: '2xl', md: '3xl' }} fontWeight="700" color="white" minH="1.4em" textAlign="center">
        {label ? t(label.title) : ''}
      </Text>
      <Text fontSize={{ base: 'sm', md: 'md' }} color="whiteAlpha.800" minH="1.5em" textAlign="center" maxW="420px">
        {label?.hint ? t(label.hint) : ''}
      </Text>
    </VStack>
  );
}
