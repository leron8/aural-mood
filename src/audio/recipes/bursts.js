import * as Tone from 'tone';
import { MIN_GAIN } from './scheduling.js';

/**
 * A pool of short, filtered noise bursts: rain drops, fire crackles, pops.
 *
 *   one noise source -> [filter -> gain -> panner] x size -> destination
 *
 * Creating nodes per burst would be far too heavy at dozens per second, so
 * bursts take turns on `size` fixed channels; a channel is only reused long
 * after its previous burst has faded.
 *
 * Returns `trigger(t, { frequency, amp, decay, pan, attack })`, which plays
 * one burst at audio time `t`: a fast linear `attack` (default 2 ms) up to
 * `amp`, then an exponential fade over `decay` seconds.
 */
export function createBurstPool({ track, destination, size, noise = 'white', filter }) {
  const source = track(new Tone.Noise(noise));
  const channels = Array.from({ length: size }, () => {
    const channel = {
      filter: track(new Tone.Filter(filter)),
      gain: track(new Tone.Gain(MIN_GAIN)),
      pan: track(new Tone.Panner(0)),
    };
    source.chain(channel.filter, channel.gain, channel.pan, destination);
    return channel;
  });
  source.start();

  let next = 0;
  return function trigger(t, { frequency, amp, decay, pan = 0, attack = 0.002 }) {
    const ch = channels[next++ % size];
    ch.filter.frequency.setValueAtTime(frequency, t);
    ch.pan.pan.setValueAtTime(pan, t);
    ch.gain.gain.setValueAtTime(MIN_GAIN, t);
    ch.gain.gain.linearRampToValueAtTime(Math.max(MIN_GAIN * 2, amp), t + attack);
    ch.gain.gain.exponentialRampToValueAtTime(MIN_GAIN, t + attack + decay);
  };
}
