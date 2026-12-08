#!/usr/bin/env node
/**
 * Generates the voice-guide recordings with Google Cloud Text-to-Speech.
 *
 *   GOOGLE_TTS_API_KEY=... node scripts/generate-guide-audio.mjs [guide] [language] [--force]
 *
 * Examples:
 *   node scripts/generate-guide-audio.mjs              # every guide, every language
 *   node scripts/generate-guide-audio.mjs sleep es     # only the Spanish sleep guide
 *   node scripts/generate-guide-audio.mjs sleep en --force   # redo files that exist
 *
 * Writes public/<audioPath>/<language>/<phraseId>.mp3 for each phrase of
 * src/audio/guides/<guide>.json, using that guide's `voices` (Google voice
 * names; browse them at https://cloud.google.com/text-to-speech/docs/voices).
 * Existing files are skipped unless --force, so a rerun only fills the gaps
 * after you edit or add phrases (delete or --force the ones you reworded).
 *
 * The API key needs the Cloud Text-to-Speech API enabled in its Google Cloud
 * project (the Firebase project works). Never commit the key.
 */
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUIDES_DIR = path.join(ROOT, 'src/audio/guides');
const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';

// Slow and slightly low: a calm, sleepy delivery.
const AUDIO_CONFIG = { audioEncoding: 'MP3', speakingRate: 0.85, pitch: -2, sampleRateHertz: 24000 };

const args = process.argv.slice(2);
const force = args.includes('--force');
const [onlyGuide, onlyLanguage] = args.filter((arg) => !arg.startsWith('--'));

const apiKey = process.env.GOOGLE_TTS_API_KEY;
if (!apiKey) {
  console.error('Set GOOGLE_TTS_API_KEY first (see the comment at the top of this file).');
  process.exit(1);
}

const exists = (file) => stat(file).then(() => true, () => false);

async function synthesize(text, voice) {
  const response = await fetch(`${ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: voice.languageCode, name: voice.name },
      audioConfig: { ...AUDIO_CONFIG, ...voice.audioConfig },
    }),
  });
  if (!response.ok) {
    throw new Error(`Text-to-Speech ${response.status}: ${await response.text()}`);
  }
  const { audioContent } = await response.json();
  return Buffer.from(audioContent, 'base64');
}

const files = (await readdir(GUIDES_DIR)).filter((file) => file.endsWith('.json'));
let made = 0;
let skipped = 0;

for (const file of files) {
  const guide = JSON.parse(await readFile(path.join(GUIDES_DIR, file), 'utf8'));
  if (onlyGuide && guide.id !== onlyGuide) continue;

  for (const [language, voice] of Object.entries(guide.voices)) {
    if (onlyLanguage && language !== onlyLanguage) continue;
    const dir = path.join(ROOT, 'public', guide.audioPath, language);
    await mkdir(dir, { recursive: true });

    for (const phrase of guide.phrases) {
      const text = phrase.text[language];
      if (!text) {
        console.warn(`! ${guide.id}/${language}/${phrase.id}: no text, skipped`);
        continue;
      }
      const out = path.join(dir, `${phrase.id}.mp3`);
      if (!force && (await exists(out))) {
        skipped += 1;
        continue;
      }
      await writeFile(out, await synthesize(text, voice));
      made += 1;
      console.log(`✓ ${path.relative(ROOT, out)}`);
    }
  }
}

console.log(`Done: ${made} generated, ${skipped} already there.`);
