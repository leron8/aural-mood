import { useCallback, useEffect, useRef, useState } from 'react';
import SoundEngine from '../audio/SoundEngine.js';

const STORAGE_KEY = 'auralmood:volume';
const DEFAULT_VOLUME = 0; // 0 dB (full volume)
const SLEEP_STORAGE_KEY = 'auralmood:sleepMinutes';

/**
 * React wrapper around a single SoundEngine. The engine is the source of
 * truth for what is playing; React state is re-synced from it after every
 * operation, so it can't drift (e.g. a Play pressed during a Stop fade).
 */
export default function useAudioEngine(moodData) {
  const engineRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMood, setCurrentMood] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [sleepEndsAt, setSleepEndsAt] = useState(null);
  // { startedAt, endedAt } of the current or last listening session. Switching
  // moods while playing keeps the same session; any stop (button, sleep timer,
  // iOS interruption) ends it.
  const [playSession, setPlaySession] = useState(null);
  const playSessionRef = useRef(null);
  const [sleepMinutes, setSleepMinutesState] = useState(
    () => Number(localStorage.getItem(SLEEP_STORAGE_KEY)) || 0
  );
  const [volume, setVolumeState] = useState(() => {
    const savedVolume = localStorage.getItem(STORAGE_KEY);
    return savedVolume !== null ? parseFloat(savedVolume) : DEFAULT_VOLUME;
  });

  // Release every audio node when the app unmounts.
  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const syncState = (engine) => {
    setIsPlaying(engine.isPlaying);
    setCurrentMood(engine.currentMood);
    setSleepEndsAt(engine.sleepEndsAt);

    const session = playSessionRef.current;
    const isOpen = session && !session.endedAt;
    if (engine.isPlaying !== Boolean(isOpen)) {
      playSessionRef.current = engine.isPlaying
        ? { startedAt: Date.now(), endedAt: null }
        : { ...session, endedAt: Date.now() };
      setPlaySession(playSessionRef.current);
    }
  };

  const getEngine = () => {
    if (!engineRef.current) {
      const engine = new SoundEngine(moodData);
      engine.setMasterVolume(volume);
      engine.setSleepTimer(sleepMinutes);
      // The sleep timer stops playback without a click: re-sync React state then.
      engine.onChange = () => syncState(engine);
      engineRef.current = engine;
    }
    return engineRef.current;
  };

  const setSleepMinutes = (minutes) => {
    setSleepMinutesState(minutes);
    localStorage.setItem(SLEEP_STORAGE_KEY, String(minutes));
    const engine = engineRef.current;
    if (engine) {
      engine.setSleepTimer(minutes);
      syncState(engine);
    }
  };

  const setVolume = (newVolume) => {
    setVolumeState(newVolume);
    localStorage.setItem(STORAGE_KEY, newVolume.toString());
    engineRef.current?.setMasterVolume(newVolume);
  };

  /** Call from a click/tap handler: the first call unlocks browser audio. */
  const playMood = async (moodKey) => {
    const engine = getEngine();
    if (!engine.isInitialized) setIsLoading(true);
    try {
      await engine.playMood(moodKey);
    } catch (error) {
      console.warn('Failed to play mood:', error);
    } finally {
      setIsLoading(false);
      syncState(engine);
    }
  };

  const stop = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      await engine.stop();
    } catch (error) {
      console.warn('Failed to stop audio:', error);
    } finally {
      syncState(engine);
    }
  };

  // Read every animation frame by the breathing pacer, so not React state.
  const getBreath = useCallback(() => engineRef.current?.getBreath() ?? null, []);
  // Stable, so effects that start/stop the guide don't re-run every render.
  const startGuide = useCallback(
    (guide, language, onCaption) => engineRef.current?.startGuide(guide, language, onCaption),
    []
  );
  const stopGuide = useCallback(() => engineRef.current?.stopGuide(), []);

  return {
    isLoading,
    currentMood,
    isPlaying,
    volume,
    setVolume,
    sleepMinutes,
    setSleepMinutes,
    sleepEndsAt,
    playSession,
    playMood,
    stop,
    getBreath,
    startGuide,
    stopGuide,
  };
}
