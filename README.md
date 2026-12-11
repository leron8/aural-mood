# AuralMood MVP

AuralMood is a wellness soundscape app built with React, Chakra UI, Tone.js, and Firebase.

## What’s included

- Mood-based ambient sound layers
- Smooth fade-in / fade-out audio handling
- Anonymous Firebase auth + Firestore analytics
- Simple mood selector UI with emoji buttons
- PWA-ready service worker and manifest
- Component-based React architecture with clean audio lifecycle

## Local setup

1. Install dependencies

```bash
npm install
```

2. Create a `.env` file in the project root with your Firebase values:

```bash
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=
```

3. Run development server

```bash
npm run dev
```

4. Build for production

```bash
npm run build
```

## Feedback emails

The 💬 button (bottom corner) opens a form for comments, ideas and bug
reports. Each one is saved to Firestore `feedback` and the `emailFeedback`
Cloud Function (`functions/index.js`) emails it to you. One-time setup
(needs the Blaze plan; this volume stays in the free tier):

1. Turn on 2-Step Verification on the sending Gmail account, then create an
   app password at https://myaccount.google.com/apppasswords.
2. `cd functions && npm install`
3. `firebase functions:secrets:set GMAIL_APP_PASSWORD` (paste the app password).
4. `firebase deploy --only firestore:rules,functions` — the first deploy asks
   for `GMAIL_USER` (sender) and `FEEDBACK_NOTIFY_TO` (recipient) and saves
   them in `functions/.env.aura-tunes`.

Messages are also readable in the Firebase console under Firestore → `feedback`.

## Notes

- Audio is generated with Tone.js and managed through a centralized `SoundEngine`.
- Mood configuration is driven by `src/audio/moods.json`.
- The service worker is registered in `src/main.jsx` and caches UI assets for offline loading.
- Firebase logs are best-effort and will not block the app when configuration is missing.

## Folder structure

- `src/components/` — UI screens and mood controls
- `src/audio/` — mood data and the sound engine
- `src/hooks/` — global audio hook
- `public/manifest.json` — PWA metadata
- `public/service-worker.js` — static caching support
