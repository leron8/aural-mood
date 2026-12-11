import { useState } from 'react';
import { Box, Container, Heading, Text, VStack } from '@chakra-ui/react';
import { LayoutGroup, MotionConfig, motion } from 'framer-motion';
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
import useMediaControls from './hooks/useMediaControls.js';
import LanguageSelector from './components/LanguageSelector.jsx';
import InstallApp from './components/InstallApp.jsx';
import FeedbackButton from './components/FeedbackButton.jsx';
import BreathingPacer from './components/BreathingPacer.jsx';
import Fold from './components/Fold.jsx';
import { VoiceGuideCaption, VoiceGuideToggle } from './components/VoiceGuide.jsx';
import useVoiceGuide from './hooks/useVoiceGuide.js';
import { useI18n } from './i18n/context.js';

// Animates its position when the mood list above it changes size.
const MotionDiv = motion.div;

function getInitialMood() {
  const lastMood = localStorage.getItem('auralmood:lastMood');
  return lastMood && moods[lastMood] ? lastMood : 'calm';
}

function App() {
  const [selectedMood, setSelectedMood] = useState(getInitialMood);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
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
    getBreath,
    currentMood,
    startGuide,
    stopGuide,
  } = useAudioEngine(moods);
  const { t, language } = useI18n();
  const { logMoodUsage } = useAnalytics();
  const localizedMoods = useLocalizedMoods(moods);
  const mood = localizedMoods[selectedMood] || localizedMoods.calm;
  const checkin = useMoodCheckin({ playSession, moodKey: selectedMood });
  // Focus on the playing mood. The engine only reports "stopped" once the
  // fade-out ends, so leave focus as soon as Stop is pressed instead.
  const isFocused = isPlaying && !isStopping;
  // Moods whose wind follows a breathing pace get a visual pacer while playing.
  const breathes = Boolean(moods[selectedMood]?.ambient.wind?.breathe);
  const voiceGuide = useVoiceGuide({
    active: isFocused,
    guideId: moods[currentMood]?.guide,
    language,
    startGuide,
    stopGuide,
  });

  const handleMoodSelect = async (moodKey) => {
    setSelectedMood(moodKey);
    localStorage.setItem('auralmood:lastMood', moodKey);
    await playMood(moodKey);
    logMoodUsage(moodKey);
  };

  const handleToggle = async () => {
    // Media keys and Space can fire mid-fade; one transition at a time.
    if (isTransitioning || isLoading) return;
    setIsTransitioning(true);
    try {
      if (isPlaying) {
        setIsStopping(true);
        try {
          await stop();
        } finally {
          setIsStopping(false);
        }
      } else {
        await playMood(selectedMood);
        logMoodUsage(selectedMood);
      }
    } finally {
      setIsTransitioning(false);
    }
  };

  // Next/previous mood, for earphone gestures and media keys while playing.
  const moodKeys = Object.keys(moods);
  const stepMood = (step) => {
    const index = moodKeys.indexOf(selectedMood);
    handleMoodSelect(moodKeys[(index + step + moodKeys.length) % moodKeys.length]);
  };
  useMediaControls({
    isPlaying,
    title: `${mood.emoji} ${mood.label}`,
    onToggle: handleToggle,
    onNext: () => stepMood(1),
    onPrevious: () => stepMood(-1),
  });

  return (
    <Box minH="100vh" position="relative" overflow="hidden" bg="#06121f" color="white">
      <MoodBackground moods={moods} selectedMood={selectedMood} />
      <ParticlesBackground mood={mood} moodKey={selectedMood} isPlaying={isPlaying} />
      {/* Respect the OS "reduce motion" setting; LayoutGroup lets the page below
          glide (rather than jump) when the mood list shrinks or grows. */}
      <MotionConfig reducedMotion="user">
        <LayoutGroup>
          <Container maxW="6xl" py={{ base: 10, md: 14 }} position="relative" zIndex={2}>
            <VStack spacing={8} align="stretch">
              {/* No spacing here: the mood selector carries its own, so it folds away cleanly. */}
              <VStack spacing={0} align="center" textAlign="center" color="white">
                <Heading size="2xl">AuralMood</Heading>
                <MoodSelector
                  moods={localizedMoods}
                  selectedMood={selectedMood}
                  onSelect={handleMoodSelect}
                  focused={isFocused}
                />
                {/* Takes the mood list's place while a breathing mood plays. */}
                <Fold show={isFocused && breathes} id="breathing-pacer" width="100%">
                  <BreathingPacer getBreath={getBreath} color={mood.color} />
                </Fold>
                {/* Captions take the mood list's place while the guide speaks. */}
                <Fold show={voiceGuide.running} id="guide-captions" width="100%">
                  <VoiceGuideCaption text={voiceGuide.caption} />
                </Fold>
              </VStack>
              <MotionDiv layout="position" transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}>
                <VStack spacing={8} align="stretch">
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
                      {moods[selectedMood]?.guide && (
                        <VoiceGuideToggle enabled={voiceGuide.enabled} onChange={voiceGuide.setEnabled} />
                      )}
                      <MoodCheckin prompt={checkin.prompt} onAnswer={checkin.answer} onDismiss={checkin.dismiss} />
                    </VStack>
                  </SoundScene>
                  <Text fontSize="xs" color="whiteAlpha.700" textAlign="center" maxW="560px" mx="auto">
                    {t('disclaimer')}
                  </Text>
                  <LanguageSelector />
                  <InstallApp />
                </VStack>
              </MotionDiv>
            </VStack>
          </Container>
        </LayoutGroup>
      </MotionConfig>
      <FeedbackButton />
    </Box>
  );
}

export default App;
