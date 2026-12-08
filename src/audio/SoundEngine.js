import * as Tone from 'tone';
import {
  enablePlaybackAudioSession,
  onPlaybackInterrupted,
  releasePlaybackAudioSession,
} from './iosAudioSession.js';
import buildOcean from './recipes/ocean.js';
import buildRain from './recipes/rain.js';
import buildWind from './recipes/wind.js';
import buildFire from './recipes/fire.js';
import buildForest from './recipes/forest.js';
import GuidePlayer from './GuidePlayer.js';

const SILENT_DB = -80;
const CROSSFADE_SECONDS = 2.5;
const FILE_SWAP_SECONDS = 1.5; // synth stand-in -> loaded recording
const SLEEP_FADE_SECONDS = 45; // slow fade when the sleep timer ends
const DUCK_GAIN = 0.45; // ambience level (about -7 dB) while the voice guide speaks

// Synthesized ambiences by `ambient.source`; anything else is plain filtered noise.
const RECIPES = {
  ocean: buildOcean,
  rain: buildRain,
  wind: buildWind,
  fire: buildFire,
  forest: buildForest,
};

/*
 * Audio graph for one mood ("voice"):
 *
 *   ambient: Player (looped file)  -> Volume(level) -┐
 *        or: Noise -> Filter (synth) -> Volume(level) -┤
 *                                                     ├-> Volume(fader) -> master -> speakers
 *   tone:    Oscillator           -> Volume(level) ---┘
 *            (or a Gain swept by a volume LFO, see buildVolumeLfo)
 *
 * When a mood has `ambient.soundUrl`, the file is looped. Until it has
 * loaded, or if it fails to load, the synthesized noise plays instead, so
 * the app never goes silent because of a missing or broken file.
 *
 * LFOs may drive a layer's `level` (or filter / frequency), but never the
 * `fader`. Fades and crossfades only touch the fader, so an LFO can't
 * override a fade-out (that used to leave tones audible after Stop).
 */

/**
 * A gain stage that an LFO sweeps between `lfo.min` and `lfo.max` dB.
 *
 * The LFO can't drive a Volume node directly: when a signal is connected to a
 * parameter, Tone first resets that parameter to 0, and on a decibel
 * parameter 0 means full volume, so the sweep ended up on top of 0 dB (a
 * -34 dB tone played at almost full scale). A linear gain resets to silence
 * instead, so the LFO alone sets the level.
 */
