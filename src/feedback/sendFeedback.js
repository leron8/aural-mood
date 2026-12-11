import { signInAnonymously } from 'firebase/auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, firestore } from '../firebase.js';

// Keep in sync with firestore.rules (match /feedback).
export const FEEDBACK_LIMITS = { message: 4000, contact: 200, userAgent: 400 };
export const FEEDBACK_TYPES = ['comment', 'feature', 'bug'];

/**
 * Saves one feedback entry to Firestore `feedback`. A Cloud Function
 * (functions/index.js) emails each new entry to the app owner.
 * Throws if Firebase is unavailable or the write is rejected.
 */
export async function sendFeedback({ type, message, contact, language }) {
  if (!firestore || !auth) throw new Error('Firebase is not available');
  // useAnalytics signs in on load, but that can still be in flight or have failed.
  if (!auth.currentUser) await signInAnonymously(auth);

  await addDoc(collection(firestore, 'feedback'), {
    uid: auth.currentUser.uid,
    type: FEEDBACK_TYPES.includes(type) ? type : 'comment',
    message: message.trim().slice(0, FEEDBACK_LIMITS.message),
    contact: contact.trim().slice(0, FEEDBACK_LIMITS.contact),
    language,
    userAgent: navigator.userAgent.slice(0, FEEDBACK_LIMITS.userAgent),
    url: window.location.href.slice(0, 300),
    createdAt: serverTimestamp(),
  });
}
