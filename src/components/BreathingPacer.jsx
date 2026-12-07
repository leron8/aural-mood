import { useEffect, useRef, useState } from 'react';
import { Box, Text, VStack } from '@chakra-ui/react';
import { useI18n } from '../i18n/context.js';

const SMALL = 0.55;
// Smooth start and end of each breath, like the wind's swell.
const ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;

/**
 * A circle that grows while you breathe in and shrinks while you breathe
 * out, following the wind (the engine reports where the wind is in its
 * rhythm). Runs on requestAnimationFrame and writes the size straight to the
 * DOM; React only re-renders when the text changes.
 */
export default function BreathingPacer({ getBreath, color }) {
  const { t } = useI18n();
  const circleRef = useRef(null);
  const [label, setLabel] = useState(null); // { phase, count }

  useEffect(() => {
    let frame;
    let lastKey = '';
    const tick = () => {
      const breath = getBreath();
      if (breath) {
        const eased = ease(Math.min(1, Math.max(0, breath.progress)));
        const size = breath.phase === 'in' ? SMALL + (1 - SMALL) * eased : 1 - (1 - SMALL) * eased;
        if (circleRef.current) circleRef.current.style.transform = `scale(${size})`;
        const count = Math.max(1, Math.ceil(breath.seconds * (1 - breath.progress)));
        const key = `${breath.phase}${count}`;
        if (key !== lastKey) {
          lastKey = key;
          setLabel({ phase: breath.phase, count });
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [getBreath]);

  return (
    <VStack spacing={3} py={4} role="group" aria-label={t('breath.label')}>
      <Box position="relative" boxSize={{ base: '120px', md: '140px' }}>
        {/* Faint ring: the size to breathe up to. */}
        <Box position="absolute" inset={0} borderRadius="full" border="1px solid" borderColor="whiteAlpha.300" />
        <Box
          ref={circleRef}
          position="absolute"
          inset={0}
          borderRadius="full"
          bg={color}
          opacity={0.35}
          boxShadow={`0 0 40px ${color}`}
          transform={`scale(${SMALL})`}
          willChange="transform"
        />
      </Box>
      <Text fontSize="lg" fontWeight="600" color="whiteAlpha.900" minH="1.5em" aria-hidden={!label}>
        {label ? `${t(label.phase === 'in' ? 'breath.in' : 'breath.out')} · ${label.count}` : ''}
      </Text>
    </VStack>
  );
}
