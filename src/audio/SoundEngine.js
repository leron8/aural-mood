import * as Tone from 'tone';

const SILENT_DB = -80;
const CROSSFADE_SECONDS = 2.5;
const FILE_SWAP_SECONDS = 1.5; // synth stand-in -> loaded recording
const SLEEP_FADE_SECONDS = 45; // slow fade when the sleep timer ends

/*
 * Audio graph for one mood ("voice"):
 *
 *   ambient: Player (looped file)  -> Volume(level) -┐
 *        or: Noise -> Filter (synth) -> Volume(level) -┤
 *                                                     ├-> Volume(fader) -> master -> speakers
 *   tone:    Oscillator           -> Volume(level) ---┘
 *
 * When a mood has `ambient.soundUrl`, the file is looped. Until it has
 * loaded, or if it fails to load, the synthesized noise plays instead, so
 * the app never goes silent because of a missing or broken file.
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
    this.buffers = new Map(); // soundUrl -> Promise<Tone.ToneAudioBuffer>
    this.sleepMinutes = 0; // 0 = off
    this.sleepTimer = null;
    this.sleepEndsAt = null; // epoch ms, while a sleep timer is running
    this.onChange = null; // called when playback stops on its own (sleep timer)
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

  /** Load (once) and cache the decoded audio for a URL. */
  #loadBuffer(url) {
    if (!this.buffers.has(url)) {
      const promise = new Tone.ToneAudioBuffer().load(url).catch((error) => {
        this.buffers.delete(url); // retry next time
        throw error;
      });
      this.buffers.set(url, promise);
    }
    return this.buffers.get(url);
  }

  /** Synthesized ambience: filtered noise, optionally LFO-modulated. */
  #buildSynthAmbient(voice, ambient) {
    const noise = voice.track(new Tone.Noise(ambient.noiseType || 'pink'));
    const filter = voice.track(
      new Tone.Filter({
        type: ambient.filterType || 'lowpass',
        frequency: ambient.filterFrequency || 800,
        rolloff: -12,
      })
    );
    const level = voice.track(new Tone.Volume(ambient.synthVolume ?? ambient.volume ?? -18));
    noise.chain(filter, level, voice.fader);
    const lfos = [];
    if (ambient.lfo) {
      const lfo = voice.track(new Tone.LFO(ambient.lfo.rate, ambient.lfo.min, ambient.lfo.max));
      if (ambient.lfo.target === 'filterFrequency') lfo.connect(filter.frequency);
      else if (ambient.lfo.target === 'volume') lfo.connect(level.volume);
      lfo.start();
      lfos.push(lfo);
    }
    noise.start();
    return { level, nodes: [noise, filter, level, ...lfos] };
  }

  /** Recorded ambience: a looped file, with the synth as a stand-in until it loads. */
  #buildFileAmbient(voice, ambient) {
    const synth = this.#buildSynthAmbient(voice, ambient);

    this.#loadBuffer(ambient.soundUrl).then(
      (buffer) => {
        if (voice.disposed) return;
        const player = voice.track(new Tone.Player({ url: buffer, loop: true }));
        const level = voice.track(new Tone.Volume(ambient.volume ?? -12));
        player.chain(level, voice.fader);
        player.start();
        // Crossfade from the stand-in synth to the recording.
        level.volume.setValueAtTime(SILENT_DB, Tone.now());
        level.volume.rampTo(ambient.volume ?? -12, FILE_SWAP_SECONDS);
        synth.level.volume.rampTo(SILENT_DB, FILE_SWAP_SECONDS);
        setTimeout(() => {
          if (!voice.disposed) synth.nodes.forEach((node) => voice.release(node));
        }, (FILE_SWAP_SECONDS + 0.2) * 1000);
      },
      (error) => {
        console.warn(`Could not load ${ambient.soundUrl}, using synthesized sound.`, error);
      }
    );
  }

  #buildVoice(moodKey) {
    const mood = this.moods[moodKey];
    const voice = { moodKey, nodes: new Set(), disposeTimer: null, disposed: false };
    voice.track = (node) => {
      voice.nodes.add(node);
      return node;
    };
    voice.release = (node) => {
      voice.nodes.delete(node);
      safelyDispose(node);
    };

    voice.fader = voice.track(new Tone.Volume(SILENT_DB));
    voice.fader.connect(this.masterVolume);

    // Ambient layer
    const { ambient } = mood;
    if (ambient.soundUrl) this.#buildFileAmbient(voice, ambient);
    else this.#buildSynthAmbient(voice, ambient);

    // Optional therapeutic tone, kept quieter than the ambience
    if (mood.tone) {
      const { tone } = mood;
      const osc = voice.track(
        new Tone.Oscillator({ type: tone.type || 'sine', frequency: tone.frequency || 440 })
      );
      const toneLevel = voice.track(new Tone.Volume(tone.volume ?? -28));
      osc.chain(toneLevel, voice.fader);
      if (tone.lfo) {
        const lfo = voice.track(new Tone.LFO(tone.lfo.rate, tone.lfo.min, tone.lfo.max));
        if (tone.lfo.target === 'frequency') lfo.connect(osc.frequency);
        else if (tone.lfo.target === 'volume') lfo.connect(toneLevel.volume);
        lfo.start();
      }
      osc.start();
    }

    return voice;
  }

  #disposeVoice(voice) {
    clearTimeout(voice.disposeTimer);
    voice.disposed = true;
    voice.nodes.forEach(safelyDispose);
    voice.nodes.clear();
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

    // Starting from silence (re)starts the sleep timer; switching moods keeps it.
    if (!previous) this.#armSleepTimer();
  }

  /** Stop playback automatically `minutes` after play starts (0 turns it off). */
  setSleepTimer(minutes) {
    this.sleepMinutes = minutes;
    this.#armSleepTimer();
  }

  #clearSleepTimer() {
    clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    this.sleepEndsAt = null;
  }

  #armSleepTimer() {
    this.#clearSleepTimer();
    if (!this.voice || !this.sleepMinutes) return;

    const delayMs = this.sleepMinutes * 60 * 1000;
    this.sleepEndsAt = Date.now() + delayMs;
    this.sleepTimer = setTimeout(async () => {
      const fading = this.stop(SLEEP_FADE_SECONDS);
      this.onChange?.(); // the UI shows "stopped" while the long fade plays out
      await fading;
      this.onChange?.();
    }, delayMs);
  }

  /**
   * Fade out the current mood. Resolves when the fade has finished.
   * `fadeOutSeconds` overrides the mood's own fade (the sleep timer uses a long one).
   */
  async stop(fadeOutSeconds) {
    const voice = this.voice;
    if (!voice) return;

    const fadeOut = fadeOutSeconds ?? (this.moods[voice.moodKey]?.ambient?.fadeOut || 3);
    this.voice = null;
    this.#clearSleepTimer();
    this.#retireVoice(voice, fadeOut);
    await new Promise((resolve) => setTimeout(resolve, fadeOut * 1000));
  }

  setMasterVolume(volumeDb) {
    this.masterVolumeValue = volumeDb;
    this.masterVolume?.volume.rampTo(volumeDb, 0.1);
  }

  /** Immediately release every audio node (used on unmount). */
  dispose() {
    this.#clearSleepTimer();
    this.onChange = null;
    if (this.voice) this.#disposeVoice(this.voice);
    this.voice = null;
    [...this.retiring].forEach((voice) => this.#disposeVoice(voice));
    this.masterVolume?.dispose();
    this.masterVolume = null;
    this.initPromise = null;
  }
}
