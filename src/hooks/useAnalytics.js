import { useCallback, useEffect } from 'react';
import { signInAnonymously } from 'firebase/auth';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { auth, firestore } from '../firebase.js';

/**
 * Anonymous Firebase sign-in plus best-effort usage analytics:
 * how long the page stays open, and which moods get played.
 * Returns `logMoodUsage(moodKey)`.
 */
export default function useAnalytics() {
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

  const logMoodUsage = useCallback(async (moodKey) => {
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
  }, []);

  return { logMoodUsage };
}
