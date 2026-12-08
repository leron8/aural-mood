import * as Tone from 'tone';
import { random, startScheduler } from './scheduling.js';

/*
 * Synthesized wind. Four layers into one `level` node:
 *
 *   low band:  pink noise -> resonant bandpass (hollow "whoosh") -> gain -> panner -┐
 *   high band: pink noise -> resonant bandpass (thinner whistle) -> gain -> panner -┤
 *   rustle:    white noise -> highpass (leaves / grass at gust peaks) -> gain ------┤-> level
 *   air:       brown noise -> lowpass 300 Hz (steady low body) -> gain -------------┘
 *
 * The wind moves between swells: louder, higher-pitched and brighter as it
 * picks up, softer and lower as it settles. Each swell has a random strength
 * and stereo position, and the two bands drift separately, so it never loops.
 *
 * With `breathe: [inSeconds, outSeconds]` the swells follow a steady breathing
 * pace (rise while breathing in, settle while breathing out); only how strong
 * each swell gets varies, so it still sounds like wind. Each phase is also
 * written to `voice.breath` ({ start, end, phase: 'ready' | 'in' | 'out' |
 * 'rest' } in AudioContext time) so the on-screen breathing pacer can follow
 * the wind. It opens with `intro` seconds to get ready, and after every
 * `breathCycles` breaths comes a `rest` of normal breathing; in both the wind
 * wanders in soft random gusts. Without `breathe`, gusts come at random.
 *
 * Tunable from moods.json `ambient.wind` (all optional):
 *   breathe    [in, out] seconds, or null for random gusts  default null
 *   intro      seconds to get ready before the first breath  default 10
 *   breathCycles  guided breaths before each rest            default 6
 *   rest       seconds of normal breathing (0 = no rests)   default 30
 *   gustLength [min, max] seconds per change (random mode)  default [3, 9]
 *   strength   [min, max] 0..1, how strong swells get      default [0.25, 0.9]
 *   calm       [min, max] 0..1, level between swells        default [0.1, 0.3]
 *   pitch      Hz, centre of the low band                   default 400
 *   whistle    0..1, how tonal/resonant the wind sounds     default 0.3
 *   rustle     0..1, leaves/grass hiss at gust peaks        default 0.1
 *   air        0..1, steady low body                        default 0.15
 *   width      0..1, how far the wind moves L/R             default 0.7
 */

const DEFAULTS = {
  breathe: null,
  intro: 10,
  breathCycles: 6,
  rest: 30,
  gustLength: [3, 9],
  strength: [0.25, 0.9],
  calm: [0.1, 0.3],
  pitch: 400,
  whistle: 0.3,
  rustle: 0.1,
  air: 0.15,
  width: 0.7,
};

const BAND_GAIN = 10;
const LOOKAHEAD_SECONDS = 30;
const PUMP_MS = 5000;