function buildVolumeLfo(voice, lfo) {
  const gain = voice.track(new Tone.Gain(0));
  const mod = voice.track(new Tone.LFO(lfo.rate, Tone.dbToGain(lfo.min), Tone.dbToGain(lfo.max)));
  mod.connect(gain.gain);
  mod.start();
  return { gain, nodes: [gain, mod] };
}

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
    this.ambientBus = null; // every voice goes through it, so the guide can duck them
    this.guide = null; // GuidePlayer, created on first use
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
    this.ambientBus = new Tone.Gain(1).connect(this.masterVolume);
    document.addEventListener('visibilitychange', this.#handleVisibilityChange);
    Tone.getContext().on('statechange', this.#handleContextStateChange);
    onPlaybackInterrupted(this.#handleInterruption);
  }

  /*
   * Another app (a call, a WhatsApp voice note, Music...) took the audio:
   * iOS moves the AudioContext to "interrupted"/"suspended" and pauses our
   * silent element. Stop like a music app would, instead of looking like we're
   * still playing in silence, and release the audio session so the other app
   * can play. Tapping Play starts again.
   */
  #handleContextStateChange = (state) => {
    if (state !== 'running') this.#handleInterruption();
  };

  #handleInterruption = () => {
    if (!this.voice && this.retiring.size === 0) return;
    this.stopGuide();
    this.#clearSleepTimer();
    if (this.voice) this.#disposeVoice(this.voice);
    this.voice = null;
    [...this.retiring].forEach((voice) => this.#disposeVoice(voice));
    releasePlaybackAudioSession();
    this.onChange?.();
  };

  /**
   * Browsers (iOS especially) suspend or "interrupt" the AudioContext when the
   * app goes to the background, the screen locks or a call comes in. Resume it
   * on every Play, not just the first one, or the app stays silent until reload.
   */
  #resumeContext() {
    if (Tone.getContext().state !== 'running') {
      Tone.start().catch((error) => console.warn('Could not resume audio:', error));
    }
  }

  // Coming back to the app while a mood is "playing": try to resume without a tap.
  #handleVisibilityChange = () => {
    if (document.visibilityState === 'visible' && this.voice) {
      this.#resumeContext();
    }
  };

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

  /** Synthesized ambience, chosen by `ambient.source` (see RECIPES). */
  #buildSynthAmbient(voice, ambient) {
    const recipe = RECIPES[ambient.source];
    if (recipe) return recipe(voice, ambient);
    return this.#buildNoiseAmbient(voice, ambient);
  }

  /** Filtered noise, optionally LFO-modulated. */
  #buildNoiseAmbient(voice, ambient) {
    const noise = voice.track(new Tone.Noise(ambient.noiseType || 'pink'));
    const filter = voice.track(
      new Tone.Filter({
        type: ambient.filterType || 'lowpass',
        frequency: ambient.filterFrequency || 800,
        rolloff: -12,
      })
    );
    const lfoNodes = [];
    let swell = null;
    if (ambient.lfo?.target === 'volume') {
      // The LFO sets the level (min..max dB); `level` stays at 0 dB for crossfades.
      const volumeLfo = buildVolumeLfo(voice, ambient.lfo);
      swell = volumeLfo.gain;
      lfoNodes.push(...volumeLfo.nodes);
    } else if (ambient.lfo?.target === 'filterFrequency') {
      const lfo = voice.track(new Tone.LFO(ambient.lfo.rate, ambient.lfo.min, ambient.lfo.max));
      lfo.connect(filter.frequency);
      lfo.start();
      lfoNodes.push(lfo);
    }
    const level = voice.track(
      new Tone.Volume(swell ? 0 : (ambient.synthVolume ?? ambient.volume ?? -18))
    );
    noise.chain(filter, ...(swell ? [swell] : []), level, voice.fader);
    noise.start();
    return { level, nodes: [noise, filter, level, ...lfoNodes] };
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
    voice.fader.connect(this.ambientBus);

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
      if (tone.lfo?.target === 'volume') {
        // The LFO sets the tone's level (min..max dB) instead of `tone.volume`.
        osc.chain(buildVolumeLfo(voice, tone.lfo).gain, voice.fader);
      } else {
        const toneLevel = voice.track(new Tone.Volume(tone.volume ?? -28));
        osc.chain(toneLevel, voice.fader);
        if (tone.lfo?.target === 'frequency') {
          const lfo = voice.track(new Tone.LFO(tone.lfo.rate, tone.lfo.min, tone.lfo.max));
          lfo.connect(osc.frequency);
          lfo.start();
        }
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

    // Both must run synchronously inside the tap that called playMood.
    enablePlaybackAudioSession(); // iOS: play even with the silent switch on
    this.#resumeContext();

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

  /**
   * Where the playing mood is in its breathing rhythm, for the visual pacer:
   * { phase: 'in' | 'out', progress: 0..1, seconds } or null when the mood
   * doesn't breathe (only wind with `breathe` does, see recipes/wind.js).
   */
  getBreath() {
    const phases = this.voice?.breath;
    if (!phases) return null;
    const now = Tone.getContext().currentTime;
    const current = phases.find((phase) => phase.start <= now && now < phase.end);
    if (!current) return null;
    const seconds = current.end - current.start;
    return { phase: current.phase, progress: (now - current.start) / seconds, seconds };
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
    this.stopGuide();
    this.#clearSleepTimer();
    this.#retireVoice(voice, fadeOut);
    await new Promise((resolve) => setTimeout(resolve, fadeOut * 1000));
    if (!this.voice) releasePlaybackAudioSession();
  }

  setMasterVolume(volumeDb) {
    this.masterVolumeValue = volumeDb;
    this.masterVolume?.volume.rampTo(volumeDb, 0.1);
  }

  /**
   * Speak a voice guide (see audio/guides) over whatever is playing, from the
   * start. `onCaption(text | null)` follows the phrase being spoken.
   */
  startGuide(guide, language, onCaption) {
    if (!this.masterVolume) return;
    this.guide ??= new GuidePlayer({ output: this.masterVolume, duck: this.#duck });
    this.guide.start(guide, language, onCaption);
  }

  stopGuide() {
    this.guide?.stop();
  }

  #duck = (on) => {
    // Dip quickly under the voice, come back slowly after it.
    this.ambientBus?.gain.rampTo(on ? DUCK_GAIN : 1, on ? 0.8 : 2.5);
  };

  /** Immediately release every audio node (used on unmount). */
  dispose() {
    this.stopGuide();
    this.guide = null;
    this.#clearSleepTimer();
    this.onChange = null;
    if (this.voice) this.#disposeVoice(this.voice);
    this.voice = null;
    [...this.retiring].forEach((voice) => this.#disposeVoice(voice));
    this.ambientBus?.dispose();
    this.ambientBus = null;
    this.masterVolume?.dispose();
    this.masterVolume = null;
    this.initPromise = null;
    document.removeEventListener('visibilitychange', this.#handleVisibilityChange);
    Tone.getContext().off('statechange', this.#handleContextStateChange);
    onPlaybackInterrupted(null);
    releasePlaybackAudioSession();
  }
}
