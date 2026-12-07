import * as Tone from 'tone';
import { random, startScheduler } from './scheduling.js';
import { createBurstPool } from './bursts.js';
import { createBirds } from './birds.js';

/*
 * Synthesized forest. Four layers through one lowpass (`brightness`) into
 * the `level` node:
 *
 *   leaves: pink noise -> bandpass, swells with the breeze -> panner ----┐
 *   rustle: tiny high clicks of noise, denser when the breeze picks up --┤
 *   birds:  a few stylized birds singing now and then (see birds.js) ----┤-> lowpass -> level
 *   air:    brown noise -> lowpass 250 Hz (steady, distant) -------------┘
 *
 * The breeze moves between random strengths every few seconds; the leaves
 * and their rustle follow it, so the canopy never sounds looped.
 *
 * Tunable from moods.json `ambient.forest` (all optional):
 *   breeze     [min, max] 0..1, how strong the breeze gets   default [0.3, 1]
 *   leaves     0..1, level of the leaves' soft "shhh"        default 0.5
 *   rustle     0..1, level of the crisp rustle clicks        default 0.3
 *   birds      0..1, loudness of the birds (0 = no birds)   default 0.5
 *   birdCount  1..3, how many birds                         default 3
 *   songEvery  [min, max] seconds of quiet between songs    default [3, 10]
 *   air        0..1, steady low background                  default 0.15
 *   brightness 0..1, 0 = soft and distant, 1 = crisp        default 0.7
 *   width      0..1, how far sounds spread L/R              default 0.8
 */

const DEFAULTS = {
  breeze: [0.3, 1],
  leaves: 0.5,
  rustle: 0.3,
  birds: 0.5,
  birdCount: 3,
  songEvery: [3, 10],
  air: 0.15,
  brightness: 0.7,
  width: 0.8,
};

const RUSTLE_CHANNELS = 10;
const RUSTLE_PER_SECOND = 60; // at full breeze and rustle 1
const RUSTLE_GAIN = 6; // clicks are a few ms long, so they need a boost
const LEAVES_GAIN = 4; // a band of noise keeps only part of its energy
const BREEZE_SECONDS = [3, 8]; // how long each change in the breeze takes
// Many events per second, and Tone keeps only 1000 per parameter: stay short.
const LOOKAHEAD_SECONDS = 3;
const PUMP_MS = 1000;

export default function buildForest(voice, ambient) {
  const cfg = { ...DEFAULTS, ...ambient.forest };
  const nodes = [];
  const track = (node) => {
    nodes.push(voice.track(node));
    return node;
  };

  const level = track(new Tone.Volume(ambient.volume ?? -12));
  level.connect(voice.fader);
  const muffle = track(
    new Tone.Filter({ type: 'lowpass', frequency: 3000 + cfg.brightness * 12000, rolloff: -12 })
  );
  muffle.connect(level);

  // Leaves: the soft, airy wash of the canopy.
  const leavesNoise = track(new Tone.Noise('pink'));
  const leavesFilter = track(new Tone.Filter({ type: 'bandpass', frequency: 2500, Q: 0.6 }));
  const leavesGain = track(new Tone.Gain(0));
  const leavesPan = track(new Tone.Panner(0));
  leavesNoise.chain(leavesFilter, leavesGain, leavesPan, muffle);

  // Air: distant, steady.
  const airNoise = track(new Tone.Noise('brown'));
  const airFilter = track(new Tone.Filter({ type: 'lowpass', frequency: 250, rolloff: -24 }));
  const airGain = track(new Tone.Gain(cfg.air));
  airNoise.chain(airFilter, airGain, muffle);

  const rustle = createBurstPool({
    track,
    destination: muffle,
    size: RUSTLE_CHANNELS,
    filter: { type: 'bandpass', frequency: 6000, Q: 1 },
  });

  const birds =
    cfg.birds > 0
      ? createBirds({
          track,
          destination: muffle,
          count: Math.max(1, Math.min(3, Math.round(cfg.birdCount))),
          level: cfg.birds,
          songEvery: cfg.songEvery,
          width: cfg.width,
        })
      : null;

  // Breeze: straight-line moves between random strengths.
  let breeze = null; // { start, end, from, to }
  const breezeAt = (t) => {
    if (t >= breeze.end) return breeze.to;
    return breeze.from + ((t - breeze.start) / (breeze.end - breeze.start)) * (breeze.to - breeze.from);
  };
  const startBreeze = (t, from) => {
    breeze = { start: t, end: t + random(...BREEZE_SECONDS), from, to: random(...cfg.breeze) };
    leavesGain.gain.setValueAtTime(LEAVES_GAIN * cfg.leaves * breeze.from, breeze.start);
    leavesGain.gain.linearRampToValueAtTime(LEAVES_GAIN * cfg.leaves * breeze.to, breeze.end);
    leavesPan.pan.linearRampToValueAtTime(random(-cfg.width, cfg.width) * 0.5, breeze.end);
  };

  let nextRustle = 0;
  const scheduleRustle = (t, strength) => {
    const size = Math.random() ** 2;
    rustle(t, {
      frequency: random(3500, 9000),
      amp: RUSTLE_GAIN * cfg.rustle * (0.3 + 0.7 * size) * strength,
      decay: 0.001 + size * 0.003,
      attack: 0.0005,
      pan: random(-cfg.width, cfg.width),
    });
  };

  leavesNoise.start();
  airNoise.start();

  track(
    startScheduler(voice, {
      lookahead: LOOKAHEAD_SECONDS,
      intervalMs: PUMP_MS,
      fill(now, until) {
        const start = now + 0.05;
        // First run, or back after a long pause (context suspended, timers frozen).
        if (!breeze || breeze.end < now) startBreeze(start, breeze ? breeze.to : cfg.breeze[0]);
        while (breeze.end < until) startBreeze(breeze.end, breeze.to);

        // Rustle clicks at random (Poisson) times; a stronger breeze, more rustle.
        if (cfg.rustle > 0) {
          if (nextRustle < start) nextRustle = start;
          while (nextRustle < until) {
            const strength = breezeAt(nextRustle);
            scheduleRustle(nextRustle, strength);
            nextRustle += -Math.log(1 - Math.random()) / Math.max(1, RUSTLE_PER_SECOND * strength);
          }
        }

        birds?.(start, until);
      },
    })
  );

  return { level, nodes };
}
