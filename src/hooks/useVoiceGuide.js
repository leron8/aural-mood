import { useEffect, useState } from 'react';
import { GUIDES } from '../audio/guides/index.js';

const STORAGE_KEY = 'auralmood:voiceGuide';

function loadEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * The voice guide on/off choice (remembered between sessions, off by
 * default) and its captions. The guide runs while `active` and the playing
 * mood has one (`"guide"` in moods.json); it starts from the beginning each
 * time and stops on Stop, on a mood without a guide, or when switched off.
 */
export default function useVoiceGuide({ active, guideId, language, startGuide, stopGuide }) {
  const [enabled, setEnabledState] = useState(loadEnabled);
  const [caption, setCaption] = useState(null);
  const guide = guideId ? GUIDES[guideId] : null;
  const running = Boolean(active && enabled && guide);

  useEffect(() => {
    if (!running) return undefined;
    startGuide(guide, language, setCaption);
    return () => {
      stopGuide();
      setCaption(null);
    };
  }, [running, guide, language, startGuide, stopGuide]);

  const setEnabled = (value) => {
    setEnabledState(value);
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Not persisted; still applies for this visit.
    }
  };

  return { enabled, setEnabled, running, caption };
}
