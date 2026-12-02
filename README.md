# Drone Show Portrait

A simulated drone show built with Vite, TypeScript, three.js, GSAP, and MediaPipe Tasks Vision. Upload a photo and an optional `.mp3` song in the browser to watch thousands of glowing drones form a rotating sphere, morph into your portrait, reveal dot-matrix text, and finish with sky fireworks.

## Requirements

- Node.js 18 or newer

## Commands

```bash
npm install
npm run dev
npm run build
npm run preview
```

## How It Works (User Flow & Privacy)

1. **Upload:** Choose or drag-and-drop a photo (**JPG, PNG, or WebP**, up to **12 MB**), an optional soundtrack (**.mp3**, up to **20 MB**), and optional **Sky text** (leave blank for no text below the portrait).
2. **Prepare (in-browser):** The photo is decoded with EXIF orientation, downscaled, optionally segmented, cropped, auto-leveled, and sampled into drone points.
3. **Start the show:** Click **Start the show** (provides the browser gesture required for audio) to launch the timeline and fade in your song.
4. **Replay / New show:** When the show finishes, choose **Replay** to restart the timeline and song from `0:00`, or **New show** to clear object URLs and pick a different photo/song.

**Privacy:** Everything runs 100% locally in your browser. Your photo and song stay on your device — nothing is uploaded anywhere.

## Background Removal & Model Files

- Opaque photos have their background removed in the browser using `@mediapipe/tasks-vision` (`ImageSegmenter` in `IMAGE` mode). Photos that already have transparency (>5% transparent pixels) skip segmentation.
- If **Remove background automatically** is unchecked, or if segmentation fails or covers less than 5% of the image, a soft feathered oval crop is used instead.
- **First-run load:** The MediaPipe runtime and model are loaded lazily via dynamic `import()` only when needed for an opaque photo and cached for the rest of the session.
- **Self-hosted assets (`public/mediapipe/`):**
  - WASM runtime copied from `node_modules/@mediapipe/tasks-vision/wasm/`
  - `selfie_segmenter.tflite` (`249,537` bytes / ~244 KB, **Apache License 2.0**, downloaded from Google's official MediaPipe model bucket, with automatic fallback to the official remote URL if the local model fails to load)

## Demo Assets (`public/`)

Used by `?demo=1`, `?preview=portrait`, and `?preview=finale`:

- `public/bg.png` — night sky and city skyline background (falls back to a CSS gradient if omitted)
- `public/portrait-cutout.png` — transparent PNG portrait cutout (falls back to a procedural placeholder portrait if omitted)
- `public/music.mp3` — demo soundtrack (optional; configured in `config.music.tracks`)

## URL Parameters & Controls

- `?demo=1` — skips the upload screen and plays the show using the bundled demo assets
- `?preview=portrait` — skips the upload screen and displays the final portrait immediately for tuning (no fireworks)
- `?preview=finale` — skips the upload screen, shows the formed portrait immediately, and loops the fireworks finale with a 2-second pause
- `?fx=off` — disables the post-portrait fireworks sequence
- `?music=off` — disables demo background music in `?demo=1` mode
- `?q=low|medium|high` — overrides automatic quality tier selection (`low`, `medium`, or `high`)
- `D` key — toggles the debug overlay (FPS readout and live sliders: `uRise`, `uMorph`, `uSpin`, `uSize`, `uStreak`, `uText`, `uFxTime`)
- `M` key — mutes/unmutes the song when a track is loaded (also available via the top-right speaker button)

## Tunable Values (`src/config.ts`)

- `upload` — `maxImageMB` (`12`), `maxAudioMB` (`20`), `workingSize` (`1024`), `removeBackground` (`true`), `audioFadeInSeconds` (`1.2`)
- `dots` — portrait/sphere particle counts per quality tier (`low: 8000`, `medium: 18000`, `high: 24000`)
- `colors.dot` — warm-white dot color (`#fff4e0`)
- `sphere.radius`, `sphere.spinSpeed` — globe radius and base Y-axis rotation speed
- `timing` — phase durations in seconds (`idle: 1`, `rise: 4`, `sphereHold: 1.5`, `morph: 5.2`)
- `portrait` — sampling and framing (`gridSpacing`, `gamma`, `contrast`, `minLuma`, `sizeMin`, `sizeMax`, `heightWorld`, `maxAspect`, `screenHeight`, `centerFromBottom`, `maxWidthFraction`, `bottomFade`)
- `camera` — sphere framing (`fov`, `formationScreenHeight`, `formationCenterFromBottom`)
- `skyline.heightFraction` — fraction of viewport height covered by the skyline at the bottom (`0.15`)
- `fireworks` — finale sky shots (`enabled`, `startDelay`, `loopPause`, `palette`, `bursts`, `particlesPerBurst`, `launchDuration`, `burstLife`, `peakIntensity`, `gravity`, `drag`)
- `text` — dot-matrix caption below the portrait (`enabled`, `content: 'KAJUU'` used in demo/preview modes, `maxLength: 24`, `centerFromBottom`, `heightFraction`, `maxWidthFraction`, `dotCount`, `startDelay`, `duration`, `dotSize`)
- `music` — demo soundtrack settings (`enabled`, `requireStartClick`, `tracks`, `volume`, `fadeInSeconds`, `loop`)
- `autoplay` — whether demo mode starts automatically once ready (`true`)
