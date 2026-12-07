import * as Tone from 'tone';
import { MIN_GAIN, random, startScheduler } from './scheduling.js';

/*
 * Synthesized rain. Four layers, all through one "window" lowpass
 * (`brightness`) into the `level` node:
 *
 *   wash:   pink noise -> bandpass hiss, swells as the rain gets heavier/lighter -┐
 *   drops:  white noise -> pool of bandpass "ticks", each a few ms long ----------┤
 *   drips:  sine "plips" with a quick upward chirp (drops landing in water) -----┤-> lowpass -> level
 *   rumble: brown noise -> lowpass 200 Hz (distant, steady) --------------------┘
 *
 * Intensity drifts slowly between `intensity` [min, max], changing both the
 * wash level and how many drops fall, so it never sounds like a loop.
 *
 * Tunable from moods.json `ambient.rain` (all optional):
 *   intensity  [min, max] 0..1, how heavy the rain gets   default [0.45, 0.85]
 *   drops      drops per second at full intensity          default 40
 *   dropLevel  0..1, loudness of individual drops          default 0.25
 *   drips      0..1, loudness of occasional water "plips"  default 0.12 (0 = off)
 *   brightness 0..1, 0 = muffled (heard indoors), 1 = crisp  default 0.4
 *   rumble     0..1, level of the low background roar     default 0.2
 *   width      0..1, how far drops spread L/R              default 0.8
 */

const DEFAULTS = {
  intensity: [0.45, 0.85],
  drops: 40,
  dropLevel: 0.25,
  drips: 0.12,
  brightness: 0.4,
  rumble: 0.2,
  width: 0.8,
};

const DROP_CHANNELS = 8; // drops round-robin over this many filter/gain/panner chains
const DRIP_CHANNELS = 2;
// Each drop is a few ms of narrow-band noise, so it needs a big boost to stand
// out over the wash (dropLevel 0.25 peaks roughly 10 dB above it).
const DROP_GAIN = 6;
// Many events per second, and Tone keeps only 1000 per parameter: stay short.
const LOOKAHEAD_SECONDS = 3;
const PUMP_MS = 1000;
const DRIFT_SECONDS = [15, 35]; // how long each intensity change takes

