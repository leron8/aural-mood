import { useEffect, useState } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { auth, firestore } from '../firebase.js';

// Sessions shorter than this don't get the "after" question (quick tests, misclicks).
const MIN_SESSION_SECONDS = 60;
// How long the "thanks" message stays after the last answer.
const THANKS_MS = 5000;

function newSessionId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function saveCheckin(data) {
  const uid = auth?.currentUser?.uid;
  if (!firestore || !uid) return;
  addDoc(collection(firestore, 'moodCheckins'), {
    ...data,
    uid,
    createdAt: serverTimestamp(),
  }).catch((error) => console.warn('Mood check-in failed', error));
}

/**
 * Before/after mood check-in around a listening session (see playSession in
 * useAudioEngine). Audio never waits for the answer: the "before" question
 * appears once sound is already playing, and the "after" question only if
 * "before" was answered, so people who skip aren't asked twice.
 *
 * Each answer is its own create-only Firestore doc; pair them by sessionId.
 *
 * prompt: null | { phase: 'before' | 'after' } | { phase: 'thanks', before, after }
 */
export default function useMoodCheckin({ playSession, moodKey }) {
  const [prompt, setPrompt] = useState(null);
  // { id, before } once the "before" question is answered for this session.
  const [checkin, setCheckin] = useState(null);
  const [seenSession, setSeenSession] = useState(playSession);

  // React to sessions starting/ending during render (no effect, no extra paint).
  if (playSession !== seenSession) {
    setSeenSession(playSession);
    if (playSession && !playSession.endedAt) {
      setCheckin(null);
      setPrompt({ phase: 'before' });
    } else if (playSession) {
      const seconds = (playSession.endedAt - playSession.startedAt) / 1000;
      const askAfter = checkin !== null && seconds >= MIN_SESSION_SECONDS;
      setPrompt(askAfter ? { phase: 'after' } : null);
    }
  }

  useEffect(() => {
    if (prompt?.phase !== 'thanks') return undefined;
    const timeout = setTimeout(() => setPrompt(null), THANKS_MS);
    return () => clearTimeout(timeout);
  }, [prompt]);

  const answer = (score) => {
    if (prompt?.phase === 'before') {
      const id = newSessionId();
      saveCheckin({ sessionId: id, phase: 'before', score, mood: moodKey });
      setCheckin({ id, before: score });
      setPrompt(null);
    } else if (prompt?.phase === 'after' && checkin && playSession?.endedAt) {
      const seconds = Math.round((playSession.endedAt - playSession.startedAt) / 1000);
      saveCheckin({
        sessionId: checkin.id,
        phase: 'after',
        score,
        mood: moodKey,
        durationSeconds: Math.min(Math.max(seconds, 1), 86400),
      });
      setPrompt({ phase: 'thanks', before: checkin.before, after: score });
      setCheckin(null);
    }
  };

  const dismiss = () => {
    if (prompt?.phase === 'after') setCheckin(null);
    setPrompt(null);
  };

  return { prompt, answer, dismiss };
}
