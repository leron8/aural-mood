import { useEffect, useMemo, useState } from 'react';
import { Box, Container, Heading, Text, VStack } from '@chakra-ui/react';
import { auth, firestore } from './firebase.js';
import { signInAnonymously } from 'firebase/auth';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import useAudioEngine from './hooks/useAudioEngine.js';
import moods from './audio/moods.json';
import MoodSelector from './components/MoodSelector.jsx';
import SoundScene from './components/SoundScene.jsx';
import ParticlesBackground from './components/ParticlesBackground.jsx';
import MoodBackground from './components/MoodBackground.jsx';
import SleepTimer from './components/SleepTimer.jsx';
import MoodCheckin from './components/MoodCheckin.jsx';
import useMoodCheckin from './hooks/useMoodCheckin.js';
import LanguageSelector from './components/LanguageSelector.jsx';
import { useI18n } from './i18n/context.js';

function getInitialMood() {
  const lastMood = localStorage.getItem('auralmood:lastMood');
  return lastMood && moods[lastMood] ? lastMood : 'calm';
}

function App() {
  const [selectedMood, setSelectedMood] = useState(getInitialMood);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const {
    isLoading,
    isPlaying,
    playMood,
    stop,
    volume,
    setVolume,
    sleepMinutes,
    setSleepMinutes,
    sleepEndsAt,
    playSession,
  } = useAudioEngine(moods);
  const { t } = useI18n();
  // Same mood data with label/description in the current language (keys stay in English).
  const localizedMoods = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(moods).map(([key, data]) => [
          key,
          { ...data, label: t(`moods.${key}.label`), description: t(`moods.${key}.description`) },
        ])
      ),
    [t]
  );
  const mood = localizedMoods[selectedMood] || localizedMoods.calm;
  const checkin = useMoodCheckin({ playSession, moodKey: selectedMood });

  useEffect(() => {
    if (!auth) {
      return;
    }

    signInAnonymously(auth).catch((error) => {
      console.warn('Firebase anonymous sign-in failed', error);
    });
  }, []);

  // Log how long the page was open. `pagehide` fires when the tab is closed,
  // reloaded or navigated away (an unmount cleanup never runs in those cases).
  // The write is best-effort: the browser may kill the page before it lands.
  useEffect(() => {
    const sessionStart = Date.now();
    let logged = false;

    const logSessionDuration = () => {
      if (logged || !firestore || !auth?.currentUser) {
        return;
      }
      logged = true;
      const durationSeconds = Math.max(1, Math.round((Date.now() - sessionStart) / 1000));
      addDoc(collection(firestore, 'sessionDuration'), {
        durationSeconds,
        createdAt: serverTimestamp(),
      }).catch(() => {
        // Firestore logging is best-effort for the MVP.
      });
    };

    window.addEventListener('pagehide', logSessionDuration);
    return () => window.removeEventListener('pagehide', logSessionDuration);
  }, []);

  const logMoodUsage = async (moodKey) => {
    if (!firestore || !auth?.currentUser) {
      return;
    }

    try {
      await addDoc(collection(firestore, 'moodUsage'), {
        mood: moodKey,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('Mood usage analytics failed', error);
    }
  };

  const handleMoodSelect = async (moodKey) => {
    setSelectedMood(moodKey);
    localStorage.setItem('auralmood:lastMood', moodKey);
    await playMood(moodKey);
    logMoodUsage(moodKey);
  };

  const handleToggle = async () => {
    setIsTransitioning(true);
    try {
      if (isPlaying) {
        await stop();
      } else {
        await playMood(selectedMood);
        logMoodUsage(selectedMood);
      }
    } finally {
      setIsTransitioning(false);
    }
  };

  return (
    <Box minH="100vh" position="relative" overflow="hidden" bg="#06121f" color="white">
      <MoodBackground moods={moods} selectedMood={selectedMood} />
      <ParticlesBackground mood={mood} moodKey={selectedMood} isPlaying={isPlaying} />
      <Container maxW="6xl" py={{ base: 10, md: 14 }} position="relative" zIndex={2}>
        <VStack spacing={8} align="stretch">
          <VStack spacing={4} align="center" textAlign="center" color="white">
            <Heading size="2xl">AuralMood</Heading>
            <MoodSelector moods={localizedMoods} selectedMood={selectedMood} onSelect={handleMoodSelect} />
          </VStack>
          <SoundScene
            mood={mood}
            isPlaying={isPlaying}
            onToggle={handleToggle}
            isLoading={isLoading}
            volume={volume}
            onVolumeChange={setVolume}
            isTransitioning={isTransitioning}
          >
            <VStack spacing={4} align="stretch">
              <SleepTimer minutes={sleepMinutes} onChange={setSleepMinutes} endsAt={sleepEndsAt} />
              <MoodCheckin prompt={checkin.prompt} onAnswer={checkin.answer} onDismiss={checkin.dismiss} />
            </VStack>
          </SoundScene>
          <Text fontSize="xs" color="whiteAlpha.700" textAlign="center" maxW="560px" mx="auto">
            {t('disclaimer')}
          </Text>
          <LanguageSelector />
        </VStack>
      </Container>
    </Box>
  );
}

export default App;
