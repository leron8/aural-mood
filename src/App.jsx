import { useState } from 'react';
import { Box, Container, Heading, Text, VStack } from '@chakra-ui/react';
import useAudioEngine from './hooks/useAudioEngine.js';
import moods from './audio/moods.json';
import MoodSelector from './components/MoodSelector.jsx';
import SoundScene from './components/SoundScene.jsx';
import ParticlesBackground from './components/ParticlesBackground.jsx';
import MoodBackground from './components/MoodBackground.jsx';
import SleepTimer from './components/SleepTimer.jsx';
import MoodCheckin from './components/MoodCheckin.jsx';
import useMoodCheckin from './hooks/useMoodCheckin.js';
import useAnalytics from './hooks/useAnalytics.js';
import useLocalizedMoods from './hooks/useLocalizedMoods.js';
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
  const { logMoodUsage } = useAnalytics();
  const localizedMoods = useLocalizedMoods(moods);
  const mood = localizedMoods[selectedMood] || localizedMoods.calm;
  const checkin = useMoodCheckin({ playSession, moodKey: selectedMood });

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
