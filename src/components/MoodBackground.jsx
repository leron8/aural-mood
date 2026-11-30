import { Box } from '@chakra-ui/react';

/**
 * Full-screen background with one layer per mood. Only the selected layer is
 * visible; switching moods crossfades the layers' opacity, because CSS can't
 * animate between two different background-images.
 *
 * A mood with `photo` shows that image tinted by its `bgImage` gradient
 * (blended with `photoBlend`, default 'overlay'; use 'normal' with a
 * semi-transparent gradient to darken the photo);
 * otherwise the gradient alone is the background.
 */
export default function MoodBackground({ moods, selectedMood }) {
  return (
    <Box position="fixed" inset={0} zIndex={0} pointerEvents="none" aria-hidden="true">
      {Object.entries(moods).map(([key, mood]) => (
        <Box
          key={key}
          position="absolute"
          inset={0}
          bgImage={mood.photo ? `${mood.bgImage}, url('${mood.photo}')` : mood.bgImage}
          bgSize="cover"
          bgPosition="center"
          bgRepeat="no-repeat"
          style={{ backgroundBlendMode: mood.photo ? mood.photoBlend || 'overlay' : 'normal' }}
          opacity={key === selectedMood ? 1 : 0}
          transition="opacity 1.2s ease"
        />
      ))}
    </Box>
  );
}
