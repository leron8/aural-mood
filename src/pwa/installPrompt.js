/**
 * Install support for the PWA.
 *
 * Chrome, Edge, Samsung Internet and other Chromium browsers fire
 * `beforeinstallprompt` when the app can be installed; keeping that event lets
 * our own button open the browser's install dialog. Safari (iOS and macOS) and
 * Firefox never fire it, so for those we show step-by-step instructions.
 *
 * The event can fire before React mounts, so the listener lives at module
 * level and components subscribe to changes.
 */

let deferredPrompt = null;
let installed = isStandalone();
const listeners = new Set();
// Same object until something changes (what useSyncExternalStore expects).
let state = { canPrompt: false, installed };

function notify() {
  state = { canPrompt: Boolean(deferredPrompt), installed };
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Stop the browser's own mini-infobar; we show our button instead.
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });
}

/** True when running as the installed app (home screen, dock, taskbar). */
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    // iOS Safari's own flag.
    window.navigator.standalone === true
  );
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getInstallState() {
  return state;
}

/** Opens the browser's install dialog. Resolves to true if the user accepted. */
export async function promptInstall() {
  if (!deferredPrompt) return false;
  const event = deferredPrompt;
  // The event can only be used once.
  deferredPrompt = null;
  notify();
  event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

/**
 * Which instructions fit this device best. Returns one of
 * 'ios' | 'android' | 'mac-safari' | 'desktop'.
 */
export function detectPlatform() {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch support gives it away.
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua);
  if (/Macintosh/.test(ua) && isSafari) return 'mac-safari';
  return 'desktop';
}
