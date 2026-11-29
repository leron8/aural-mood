import * as Tone from 'tone';

const SILENT_DB = -80;
const CROSSFADE_SECONDS = 2.5;

/*
 * Audio graph for one mood ("voice"):
 *
 *   ambient: Noise -> Filter -> Volume(level) -┐
 *                                              ├-> Volume(fader) -> master -> speakers
 *   tone:    Oscillator    -> Volume(level) ---┘
 *
 * LFOs may drive a layer's `level` (or filter / frequency), but never the
 * `fader`. Fades and crossfades only touch the fader, so an LFO can't
 * override a fade-out (that used to leave tones audible after Stop).
 */

function safelyDispose(node) {
  if (!node) return;
  if (typeof node.stop === 'function') {
    try {
      node.stop();
    } catch {
      // node was already stopped
    }
  }
  node.dispose();
}

export default class SoundEngine {
  constructor(moodData) {
    this.moods = moodData;
    this.voice = null; // the mood currently audible
    this.retiring = new Set(); // voices fading out, disposed when their fade ends
    this.masterVolume = null;
    this.masterVolumeValue = 0; // dB
    this.initPromise = null;
  }

  get isPlaying() {
    return this.voice !== null;
  }

  get currentMood() {
    return this.voice?.moodKey ?? null;
  }

  get isInitialized() {
    return this.masterVolume !== null;
  }

  /** Must first be called from a user gesture (browser autoplay policy). */
  init() {
    if (!this.initPromise) {
      this.initPromise = this.#init().catch((error) => {
        this.initPromise = null; // allow retrying on the next gesture
        throw error;
      });
    }
    return this.initPromise;
  }

  async #init() {
    if (Tone.getContext().state !== 'running') {
      await Tone.start();
    }
    this.masterVolume = new Tone.Volume(this.masterVolumeValue).toDestination();
  }

  #buildVoice(moodKey) {
    const mood = this.moods[moodKey];
    const nodes = [];
    const track = (node) => {
      nodes.push(node);
      return node;
    };

    const fader = track(new Tone.Volume(SILENT_DB));
    fader.connect(this.masterVolume);

    // Ambient layer
    const { ambient } = mood;
    const noise = track(new Tone.Noise(ambient.noiseType || 'pink'));
    const filter = track(
      new Tone.Filter({
        type: ambient.filterType || 'lowpass',
        frequency: ambient.filterFrequency || 800,
        rolloff: -12,
      })
    );
    const ambientLevel = track(new Tone.Volume(ambient.volume ?? -18));
    noise.chain(filter, ambientLevel, fader);
    if (ambient.lfo) {
      const lfo = track(new Tone.LFO(ambient.lfo.rate, ambient.lfo.min, ambient.lfo.max));
      if (ambient.lfo.target === 'filterFrequency') lfo.connect(filter.frequency);
      else if (ambient.lfo.target === 'volume') lfo.connect(ambientLevel.volume);
      lfo.start();
    }
    noise.start();

    // Optional therapeutic tone, kept quieter than the ambience
    if (mood.tone) {
      const { tone } = mood;
      const osc = track(
        new Tone.Oscillator({ type: tone.type || 'sine', frequency: tone.frequency || 440 })
      );
      const toneLevel = track(new Tone.Volume(tone.volume ?? -28));
      osc.chain(toneLevel, fader);
      if (tone.lfo) {
        const lfo = track(new Tone.LFO(tone.lfo.rate, tone.lfo.min, tone.lfo.max));
        if (tone.lfo.target === 'frequency') lfo.connect(osc.frequency);
        else if (tone.lfo.target === 'volume') lfo.connect(toneLevel.volume);
        lfo.start();
      }
      osc.start();
    }

    return { moodKey, fader, nodes, disposeTimer: null };
  }

  #disposeVoice(voice) {
    clearTimeout(voice.disposeTimer);
    voice.nodes.forEach(safelyDispose);
    this.retiring.delete(voice);
  }

  /** Fade a voice out and dispose it once the fade has finished. */
  #retireVoice(voice, seconds) {
    if (!voice) return;
    voice.fader.volume.rampTo(SILENT_DB, seconds);
    this.retiring.add(voice);
    voice.disposeTimer = setTimeout(() => this.#disposeVoice(voice), (seconds + 0.2) * 1000);
  }

  /**
   * Start a mood, crossfading from whatever is playing. Everything after
   * `await this.init()` is synchronous, so rapid clicks are applied in order
   * and can never leave two moods playing.
   */
  async playMood(moodKey) {
    const mood = this.moods[moodKey];
    if (!mood) {
      throw new Error(`Mood "${moodKey}" does not exist in the sound map.`);
    }

    await this.init();

    if (this.voice?.moodKey === moodKey) return;

    const previous = this.voice;
    const fadeIn = previous ? CROSSFADE_SECONDS : mood.ambient.fadeIn || 4;
    this.#retireVoice(previous, CROSSFADE_SECONDS);

    this.voice = this.#buildVoice(moodKey);
    this.voice.fader.volume.rampTo(0, fadeIn);
  }

  /** Fade out the current mood. Resolves when the fade has finished. */
  async stop() {
    const voice = this.voice;
    if (!voice) return;

    const fadeOut = this.moods[voice.moodKey]?.ambient?.fadeOut || 3;
    this.voice = null;
    this.#retireVoice(voice, fadeOut);
    await new Promise((resolve) => setTimeout(resolve, fadeOut * 1000));
  }

  setMasterVolume(volumeDb) {
    this.masterVolumeValue = volumeDb;
    this.masterVolume?.volume.rampTo(volumeDb, 0.1);
  }

  /** Immediately release every audio node (used on unmount). */
  dispose() {
    if (this.voice) this.#disposeVoice(this.voice);
    this.voice = null;
    [...this.retiring].forEach((voice) => this.#disposeVoice(voice));
    this.masterVolume?.dispose();
    this.masterVolume = null;
    this.initPromise = null;
  }
}
