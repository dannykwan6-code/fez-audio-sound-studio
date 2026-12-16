# MUSE-11 — Audio & Sound Studio

Standalone audio tool for **FEZ Reborn** development: import, organize, preview,
edit, assign to game events, spatial-preview, mix, and export game audio.
Reusable across other TypeScript game projects — the core library in `src/lib`
has no UI dependencies.

> **Presentation-only boundary:** audio events react to game events. They must
> never control damage, hit detection, skill validity, or combat outcomes.
> The game decides what happened; this studio only decides what it sounds like.

## Quick start

```bash
npm install
npm run dev          # http://127.0.0.1:5181
```

Or double-click **`fez-audio-studio-standalone.html`** — a single-file build
that works offline from `file://`. The 15 bundled sample clips are
procedurally synthesized at runtime, so the library is never empty.

## What's inside

| Panel | What it does |
|---|---|
| **Asset Browser** | Drag-&-drop / file import (WAV, MP3, OGG, FLAC if the browser decodes it), waveform per clip, search, 8 categories, tags, favorites, preview transport (play/pause/stop, scrub, loop, volume, speed) |
| **Editor** | Non-destructive trim, fade in/out, gain, pitch (semitones, varispeed), loop region, before/after preview, export processed audio as a **new** WAV file (originals never overwritten) |
| **Event Studio** | All 15 game events (`character_idle` … `match_end`): assign multiple clips (random pick), per-event volume/pitch, random pitch variation, cooldown, channel routing, trigger preview, full match-sequence simulation, event-config JSON export |
| **Spatial Playground** | Three.js scene, draggable listener + looping sources, real Web Audio `PannerNode` (HRTF), min/max distance, rolloff, distance model, live distance/attenuation/pan readouts. *Preview simulation only — not the in-game implementation.* |
| **Mixer** | Master / Music / SFX / Character / Environment / UI: volume, mute, solo, real `AnalyserNode` meters, multi-channel preview, presets (built-in + save your own), mixer JSON export |
| **Integration & Export** | Full manifest JSON export/import with strict validation (invalid configs are rejected with reasons, nothing half-applied) |

## Commands

```bash
npm run dev          # dev server, port 5181
npm run build        # typecheck + production build → dist/
npm test             # Vitest unit tests (74 tests)
npm run verify       # headless-Chromium end-to-end verification (32 checks, screenshots + video in evidence/)
npm run standalone   # single-file build → fez-audio-studio-standalone.html
npm run samples      # regenerate public/samples/*.wav from src/lib/synth.ts
npm run example      # bundle examples/simulated-game.html (library-only demo)
```

`npm run verify` needs a production build first (`npm run build`) and a
Playwright Chromium at `~/.cache/ms-playwright/chromium-1254/` (adjust the
path in `scripts/verify-browser.mjs` for other machines).

## Project layout

```
src/lib/        Reusable framework-independent library (see docs/INTEGRATION.md)
  types.ts        categories, 15 game events, mixer channels, manifest schema
  audio-math.ts   attenuation/pan/fade/cooldown math (PannerNode-spec formulas)
  event-engine.ts AudioEventEngine — trigger('hit_confirmed'), cooldown, variation
  mixer.ts        mute/solo/effective-gain logic + presets
  manifest.ts     strict config validation, import/export
  processing.ts   trim/fade/gain/resample (pure PCM, non-destructive)
  wav.ts          PCM16 WAV encode/decode
  formats.ts      import format detection (honest unsupported reporting)
  synth.ts        procedural sample synthesis (all bundled audio, CC0-style)
  player.ts       Web Audio engine: mixer graph, transport, spatial voices
src/app/        Studio UI (vanilla TS + Three.js for the spatial panel)
tests/          Vitest suites
examples/       simulated-game demo + example JSON configs
public/samples/ 15 generated sample WAVs + samples-manifest.json
evidence/       verification screenshots, demo video, verify log
docs/           INTEGRATION.md · SAMPLE-LICENSE.md · COMPLETION-REPORT.md
```

## Sample audio

All 15 bundled clips are **original procedural synthesis** (`src/lib/synth.ts`,
seeded/deterministic) — no commercial or third-party audio. CC0-style
dedication: see `docs/SAMPLE-LICENSE.md`. The shipped `.wav` files in
`public/samples/` are byte-identical to what the app synthesizes at runtime.

## Honest limitations

- FLAC/OGG decoding depends on the browser's `decodeAudioData`; failures are
  reported with the reason, never silently swallowed. WAV/MP3 are safest.
- Pitch adjustment is **varispeed** (pitch + speed together), not
  formant-preserving time-stretch.
- Manifest export references clips by id; audio data is not embedded.
  Bundled samples round-trip anywhere; imported files must be re-imported
  on the target machine (the importer names what's missing).
- Studio state (mixer/events/favorites) persists in `localStorage`;
  imported audio buffers do not persist across reloads.
- Verified in headless Chromium (analyser-RMS signal proof — no speakers in
  CI) and unit tests. Not yet tested on a real Windows/Dell device or with
  real headphones for HRTF quality judgement.

## Public archive (MUSE-ARCHIVE-01, 2026-12-16)

This repository is a public archive snapshot of MUSE-11 Audio & Sound
Studio v1.0.0, prepared 2026-12-16. Archive preparation changed
documentation only — no features, code, or tests.

- **No licence granted:** no open-source licence is granted for this
  repository's own code (all rights reserved; see
  `docs/ATTRIBUTION.md`). The 15 bundled procedural sample sounds
  remain CC0-style per `docs/SAMPLE-LICENSE.md`.
- **Binaries NOT UPLOADED:** screenshots, the demo video, and all
  `.wav` files (including the 15 sample clips) are not in this
  archive. They are inventoried with sizes and SHA-256 hashes in
  `docs/EVIDENCE.md` (NOT UPLOADED ≠ verified). Regenerate the
  sample WAVs with `npm run samples`, or use the standalone HTML,
  which synthesizes them at runtime.
- **Archive docs:** `CHANGELOG.md`, `docs/ARCHITECTURE.md`,
  `docs/IMPLEMENTATION-REPORT.md` (summary; full record in
  `docs/COMPLETION-REPORT.md`), `docs/EVIDENCE.md`,
  `docs/LIMITATIONS-AND-UNTESTED.md`, `docs/ATTRIBUTION.md`,
  `docs/TEST-RESULTS-ARCHIVE.md`.

Setup and test:

```bash
npm install
npm run dev     # http://127.0.0.1:5181
npm test        # Vitest unit tests (74 tests)
npm run build   # typecheck + production build → dist/
```
