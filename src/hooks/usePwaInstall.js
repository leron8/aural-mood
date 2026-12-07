import { useSyncExternalStore } from 'react';
import { getInstallState, promptInstall, subscribe } from '../pwa/installPrompt.js';

/** { canPrompt, installed, install() } for the install button. */
export default function usePwaInstall() {
  const state = useSyncExternalStore(subscribe, getInstallState);
  return { ...state, install: promptInstall };
}