export default function buildWind(voice, ambient) {
  const cfg = { ...DEFAULTS, ...ambient.wind };
  const nodes = [];
  const track = (node) => {
    nodes.push(voice.track(node));
    return node;
  };

  const level = track(new Tone.Volume(ambient.volume ?? -12));
  level.connect(voice.fader);

  const Q = 0.7 + cfg.whistle * 8;
  // `octave`: pitch relative to `pitch`; `mix`: relative level; `panShare`: follows (+) or mirrors (-) the swell's side.
  const makeBand = ({ octave, mix, panShare }) => {
    const noise = track(new Tone.Noise('pink'));
    const filter = track(new Tone.Filter({ type: 'bandpass', frequency: cfg.pitch * octave, Q }));
    const gain = track(new Tone.Gain(0));
    const pan = track(new Tone.Panner(0));
    noise.chain(filter, gain, pan, level);
    return { noise, filter, gain, pan, octave, mix, panShare };
  };
  const bands = [
    makeBand({ octave: 1, mix: 1, panShare: 1 }), // hollow whoosh
    makeBand({ octave: 2.3, mix: 0.6, panShare: -0.6 }), // thinner whistle
  ];

  const rustleNoise = track(new Tone.Noise('white'));
  const rustleFilter = track(new Tone.Filter({ type: 'highpass', frequency: 4000, rolloff: -12 }));
  const rustleGain = track(new Tone.Gain(0));
  rustleNoise.chain(rustleFilter, rustleGain, level);

  const airNoise = track(new Tone.Noise('brown'));
  const airFilter = track(new Tone.Filter({ type: 'lowpass', frequency: 300, rolloff: -24 }));
  const airGain = track(new Tone.Gain(cfg.air));
  airNoise.chain(airFilter, airGain, level);

  // A narrow band keeps only a sliver of the noise's energy, so it needs a big
  // boost (~+20 dB) to carry the swells over the air and rustle layers. The
  // 1/sqrt(Q) keeps `whistle` changing the character more than the loudness.
  const bandScale = BAND_GAIN / Math.sqrt(Q);

  /** Glide every layer from its current setting to `amount` (0..1) by `end`. */
  const moveTo = (end, amount) => {
    const side = random(-cfg.width, cfg.width);
    for (const band of bands) {
      const bandAmount = Math.min(1, amount * random(0.75, 1.15)); // bands drift apart a little
      band.gain.gain.linearRampToValueAtTime(bandAmount * bandScale * band.mix, end);
      // Wind gets higher as it speeds up.
      band.filter.frequency.linearRampToValueAtTime(
        cfg.pitch * band.octave * (0.7 + bandAmount * 0.8) * random(0.92, 1.08),
        end
      );
      band.pan.pan.linearRampToValueAtTime(side * band.panShare, end);
    }
    rustleGain.gain.linearRampToValueAtTime(cfg.rustle * amount ** 2, end);
  };

  let cursor = 0;
  let rising = true;
  let breaths = 0; // guided breaths since the last rest
  let starting = true; // the get-ready intro comes first
  if (cfg.breathe) voice.breath = [];

  /** No guided breathing: soft gusts at their own pace, settling by the end. */
  const scheduleFree = (t, seconds, phase) => {
    const end = t + seconds;
    let at = t;
    while (at < end) {
      const gust = random(...cfg.gustLength);
      // Stretch the last gust to the end rather than leave a sliver.
      const last = end - (at + gust) < cfg.gustLength[0];
      const length = last ? end - at : gust;
      moveTo(at + length, last ? random(...cfg.calm) : random(cfg.calm[1], cfg.strength[0]));
      at += length;
    }
    voice.breath.push({ start: t, end, phase });
    return seconds;
  };

  const scheduleSwell = (t) => {
    let length;
    let amount;
    if (cfg.breathe) {
      if (starting) {
        starting = false;
        if (cfg.intro > 0) return scheduleFree(t, cfg.intro, 'ready');
      }
      if (rising && cfg.rest > 0 && breaths >= cfg.breathCycles) {
        breaths = 0;
        return scheduleFree(t, cfg.rest, 'rest');
      }
      const [inhale, exhale] = cfg.breathe;
      // Exact lengths: a breathing pace has to be steady to follow.
      length = rising ? inhale : exhale;
      amount = rising ? random(...cfg.strength) : random(...cfg.calm);
      voice.breath.push({ start: t, end: t + length, phase: rising ? 'in' : 'out' });
      if (!rising) breaths += 1;
      rising = !rising;
    } else {
      length = random(...cfg.gustLength);
      amount = Math.random() < 0.5 ? random(...cfg.strength) : random(...cfg.calm);
    }
    moveTo(t + length, amount);
    return length;
  };

  for (const n of [...bands.map((b) => b.noise), rustleNoise, airNoise]) n.start();
  const automated = [
    ...bands.flatMap((b) => [b.gain.gain, b.filter.frequency, b.pan.pan]),
    rustleGain.gain,
  ];

  track(
    startScheduler(voice, {
      lookahead: LOOKAHEAD_SECONDS,
      intervalMs: PUMP_MS,
      fill(now, until) {
        // First run, or back after a long pause (context suspended, timers frozen).
        if (cursor < now) {
          cursor = now + 0.05;
          // Hold every parameter where it is, so the new ramps start from there.
          for (const p of automated) {
            p.cancelScheduledValues(cursor);
            p.setValueAtTime(p.getValueAtTime(cursor), cursor);
          }
          rising = true;
          breaths = 0;
          starting = true;
        }
        while (cursor < until) cursor += scheduleSwell(cursor);
        // Forget phases that are over.
        if (voice.breath) voice.breath = voice.breath.filter((phase) => phase.end > now);
      },
    })
  );

  return { level, nodes };
}
