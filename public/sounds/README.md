# Ambient sound files

Each mood can loop a real recording. Until you add one, the mood plays its
synthesized noise instead (the settings already in `src/audio/moods.json`),
and that synth is also the fallback if a file fails to load.

## Suggested files

| Mood      | File            | Idea                               |
| --------- | --------------- | ---------------------------------- |
| Calm      | `ocean.mp3`     | slow ocean waves                   |
| Anxious   | `wind.mp3`      | soft wind, maybe distant bowls     |
| Focused   | —               | the synthesized brown noise works well as is |
| Sleepy    | `rain.mp3`      | gentle rain or far-away waves      |
| Energized | `forest.mp3`    | birdsong, stream                   |

Good free sources: [Freesound](https://freesound.org) (filter by the
**Creative Commons 0** license, so no attribution is needed) and
[Pixabay sounds](https://pixabay.com/sound-effects/).

## Preparing a loop

- 30–90 seconds, seamless (the end flows into the start). In Audacity: cut a
  section, crossfade its ends, export.
- MP3 at 128–160 kbps, mono is fine for ambience: ~1 MB per minute.
- Normalize to roughly the same loudness as the others.

## Adding it to a mood

1. Put the file in this folder (`public/sounds/ocean.mp3`). It is deployed with
   Firebase Hosting and cached by the service worker for offline use.
2. In `src/audio/moods.json`, add `soundUrl` to that mood's `ambient`:

   ```json
   "ambient": {
     "soundUrl": "/sounds/ocean.mp3",
     "volume": -12,
     ...
   }
   ```

   `volume` (dB) now applies to the recording; tune it by ear so the ambience
   sits clearly above the tone. If the synth stand-in needs a different level
   while the file loads, set `synthVolume`.

Only add `soundUrl` once the file exists: a missing file falls back to the
synth and logs a warning on every play.

### Firebase Storage instead

`soundUrl` can also be a Firebase Storage download URL (put files under
`/sounds/`, which `storage.rules` makes publicly readable). The browser fetches
it cross-origin, so the bucket needs a CORS rule first:

```bash
echo '[{"origin":["*"],"method":["GET"],"maxAgeSeconds":3600}]' > cors.json
gcloud storage buckets update gs://aura-tunes.firebasestorage.app --cors-file=cors.json
```

For an MVP with a handful of loops, this folder is simpler.
