import { chakra, shouldForwardProp } from '@chakra-ui/react';
import { AnimatePresence, isValidMotionProp, motion } from 'framer-motion';

// A Chakra box that also takes framer-motion props (animate, exit...).
const MotionBox = chakra(motion.div, {
  shouldForwardProp: (prop) => isValidMotionProp(prop) || shouldForwardProp(prop),
});

const EASE = [0.4, 0, 0.2, 1];
export const FOLD_SECONDS = 0.45;
// Having an onUpdate listener makes framer-motion animate opacity itself
// instead of handing it to the browser (WAAPI). With WAAPI, the inline
// opacity stays at its starting 0 during the fade and showed through for one
// frame when the fade-in finished: a visible blink.
const RUN_IN_JS = () => {};

/**
 * Fades and folds its children open when `show` turns on and closed when it
 * turns off. Extra props go to the folding box (keep spacing inside it, so
 * nothing is left behind when it closes).
 */
export default function Fold({ show, id, children, ...boxProps }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <MotionBox
          key={id}
          overflow="hidden"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: FOLD_SECONDS, ease: EASE }}
          onUpdate={RUN_IN_JS}
          {...boxProps}
        >
          {children}
        </MotionBox>
      )}
    </AnimatePresence>
  );
}
