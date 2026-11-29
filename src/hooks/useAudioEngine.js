import { useEffect, useRef, useState } from 'react';
import SoundEngine from '../audio/SoundEngine.js';

const STORAGE_KEY = 'auralmood:volume';
const DEFAULT_VOLUME = 0; // 0 dB (full volume)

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

  const getEngine = () => {
    if (!engineRef.current) {
      engineRef.current = new SoundEngine(moodData);
      engineRef.current.setMasterVolume(volume);
    }
    return engineRef.current;
  };

  const syncState = (engine) => {
    setIsPlaying(engine.isPlaying);
    setCurrentMood(engine.currentMood);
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

  return {
    isLoading,
    currentMood,
    isPlaying,
    volume,
    setVolume,
    playMood,
    stop,
  };
}
