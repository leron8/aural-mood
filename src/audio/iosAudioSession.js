/*
 * iOS plays Web Audio (Tone.js) as "ambient" sound: the silent mode switch
 * (the Action button on newer iPhones) mutes it completely. Two ways to opt
 * into "playback" audio, which ignores the silent switch like a music app:
 *
 * 1. navigator.audioSession.type = 'playback' (Safari 17+, Audio Session API).
 * 2. Fallback: keep a silent HTML <audio> element playing. Media playback
 *    switches the page's iOS audio session to "playback", and Web Audio
 *    follows. Needed where (1) is missing, e.g. some iOS in-app browsers.
 *
 * Both must be triggered from a user gesture (a tap on Play or a mood).
 *
 * "playback" audio is exclusive: when another app (e.g. a WhatsApp voice
 * note) starts audio, iOS interrupts ours. We must then let go completely
 * (see releasePlaybackAudioSession) or both apps can end up silent.
 *
 * The silent element plays on every platform, not just iOS: browsers only
 * route media keys, lock-screen controls and earphone gestures (Media
 * Session API, see useMediaControls) to a page with a playing media element;
 * Web Audio alone usually doesn't count.
 */

let silentAudio = null;
let pausingOnPurpose = false;
let interruptionHandler = null;

/** Called when iOS pauses our silent element because another app took the audio. */
export function onPlaybackInterrupted(handler) {
  interruptionHandler = handler;
}

/**
 * Ten seconds of 8-bit mono silence as a WAV blob URL (~80 KB). Some browsers
 * (Chrome on Android) ignore very short media for the media notification.
 */
function createSilentWavUrl() {
  const sampleRate = 8000;
  const samples = sampleRate * 10;
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const writeString = (offset, text) =>
    [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128); // 128 = silence for 8-bit PCM

  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

/** Call synchronously inside a tap handler, before starting Web Audio. */
export function enablePlaybackAudioSession() {
  if (navigator.audioSession) {
    try {
      navigator.audioSession.type = 'playback';
    } catch {
      // read-only or unsupported value: rely on the fallback below
    }
  }

  if (!silentAudio) {
    silentAudio = document.createElement('audio');
    silentAudio.src = createSilentWavUrl();
    silentAudio.loop = true;
    silentAudio.setAttribute('playsinline', '');
    silentAudio.setAttribute('x-webkit-airplay', 'deny');
    silentAudio.addEventListener('pause', () => {
      // 'pause' is dispatched asynchronously, so the flag is cleared here.
      if (pausingOnPurpose) {
        pausingOnPurpose = false;
        return;
      }
      // iOS (another app took the audio) or Android (lost audio focus, e.g. a call).
      interruptionHandler?.();
    });
  }
  silentAudio.play().catch(() => {
    // Not allowed outside a gesture; the next tap will retry.
  });
}

/**
 * Give the audio back to iOS once nothing is playing or after an interruption,
 * so other apps can play and Safari doesn't try to resume our silent element.
 */
export function releasePlaybackAudioSession() {
  if (silentAudio && !silentAudio.paused) {
    pausingOnPurpose = true;
    silentAudio.pause();
  }
  if (navigator.audioSession) {
    try {
      navigator.audioSession.type = 'auto';
    } catch {
      // ignore
    }
  }
}
