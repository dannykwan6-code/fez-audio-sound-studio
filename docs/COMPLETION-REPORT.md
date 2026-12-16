# MUSE-11 — Audio & Sound Studio · Technical Completion Report

Date: 2026-12-16 · Project: `fez-audio-sound-studio` · Dev port 5181
Stack: TypeScript + Vite + Web Audio API + Three.js (spatial panel only).
No paid APIs. FEZ-Reborn main game and MUSE-04…10 untouched.

## What was built

**M11-01 Asset Browser** — drag-&-drop + file import (WAV/MP3/OGG/FLAC/M4A/WebM
pre-check; actual decode via `decodeAudioData`, failures reported with reason),
per-clip canvas waveform from decoded peaks, shared preview transport
(play/pause/stop, waveform scrubbing, loop, volume, playback speed), duration +
file info (size, sample rate, channels, format), search, 8 categories,
tags, favorites. Starter library of 15 procedurally synthesized clips loads
on first open (also under `file://`).

**M11-02 Editing** — non-destructive trim start/end, fade in/out, gain,
pitch in semitones (varispeed resample), loop region with shaded waveform,
before/after preview, export processed audio as a NEW PCM16 WAV (pure PCM
pipeline: trim/fade/gain → resample → WAV encode), processing parameters +
export estimate shown live, "add processed to library". Originals never
modified (unit-tested input immutability).

**M11-03 Event Studio** — all 15 events, multi-clip assignment with random
pick, per-event volume/pitch/±pitch-variation/cooldown/channel, trigger
preview, 15-step match-sequence simulation, event-config JSON export,
full studio log. Presentation-only boundary banner in UI + code + docs;
the engine has no game-state surface (unit-tested).

**M11-04 Spatial Playground** — Three.js scene (grid, listener cone, source
spheres + labels), drag listener/sources on the ground plane or type exact
coordinates, real `PannerNode` (HRTF) per looping source, multiple
simultaneous sources, min (ref) / max distance, rolloff, distance model
(linear/inverse/exponential), live distance/attenuation/pan readouts using
PannerNode-spec math. Labelled preview simulation, not in-game audio.

**M11-05 Mixer** — Master/Music/SFX/Character/Environment/UI, independent
volume, mute/solo (mute beats solo; any-solo silences non-solo; master solo
ignored), real `AnalyserNode` RMS meters, multi-channel simultaneous
preview, 3 built-in presets + save-your-own (localStorage), mixer JSON export.

**M11-06 Integration** — `src/lib` reusable library: framework-independent
core (types, math, event engine, mixer logic, manifest validation,
processing, WAV codec, format detection, synth, transport state machine)
+ Web Audio `AudioEngine` implementing the `ClipPlayer` interface.
Event API: `audio.trigger('hit_confirmed')`. Manifest export/import with
strict validation. Runnable library-only example
(`examples/simulated-game.html`) + example JSONs + `docs/INTEGRATION.md`.

**Samples** — 15 original procedural clips across all 8 categories
(sword/heavy swing, hit/critical/knockdown, skill charge/cast, abstract
voice attack/hurt, footstep, UI click/confirm, match-start sting, ambient
wind loop, pentatonic music loop), WAV PCM16 mono 44.1kHz, 1,650,000 bytes
total in `public/samples/`, CC0-style (`docs/SAMPLE-LICENSE.md`),
deterministic regeneration via `npm run samples`.

## Verification evidence

- **Unit tests: 74/74 pass** (Vitest, 5 files). Coverage: attenuation models
  (inside-ref, at-max boundary both sides, monotonic, rolloff-0 negative
  control), pan antisymmetry + equal-power law, fade curves incl. zero-length,
  cooldown boundary (249ms blocked / 250ms allowed / 251ms allowed),
  pitch variation bounds + zero-variation control, event assignment/random
  pick/clamping/observer, mixer mute/solo/master rules, transport
  play/pause/seek/loop wrap + non-loop negative control, manifest round-trip
  exact + 8 invalid-config rejection cases, unsupported-format rejection,
  trim/fade/gain/resample math + input immutability, WAV round-trip +
  garbage rejection, synth determinism/audibility/no-clip/loop-seam.
  Tests caught one real defect during development (noise-sweep peak 1.52 →
  soft-clip fix, samples regenerated).
- **Browser verification: 32/32 pass, zero console errors**
  (`scripts/verify-browser.mjs`, headless Chromium, real UI driving):
  starter library, AudioContext running, WAV import via file input,
  unsupported .txt rejected, preview playhead advancing (0.73s) with master
  analyser RMS 0.0713, pause holds playhead, search filter, editor params +
  AFTER preview RMS 0.0853, processed WAV download (39,688 bytes, RIFF),
  event assignment via UI, `hit_confirmed` trigger with sfx peak RMS 0.4733,
  cooldown block logged, sequence simulation, spatial source audible
  (environment RMS 0.0127), pan −1.000 left / +1.000 right, attenuation
  gain 1.000 at ref → 0.100 at 20m, mixer multi-preview RMS, mute→0.00,
  solo isolation, manifest export (16 clips/15 events) → mutate → re-import
  restores exactly, invalid manifest rejected with reasons + state untouched,
  standalone `file://` loads 15 clips with zero console errors.
  Headless has no speakers: "audible" is proven by AnalyserNode RMS > 0 +
  playhead advancement, stated as such.
- **Screenshots:** `evidence/01-library.png` … `07-standalone-file.png`
  (all six panels + standalone). **Demo video:** `evidence/demo-video.webm`
  (22.9s, 4,539,944 bytes). Full log: `evidence/verify-log.txt`.
- **Build:** `tsc --noEmit` clean; Vite production build JS 548.97 kB
  (gzip 145.49 kB, mostly Three.js) + CSS 7.39 kB.
- **Standalone:** `fez-audio-studio-standalone.html`, 557,014 bytes,
  verified under `file://` (samples synthesized at runtime, fully offline).
- **Dev server:** `npm run dev` → HTTP 200 on http://127.0.0.1:5181.

## Run instructions

```bash
cd fez-audio-sound-studio
npm install
npm run dev        # http://127.0.0.1:5181
npm test           # 74 unit tests
npm run build      # production build
npm run verify     # browser verification (needs build + Playwright Chromium)
npm run standalone # rebuild single-file HTML
```

No install needed for the standalone HTML — double-click it.

## Honest limitations / unverified

- FLAC/OGG decode depends on the browser; WAV/MP3 safest. Decode failures
  are surfaced, not hidden.
- Pitch = varispeed (pitch+speed), not formant-preserving stretch.
- Manifest references clips by id (no embedded audio); imported files must
  be re-imported on another machine — importer names missing clips.
- Imported audio buffers don't persist across reloads (config does, via
  localStorage).
- Spatial panel is a preview sandbox; HRTF quality not judged on real
  headphones. Not tested on the user's Windows/Dell device, Safari, or
  mobile browsers. Drag interactions verified via the same code paths the
  numeric inputs/hooks use; physical mouse-drag in a real browser unverified.
- Example manifest/event/mixer JSONs validated by the library's own parser.
