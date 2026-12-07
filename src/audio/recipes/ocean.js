import * as Tone from 'tone';

/*
 * Synthesized ocean waves. Three layers, mixed into one `level` node:
 *
 *   body:   brown noise -> lowpass (opens on each swell) -> gain -> panner -┐
 *   foam:   white noise -> highpass ("fizz" when a wave breaks) -> gain -> panner -┤-> level
 *   rumble: brown noise -> lowpass 150 Hz (constant low roar) -> gain -----┘
 *
 * Every wave gets a random length, strength and stereo position, so the sound
 * never repeats and has no loop point. Waves are scheduled on the audio clock
 * well ahead of time, so they keep coming even if the browser slows down
 * timers (background tab, screen off).
 *
 * Tunable from moods.json `ambient.ocean` (all optional):
 *   wavePeriod   [min, max] seconds per wave         default [7, 13]
 *   waveStrength [min, max] 0..1 loudness per wave   default [0.45, 1]
 *   brightness   0..1, how far the filter opens      default 0.5
 *   foam         0..1, level of the breaking fizz    default 0.35
 *   rumble       0..1, level of the low roar         default 0.2
 *   width        0..1, how far waves move L/R        default 0.5
 */

const DEFAULTS = {
  wavePeriod: [7, 13],
  waveStrength: [0.45, 1],
  brightness: 0.5,
  foam: 0.35,
  rumble: 0.2,
  width: 0.5,
};

const TROUGH = 0.07; // body level between waves (never fully silent)
const MIN_GAIN = 0.0001; // exponential ramps can't reach 0
const LOOKAHEAD_SECONDS = 60; // how far ahead waves are scheduled
const PUMP_MS = 10000; // how often more waves are scheduled

const random = (min, max) => min + Math.random() * (max - min);

/**
 * Build the ocean into `voice` (see SoundEngine#buildVoice).
 * Returns `{ level, nodes }` like the other ambient builders.
 */
export default function buildOcean(voice, ambient) {
  const cfg = { ...DEFAULTS, ...ambient.ocean };
  const nodes = [];
  const track = (node) => {
    nodes.push(voice.track(node));
    return node;
  };

  const level = track(new Tone.Volume(ambient.volume ?? -14));
  level.connect(voice.fader);

  // Body: the swell of the water.
  const bodyNoise = track(new Tone.Noise('brown'));
  const bodyFilter = track(new Tone.Filter({ type: 'lowpass', frequency: 400, rolloff: -24 }));
  const bodyGain = track(new Tone.Gain(TROUGH));
  const bodyPan = track(new Tone.Panner(0));
  bodyNoise.chain(bodyFilter, bodyGain, bodyPan, level);

  // Foam: the hiss as a wave breaks and washes up.
  const foamNoise = track(new Tone.Noise('white'));
  const foamFilter = track(new Tone.Filter({ type: 'highpass', frequency: 2500, rolloff: -12 }));
  const foamGain = track(new Tone.Gain(MIN_GAIN));
  const foamPan = track(new Tone.Panner(0));
  foamNoise.chain(foamFilter, foamGain, foamPan, level);

  // Rumble: distant surf, steady.
  const rumbleNoise = track(new Tone.Noise('brown'));
  const rumbleFilter = track(new Tone.Filter({ type: 'lowpass', frequency: 150, rolloff: -24 }));
  const rumbleGain = track(new Tone.Gain(cfg.rumble));
  rumbleNoise.chain(rumbleFilter, rumbleGain, level);

  const troughHz = 300;
  const peakHz = 600 + cfg.brightness * 1600;

  /** Schedule one wave starting at `t` (audio-clock seconds). Returns its length. */
  const scheduleWave = (t) => {
    const period = random(...cfg.wavePeriod);
    const strength = random(...cfg.waveStrength);
    const rise = period * random(0.35, 0.5); // build-up before the crest
    const crest = t + rise;
    const end = t + period;

    // Swell: slow build, then the wash drains away; back to trough at `end`.
    bodyGain.gain.setValueAtTime(TROUGH, t);
    bodyGain.gain.exponentialRampToValueAtTime(TROUGH + strength * (1 - TROUGH), crest);
    bodyGain.gain.exponentialRampToValueAtTime(TROUGH, end);

    // The water gets brighter as the wave rises.
    bodyFilter.frequency.setValueAtTime(troughHz, t);
    bodyFilter.frequency.exponentialRampToValueAtTime(troughHz + strength * (peakHz - troughHz), crest);
    bodyFilter.frequency.exponentialRampToValueAtTime(troughHz, end);

    // Foam bursts just after the crest and fizzes out before the next wave.
    const foamPeak = Math.max(MIN_GAIN, cfg.foam * strength);
    const foamStart = crest - 0.3;
    foamGain.gain.setValueAtTime(MIN_GAIN, foamStart);
    foamGain.gain.exponentialRampToValueAtTime(foamPeak, crest + 0.5);
    foamGain.gain.exponentialRampToValueAtTime(MIN_GAIN, crest + 0.5 + (end - crest - 0.5) * 0.85);

    // Each wave lands somewhere a bit different in the stereo field.
    const side = random(-cfg.width, cfg.width);
    bodyPan.pan.linearRampToValueAtTime(side * 0.6, crest);
    foamPan.pan.setValueAtTime(side, foamStart);

    return period;
  };

  let scheduledUntil = Tone.now() + 0.1;
  let timer = null;
  let stopped = false;
  const pump = () => {
    if (stopped || voice.disposed) return;
    const now = Tone.now();
    // After a long pause (context suspended, timers frozen) start again from now.
    if (scheduledUntil < now) scheduledUntil = now + 0.1;
    while (scheduledUntil < now + LOOKAHEAD_SECONDS) {
      scheduledUntil += scheduleWave(scheduledUntil);
    }
    timer = setTimeout(pump, PUMP_MS);
  };

  bodyNoise.start();
  foamNoise.start();
  rumbleNoise.start();
  pump();

  // Listed with the audio nodes so voice teardown (or a file swap) stops it too.
  track({
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
    dispose() {},
  });

  return { level, nodes };
}