export default function buildRain(voice, ambient) {
  const cfg = { ...DEFAULTS, ...ambient.rain };
  const nodes = [];
  const track = (node) => {
    nodes.push(voice.track(node));
    return node;
  };

  const level = track(new Tone.Volume(ambient.volume ?? -12));
  level.connect(voice.fader);
  const muffle = track(
    new Tone.Filter({ type: 'lowpass', frequency: 1500 + cfg.brightness * 10000, rolloff: -12 })
  );
  muffle.connect(level);

  // Wash: the dense, steady hiss of rain everywhere.
  const washNoise = track(new Tone.Noise('pink'));
  const washFilter = track(new Tone.Filter({ type: 'bandpass', frequency: 2500, Q: 0.5 }));
  const washGain = track(new Tone.Gain(cfg.intensity[0]));
  washNoise.chain(washFilter, washGain, muffle);

  // Rumble: far-away rain, steady.
  const rumbleNoise = track(new Tone.Noise('brown'));
  const rumbleFilter = track(new Tone.Filter({ type: 'lowpass', frequency: 200, rolloff: -24 }));
  const rumbleGain = track(new Tone.Gain(cfg.rumble));
  rumbleNoise.chain(rumbleFilter, rumbleGain, muffle);

  // Drops: one noise source feeding a small pool of resonant "tick" channels.
  const dropNoise = track(new Tone.Noise('white'));
  const dropChannels = Array.from({ length: DROP_CHANNELS }, () => {
    const filter = track(new Tone.Filter({ type: 'bandpass', frequency: 3000, Q: 1.5 }));
    const gain = track(new Tone.Gain(MIN_GAIN));
    const pan = track(new Tone.Panner(0));
    dropNoise.chain(filter, gain, pan, muffle);
    return { filter, gain, pan };
  });

  // Drips: a sine that chirps upward, like a drop hitting a puddle.
  const dripChannels = Array.from({ length: DRIP_CHANNELS }, () => {
    const osc = track(new Tone.Oscillator({ type: 'sine', frequency: 1000 }));
    const gain = track(new Tone.Gain(MIN_GAIN));
    const pan = track(new Tone.Panner(0));
    osc.chain(gain, pan, muffle);
    return { osc, gain, pan };
  });

  // Intensity drifts in straight lines between random targets.
  let drift = null; // { start, end, from, to }
  const intensityAt = (t) => {
    if (t >= drift.end) return drift.to;
    return drift.from + ((t - drift.start) / (drift.end - drift.start)) * (drift.to - drift.from);
  };
  const startDrift = (t, from) => {
    drift = { start: t, end: t + random(...DRIFT_SECONDS), from, to: random(...cfg.intensity) };
    washGain.gain.setValueAtTime(drift.from, drift.start);
    washGain.gain.linearRampToValueAtTime(drift.to, drift.end);
  };

  let nextDrop = 0;
  let dropIndex = 0;
  const scheduleDrop = (t, intensity) => {
    const ch = dropChannels[dropIndex++ % DROP_CHANNELS];
    // Mostly small, quiet drops with the odd bigger one.
    const size = Math.random() ** 2;
    const amp = Math.max(
      MIN_GAIN * 2,
      DROP_GAIN * cfg.dropLevel * (0.25 + 0.75 * size) * (0.5 + intensity / 2)
    );
    const decay = 0.008 + size * 0.03;
    ch.filter.frequency.setValueAtTime(random(1800, 6000) * (1.2 - size * 0.5), t);
    ch.pan.pan.setValueAtTime(random(-cfg.width, cfg.width), t);
    ch.gain.gain.setValueAtTime(MIN_GAIN, t);
    ch.gain.gain.linearRampToValueAtTime(amp, t + 0.002);
    ch.gain.gain.exponentialRampToValueAtTime(MIN_GAIN, t + 0.002 + decay);
  };

  let nextDrip = 0;
  let dripIndex = 0;
  const scheduleDrip = (t) => {
    const ch = dripChannels[dripIndex++ % DRIP_CHANNELS];
    const f0 = random(900, 2200);
    const length = random(0.04, 0.09);
    ch.osc.frequency.setValueAtTime(f0, t);
    ch.osc.frequency.exponentialRampToValueAtTime(f0 * random(1.5, 2.2), t + length);
    ch.pan.pan.setValueAtTime(random(-cfg.width, cfg.width) * 0.7, t);
    ch.gain.gain.setValueAtTime(MIN_GAIN, t);
    ch.gain.gain.linearRampToValueAtTime(cfg.drips * random(0.4, 1), t + 0.004);
    ch.gain.gain.exponentialRampToValueAtTime(MIN_GAIN, t + length);
  };

  washNoise.start();
  rumbleNoise.start();
  dropNoise.start();
  dripChannels.forEach(({ osc }) => osc.start());

  track(
    startScheduler(voice, {
      lookahead: LOOKAHEAD_SECONDS,
      intervalMs: PUMP_MS,
      fill(now, until) {
        const start = now + 0.05;
        // First run, or back after a long pause (context suspended, timers frozen).
        if (!drift || drift.end < now) startDrift(start, drift ? drift.to : cfg.intensity[0]);
        while (drift.end < until) startDrift(drift.end, drift.to);

        // Drops arrive at random (Poisson) times; heavier rain, more drops.
        if (nextDrop < start) nextDrop = start;
        while (nextDrop < until) {
          const intensity = intensityAt(nextDrop);
          scheduleDrop(nextDrop, intensity);
          nextDrop += -Math.log(1 - Math.random()) / Math.max(1, cfg.drops * intensity);
        }

        if (cfg.drips > 0) {
          if (nextDrip < start) nextDrip = start + random(0.5, 3);
          while (nextDrip < until) {
            scheduleDrip(nextDrip);
            nextDrip += random(0.6, 4);
          }
        }
      },
    })
  );

  return { level, nodes };
}
