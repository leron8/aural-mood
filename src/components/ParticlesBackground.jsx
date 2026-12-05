import { useEffect, useMemo, useState } from 'react';
import { Box } from '@chakra-ui/react';
import { keyframes } from '@emotion/react';
import Particles, { ParticlesProvider } from '@tsparticles/react';
import { loadSlim } from '@tsparticles/slim';

// ParticlesProvider requires the same init function for the whole app lifetime.
const initEngine = (engine) => loadSlim(engine);

const FADE_MS = 600;

const breathe = keyframes`
  0%, 100% { opacity: 0.7;  transform: scale(1); }
  50%      { opacity: 1;    transform: scale(1.035); }
`;

const DEFAULTS = {
  count: 50,
  speed: 0.5,
  linkDistance: 150,
  linkOpacity: 0.2,
  size: [1, 3],
  opacity: [0.25, 0.7],
  direction: 'none',
  random: false,
};

/**
 * Interconnected dots (tsParticles) drawn over the mood background.
 *
 * Each mood sets its own count, speed and link distance in moods.json
 * (`particles`). The "rhythm" comes from the mood's ambient LFO: the whole
 * field breathes (brightness + slight zoom) once per LFO cycle, so it swells
 * in step with the filter sweep you hear. Twinkle speed scales with it too.
 * When audio is stopped the field keeps drifting but dims and stops breathing.
 */
export default function ParticlesBackground({ mood, moodKey, isPlaying }) {
  // Swapping options reloads the canvas, so fade out, swap, fade back in.
  const [shown, setShown] = useState({ key: moodKey, mood });
  const shownMood = shown.mood;
  const visible = moodKey === shown.key;

  useEffect(() => {
    if (visible) {
      return undefined;
    }
    const timer = setTimeout(() => setShown({ key: moodKey, mood }), FADE_MS);
    return () => clearTimeout(timer);
  }, [visible, moodKey, mood]);

  const lfoRate = shownMood.ambient?.lfo?.rate ?? 0.08;
  const breathSeconds = 1 / lfoRate;
  const reduceMotion = usePrefersReducedMotion();
  const options = useMemo(
    () => buildOptions(shownMood, lfoRate, reduceMotion),
    [shownMood, lfoRate, reduceMotion],
  );

  return (
    <Box
      pointerEvents="none"
      position="fixed"
      inset={0}
      zIndex={1}
      aria-hidden="true"
      opacity={visible ? (isPlaying ? 1 : 0.7) : 0}
      transition={`opacity ${FADE_MS}ms ease`}
    >
      <Box
        position="absolute"
        inset={0}
        animation={reduceMotion ? undefined : `${breathe} ${breathSeconds}s ease-in-out infinite`}
        sx={{ animationPlayState: isPlaying ? 'running' : 'paused' }}
      >
        <ParticlesProvider init={initEngine}>
          <Particles
            id="mood-particles"
            options={options}
            style={{ position: 'absolute', inset: 0 }}
          />
        </ParticlesProvider>
      </Box>
    </Box>
  );
}

function buildOptions(mood, lfoRate, reduceMotion) {
  const p = { ...DEFAULTS, ...mood.particles };
  const color = mood.particleColor || '#ffffff';

  return {
    fullScreen: { enable: false },
    background: { color: 'transparent' },
    detectRetina: true,
    fpsLimit: 60,
    particles: {
      number: { value: p.count, density: { enable: true, width: 1200, height: 800 } },
      paint: { fill: { enable: true, color: { value: color } } },
      shape: { type: 'circle' },
      size: { value: { min: p.size[0], max: p.size[1] } },
      opacity: {
        value: { min: p.opacity[0], max: p.opacity[1] },
        // Twinkle faster for moods whose sound modulates faster.
        animation: { enable: !reduceMotion, speed: lfoRate * 4, sync: false },
      },
      links: {
        enable: true,
        color,
        distance: p.linkDistance,
        opacity: p.linkOpacity,
        width: 1,
      },
      move: {
        enable: !reduceMotion,
        speed: p.speed,
        direction: p.direction,
        random: p.random,
        straight: false,
        outModes: { default: 'out' },
      },
    },
    interactivity: { events: { onHover: { enable: false }, onClick: { enable: false } } },
  };
}

function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) {
      return undefined;
    }
    const onChange = (event) => setReduce(event.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return reduce;
}
