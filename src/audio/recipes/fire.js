import * as Tone from 'tone';
import { random, startScheduler } from './scheduling.js';
import { createBurstPool } from './bursts.js';

/*
 * Synthesized fireplace. Four layers through one "warmth" lowpass
 * (`brightness`) into the `level` node:
 *
 *   roar:     brown noise -> lowpass 400 Hz, flickering level (the flames) -┐
 *   hiss:     pink noise -> bandpass (gas escaping the wood), follows roar --┤
 *   crackles: tiny clicks of noise, in little clusters ---------------------┤-> lowpass -> level
 *   pops:     occasional deeper, louder snaps (a knot in the wood) ----------┘
 *
 * The fire's overall activity drifts slowly; a livelier fire roars a bit more
 * and crackles more often. On top of that the roar flickers several times a
 * second, so the sound never settles into a loop.
 *
 * Tunable from moods.json `ambient.fire` (all optional):
 *   crackle      crackle clusters per second             default 4
 *   crackleLevel 0..1, loudness of crackles              default 0.3
 *   pops         0..1, loudness of pops (0 = off)         default 0.3
 *   popEvery     [min, max] seconds between pops          default [2, 9]
 *   roar         0..1, level of the flames' low roar      default 0.6
 *   hiss         0..1, level of the high hiss             default 0.2
 *   flicker      0..1, how much the roar flickers         default 0.4
 *   brightness   0..1, 0 = warm and soft, 1 = crisp       default 0.4
 *   width        0..1, how far crackles spread L/R        default 0.6
 */

const DEFAULTS = {
  crackle: 4,
  crackleLevel: 0.3,
  pops: 0.3,
  popEvery: [2, 9],
  roar: 0.6,
  hiss: 0.2,
  flicker: 0.4,
  brightness: 0.4,
  width: 0.6,
};

const CRACKLE_CHANNELS = 10;
const POP_CHANNELS = 2;
// Bursts are only milliseconds long, so they need a boost to be heard.
const CRACKLE_GAIN = 6;
const POP_GAIN = 16;
// Many events per second, and Tone keeps only 1000 per parameter: stay short.
const LOOKAHEAD_SECONDS = 3;
const PUMP_MS = 1000;
const DRIFT_SECONDS = [8, 20]; // how long each change in fire activity takes
const ACTIVITY = [0.6, 1]; // range of the slow drift

export default function buildFire(voice, ambient) {
  const cfg = { ...DEFAULTS, ...ambient.fire };
  const nodes = [];
  const track = (node) => {
    nodes.push(voice.track(node));
    return node;
  };

  const level = track(new Tone.Volume(ambient.volume ?? -12));
  level.connect(voice.fader);
  const warmth = track(
    new Tone.Filter({ type: 'lowpass', frequency: 2000 + cfg.brightness * 10000, rolloff: -12 })
  );
  warmth.connect(level);

  // Roar: the body of the flames.
  const roarNoise = track(new Tone.Noise('brown'));
  const roarFilter = track(new Tone.Filter({ type: 'lowpass', frequency: 400, rolloff: -24 }));
  const roarGain = track(new Tone.Gain(cfg.roar * ACTIVITY[0]));
  roarNoise.chain(roarFilter, roarGain, warmth);

  // Hiss: soft and high, rising and falling with the roar.
  const hissNoise = track(new Tone.Noise('pink'));
  const hissFilter = track(new Tone.Filter({ type: 'bandpass', frequency: 3000, Q: 0.7 }));
  const hissGain = track(new Tone.Gain(cfg.hiss * ACTIVITY[0]));
  hissNoise.chain(hissFilter, hissGain, warmth);

  const crackle = createBurstPool({
    track,
    destination: warmth,
    size: CRACKLE_CHANNELS,
    filter: { type: 'bandpass', frequency: 3000, Q: 0.8 },
  });
  const pop = createBurstPool({
    track,
    destination: warmth,
    size: POP_CHANNELS,
    noise: 'pink',
    filter: { type: 'bandpass', frequency: 500, Q: 2 },
  });

  // Slow drift in how lively the fire is.
  let drift = null; // { start, end, from, to }
  const activityAt = (t) => {
    if (t >= drift.end) return drift.to;
    return drift.from + ((t - drift.start) / (drift.end - drift.start)) * (drift.to - drift.from);
  };
  const startDrift = (t, from) => {
    drift = { start: t, end: t + random(...DRIFT_SECONDS), from, to: random(...ACTIVITY) };
  };

  // Flicker: the roar and hiss jump to a new level every fraction of a second.
  let nextFlicker = 0;
  const scheduleFlicker = (t) => {
    const length = random(0.12, 0.5);
    const amount = activityAt(t + length) * random(1 - cfg.flicker * 0.6, 1);
    roarGain.gain.linearRampToValueAtTime(cfg.roar * amount, t + length);
    hissGain.gain.linearRampToValueAtTime(cfg.hiss * amount, t + length);
    return length;
  };

  // Crackles come in clusters of 1-6 clicks within ~150 ms.
  let nextCluster = 0;
  const scheduleCluster = (t) => {
    const clicks = 1 + Math.floor(Math.random() ** 1.5 * 6);
    const side = random(-cfg.width, cfg.width);
    let at = t;
    for (let i = 0; i < clicks; i++) {
      const size = Math.random() ** 2; // mostly tiny, sometimes sharper
      crackle(at, {
        frequency: random(1500, 7000),
        amp: CRACKLE_GAIN * cfg.crackleLevel * (0.3 + 0.7 * size),
        decay: 0.001 + size * 0.006,
        attack: 0.0005,
        pan: Math.max(-1, Math.min(1, side + random(-0.15, 0.15))),
      });
      at += random(0.005, 0.04);
    }
  };

  let nextPop = 0;
  const schedulePop = (t) => {
    pop(t, {
      frequency: random(250, 900),
      amp: POP_GAIN * cfg.pops * random(0.5, 1),
      decay: random(0.02, 0.06),
      attack: 0.001,
      pan: random(-cfg.width, cfg.width) * 0.6,
    });
  };

  roarNoise.start();
  hissNoise.start();

  track(
    startScheduler(voice, {
      lookahead: LOOKAHEAD_SECONDS,
      intervalMs: PUMP_MS,
      fill(now, until) {
        const start = now + 0.05;
        // First run, or back after a long pause (context suspended, timers frozen).
        if (!drift || drift.end < now) startDrift(start, drift ? drift.to : ACTIVITY[0]);
        while (drift.end < until) startDrift(drift.end, drift.to);

        if (nextFlicker < start) {
          nextFlicker = start;
          roarGain.gain.setValueAtTime(roarGain.gain.getValueAtTime(start), start);
          hissGain.gain.setValueAtTime(hissGain.gain.getValueAtTime(start), start);
        }
        while (nextFlicker < until) nextFlicker += scheduleFlicker(nextFlicker);

        // Clusters arrive at random (Poisson) times; a livelier fire crackles more.
        if (cfg.crackle > 0) {
          if (nextCluster < start) nextCluster = start;
          while (nextCluster < until) {
            scheduleCluster(nextCluster);
            const rate = cfg.crackle * activityAt(nextCluster);
            nextCluster += -Math.log(1 - Math.random()) / Math.max(0.1, rate);
          }
        }

        if (cfg.pops > 0) {
          if (nextPop < start) nextPop = start + random(...cfg.popEvery) / 2;
          while (nextPop < until) {
            schedulePop(nextPop);
            nextPop += random(...cfg.popEvery);
          }
        }
      },
    })
  );

  return { level, nodes };
}
