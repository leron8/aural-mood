import * as Tone from 'tone';
import { MIN_GAIN, random } from './scheduling.js';

/*
 * Stylized birdsong: a few birds, each a sine "voice" that sings short
 * phrases from time to time. Synthesized birds won't pass for real ones, but
 * gliding whistles and chirps read clearly as "birds" in the background.
 *
 *   bird: sine oscillator -> gain (note envelopes) -> panner -┐
 *   bird: ...                                                 ├-> light echo -> destination
 *   bird: ...                                                 ┘
 *
 * Each bird has its own song type, pitch, position and distance, and every
 * phrase is varied a little, so they never repeat exactly.
 */

/** Song types: each returns the notes of one phrase, `{ at, dur, f0, f1 }` (seconds, Hz). */
const SONGS = {
  // 2-4 clear whistled notes, each gliding slightly.
  whistle() {
    const notes = [];
    const base = random(2000, 3200);
    let at = 0;
    for (let i = 2 + Math.floor(Math.random() * 3); i > 0; i--) {
      const f0 = base * random(0.85, 1.2);
      const dur = random(0.15, 0.3);
      notes.push({ at, dur, f0, f1: f0 * random(0.9, 1.15) });
      at += dur + random(0.05, 0.15);
    }
    return notes;
  },
  // A fast run of short notes, drifting downward.
  trill() {
    const notes = [];
    let f = random(3000, 4200);
    let at = 0;
    for (let i = 8 + Math.floor(Math.random() * 9); i > 0; i--) {
      notes.push({ at, dur: 0.035, f0: f, f1: f * 1.1 });
      at += 0.05;
      f *= 0.98;
    }
    return notes;
  },
  // A few quick upward chirps.
  chirp() {
    const notes = [];
    let at = 0;
    for (let i = 3 + Math.floor(Math.random() * 4); i > 0; i--) {
      const f0 = random(2500, 3000);
      const dur = random(0.06, 0.09);
      notes.push({ at, dur, f0, f1: f0 * 1.6 });
      at += dur + random(0.08, 0.14);
    }
    return notes;
  },
};
const SONG_TYPES = Object.keys(SONGS);

/**
 * Build `count` birds into `destination`. Returns `fill(start, until)`, which
 * schedules every song that begins before `until` (call it from a scheduler).
 */
export function createBirds({ track, destination, count, level, songEvery, width }) {
  const echo = track(new Tone.FeedbackDelay({ delayTime: 0.09, feedback: 0.25, wet: 0.18 }));
  echo.connect(destination);

  const birds = Array.from({ length: count }, (_, i) => {
    const osc = track(new Tone.Oscillator({ type: 'sine', frequency: 3000 }));
    const gain = track(new Tone.Gain(MIN_GAIN));
    const pan = track(new Tone.Panner(random(-width, width)));
    osc.chain(gain, pan, echo);
    osc.start();
    return {
      osc,
      gain,
      song: SONGS[SONG_TYPES[i % SONG_TYPES.length]],
      pitch: random(0.9, 1.1), // each bird has its own voice
      loudness: random(0.4, 1), // and its own distance
      next: 0,
    };
  });

  const sing = (bird, t) => {
    const tempo = random(0.9, 1.1);
    const pitch = bird.pitch * random(0.97, 1.03);
    const amp = level * bird.loudness;
    let end = t;
    for (const note of bird.song()) {
      const at = t + note.at * tempo;
      const dur = note.dur * tempo;
      bird.osc.frequency.setValueAtTime(note.f0 * pitch, at);
      bird.osc.frequency.exponentialRampToValueAtTime(note.f1 * pitch, at + dur);
      bird.gain.gain.setValueAtTime(MIN_GAIN, at);
      bird.gain.gain.linearRampToValueAtTime(amp, at + Math.min(0.015, dur * 0.3));
      bird.gain.gain.exponentialRampToValueAtTime(MIN_GAIN, at + dur);
      end = at + dur;
    }
    return end - t;
  };

  return function fill(start, until) {
    for (const bird of birds) {
      // First run or after a pause: stagger the birds so they don't all start at once.
      if (bird.next < start) bird.next = start + random(0, songEvery[1]);
      while (bird.next < until) {
        bird.next += sing(bird, bird.next) + random(...songEvery);
      }
    }
  };
}
