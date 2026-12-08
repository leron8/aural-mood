import sleep from './sleep.json';

/**
 * Voice-guided sessions, by id (a mood opts in with `"guide": "<id>"` in
 * moods.json). Each phrase is spoken from a pre-generated recording at
 * `${audioPath}/${language}/${phrase.id}.mp3` (see
 * scripts/generate-guide-audio.mjs), or by the browser's own speech engine
 * while those recordings don't exist yet.
 */
export const GUIDES = { sleep };

/** The guide's language for the app's language; English when not translated. */
export function guideLanguage(guide, language) {
  return guide.voices[language] ? language : 'en';
}
