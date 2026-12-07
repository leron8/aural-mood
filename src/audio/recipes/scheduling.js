import * as Tone from 'tone';

/** Gain floor for exponential ramps (they can't reach 0). */
export const MIN_GAIN = 0.0001;

export const random = (min, max) => min + Math.random() * (max - min);

/**
 * Keep a recipe's events scheduled `lookahead` seconds ahead on the audio
 * clock, topping up every `intervalMs`. `fill(now, until)` schedules whatever
 * is missing up to `until`; it's called right away and then on every tick.
 *
 * Tone keeps only the last 1000 automation events per parameter, so busy
 * recipes (many events per second) need a short lookahead.
 *
 * The returned handle goes in the voice's node list (`track`), so voice
 * teardown, or a swap to a recorded file, stops the scheduler too.
 */
export function startScheduler(voice, { lookahead, intervalMs, fill }) {
  let timer = null;
  let stopped = false;

  const tick = () => {
    if (stopped || voice.disposed) return;
    const now = Tone.now();
    fill(now, now + lookahead);
    timer = setTimeout(tick, intervalMs);
  };
  tick();

  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
    dispose() {},
  };
}
