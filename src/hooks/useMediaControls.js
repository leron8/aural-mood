import { useEffect, useRef } from 'react';

const ARTWORK = [
  { src: '/web-app-manifest-192x192.png', sizes: '192x192', type: 'image/png' },
  { src: '/web-app-manifest-512x512.png', sizes: '512x512', type: 'image/png' },
];

/** Elements where Space already means something (typing, pressing, sliding). */
function isInteractive(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, button, a, [contenteditable="true"], [role="slider"], [role="radio"], [role="button"]'
    )
  );
}

/**
 * Lets the user play/stop without touching the screen:
 *
 * - Media Session API: hardware media keys, the lock screen / notification
 *   controls, and earphone gestures (AirPods tap or press, wired headset
 *   button). Single press = play/stop; "next/previous track" (AirPods
 *   double/triple tap) switches mood while playing.
 * - Keyboard: Space toggles play/stop, unless focus is on a control that
 *   already uses Space.
 *
 * Browsers only route these to a page that is playing a media element; the
 * silent element in iosAudioSession.js takes care of that.
 *
 * `onToggle`, `onNext` and `onPrevious` may change every render; the latest
 * versions are always used.
 */
export default function useMediaControls({ isPlaying, title, onToggle, onNext, onPrevious }) {
  const handlers = useRef({ isPlaying, onToggle, onNext, onPrevious });
  useEffect(() => {
    handlers.current = { isPlaying, onToggle, onNext, onPrevious };
  });

  // Register the media actions once.
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session) return undefined;

    const play = () => {
      if (!handlers.current.isPlaying) handlers.current.onToggle();
    };
    const stop = () => {
      if (handlers.current.isPlaying) handlers.current.onToggle();
    };
    const actions = {
      play,
      pause: stop,
      stop,
      nexttrack: () => handlers.current.isPlaying && handlers.current.onNext(),
      previoustrack: () => handlers.current.isPlaying && handlers.current.onPrevious(),
    };
    for (const [action, handler] of Object.entries(actions)) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Action not supported by this browser.
      }
    }
    return () => {
      for (const action of Object.keys(actions)) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // What the lock screen / notification shows.
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session) return;
    session.playbackState = isPlaying ? 'playing' : 'paused';
    if (typeof window.MediaMetadata === 'function') {
      session.metadata = new window.MediaMetadata({ title, artist: 'AuralMood', artwork: ARTWORK });
    }
  }, [isPlaying, title]);

  // Space bar.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isInteractive(event.target)) return;
      event.preventDefault(); // don't scroll the page
      handlers.current.onToggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
