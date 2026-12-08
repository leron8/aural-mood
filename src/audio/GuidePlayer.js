import * as Tone from 'tone';
import { guideLanguage } from './guides/index.js';

const SPEECH_RATE = 0.85; // browser speech fallback: slower, calmer
const WORDS_PER_SECOND = 2.2; // rough speaking pace, for the safety timeouts

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** Fetch and decode one recording; null if it's missing or not audio. */
async function loadRecording(url) {
  try {
    const response = await fetch(url);
    // A missing file comes back as the app's index.html (hosting rewrite).
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !type.startsWith('audio/')) return null;
    const audio = await Tone.getContext().decodeAudioData(await response.arrayBuffer());
    return new Tone.ToneAudioBuffer(audio);
  } catch {
    return null;
  }
}

/**
 * Speaks a guide's phrases one after another, with its pauses in between,
 * over the ambience. While a phrase is spoken the ambience is ducked (`duck`)
 * and its text is passed to `onCaption`.
 *
 * Recordings play through `output` (the master volume, so the volume slider
 * applies). If a language has no recordings yet, the browser's speech engine
 * reads the text instead; its loudness follows the system volume only.
 */
export default class GuidePlayer {
  constructor({ output, duck }) {
    this.output = output;
    this.duck = duck;
    this.run = null;
  }

  start(guide, language, onCaption) {
    this.stop();
    const run = { cancelled: false, player: null, onCaption };
    this.run = run;
    this.#play(run, guide, guideLanguage(guide, language)).catch((error) => {
      console.warn('Voice guide stopped:', error);
      this.#finish(run);
    });
  }

  stop() {
    const run = this.run;
    if (!run) return;
    run.cancelled = true;
    this.run = null;
    this.#finish(run);
  }

  #finish(run) {
    if (run.player) {
      run.player.stop();
      run.player.dispose();
      run.player = null;
    }
    if (run.speaking) window.speechSynthesis?.cancel();
    run.onCaption?.(null);
    this.duck(false);
  }

  async #play(run, guide, language) {
    // Load every recording up front (small files); each phrase awaits its own.
    const recordings = guide.phrases.map((phrase) =>
      loadRecording(`${guide.audioPath}/${language}/${phrase.id}.mp3`)
    );
    await wait(guide.startDelay ?? 0);

    for (const [index, phrase] of guide.phrases.entries()) {
      if (run.cancelled) return;
      const text = phrase.text[language] ?? phrase.text.en;
      const recording = await recordings[index];
      if (run.cancelled) return;

      run.onCaption(text);
      this.duck(true);
      if (recording) {
        await this.#playRecording(run, recording);
      } else {
        await this.#speak(run, text, guide.voices[language]?.languageCode ?? language);
      }
      if (run.cancelled) return;
      this.duck(false);
      run.onCaption(null);
      await wait(phrase.pause ?? 0);
    }
    if (this.run === run) this.run = null;
  }

  #playRecording(run, buffer) {
    return new Promise((resolve) => {
      const player = new Tone.Player(buffer).connect(this.output);
      run.player = player;
      player.onstop = () => resolve();
      player.start();
      // onstop doesn't fire if the player is disposed first (stop()).
      setTimeout(resolve, (buffer.duration + 1) * 1000);
    }).finally(() => {
      if (run.player && !run.cancelled) {
        run.player.dispose();
        run.player = null;
      }
    });
  }

  /** Browser text-to-speech. Resolves when done, or after a safety timeout. */
  #speak(run, text, lang) {
    const estimate = text.split(/\s+/).length / WORDS_PER_SECOND / SPEECH_RATE;
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      return wait(estimate); // captions only
    }
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = SPEECH_RATE;
      utterance.pitch = 0.95;
      const voice = synth.getVoices().find((v) => v.lang.replace('_', '-').startsWith(lang.split('-')[0]));
      if (voice) utterance.voice = voice;
      const startedAt = performance.now();
      const done = () => {
        run.speaking = false;
        resolve();
      };
      utterance.onend = done;
      // No voice for the language, or speech blocked: keep the caption up
      // for about as long as it would have taken to say it.
      utterance.onerror = () => {
        const left = estimate - (performance.now() - startedAt) / 1000;
        setTimeout(done, Math.max(0, left) * 1000);
      };
      run.speaking = true;
      synth.speak(utterance);
      // Some browsers (iOS outside a tap, Linux without voices) never fire onend.
      setTimeout(done, (estimate * 2 + 5) * 1000);
    });
  }
}
