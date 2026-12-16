# Architecture — MUSE-11 Audio & Sound Studio

Written for the MUSE-ARCHIVE-01 public archive snapshot (2026-12-16),
describing the layout as it exists in this repository. Version `1.0.0`
(`package.json`). Stack: TypeScript + Vite + Web Audio API, with Three.js
used only in the spatial panel. Dev/preview port 5181
(`vite.config.ts`, `package.json` scripts).

## Design boundary

Audio is **presentation only**: game code reports what already happened;
audio never decides damage, hit detection, skill validity, or combat
outcomes. `AudioEventEngine.trigger()` returns only a playback report.
This boundary is stated in `README.md`, `docs/INTEGRATION.md`, and the
`src/lib/index.ts` header, and the engine exposes no game-state surface.

## Layout

```
index.html                  Vite entry page; loads /src/app/main.ts
vite.config.ts              Dev/preview port 5181; build target es2022;
                            Vitest config (node env, tests/**/*.test.ts)
tsconfig.json               Strict TS; includes src, tests, examples, vite config
package.json / -lock.json   Scripts and locked dependencies (see ATTRIBUTION.md)

src/lib/                    Reusable, framework-independent library.
                            Everything except player.ts is pure/DOM-free.
  index.ts                  Public entry point (re-exports the modules below)
  types.ts                  Categories, 15 game events, mixer channels,
                            manifest schema types
  audio-math.ts             Attenuation (linear/inverse/exponential,
                            PannerNode-spec formulas), stereo pan,
                            equal-power pan gains, fade curves, cooldown,
                            dB/semitone conversion
  event-engine.ts           AudioEventEngine: event → clip routing, random
                            clip pick, volume/pitch, random pitch variation,
                            cooldown, channel routing; injectable player,
                            clock, and RNG
  mixer.ts                  Pure mute/solo/effective-gain rules + presets
  manifest.ts               Strict manifest validation, import/export
                            (invalid configs rejected with reasons, nothing
                            half-applied)
  processing.ts             Non-destructive trim/fade/gain/resample on PCM
  wav.ts                    PCM16 WAV encode/decode
  formats.ts                Import format pre-check with explicit
                            unsupported-format reasons
  synth.ts                  Procedural synthesis of the 15 bundled sample
                            clips (seeded/deterministic, CC0-style)
  playback-state.ts         Pure preview-transport state machine
                            (play/pause/stop/seek/loop)
  player.ts                 Web Audio implementation: AudioContext, mixer
                            graph (channel gain → analyser → master gain →
                            analyser → destination), decode, one-shot
                            playback, preview transport, AnalyserNode
                            levels, HRTF spatial voices

src/app/                    Studio UI (vanilla TypeScript DOM; Three.js only
                            in the spatial panel)
  main.ts                   App bootstrap; mounts the six panels
  store.ts                  StudioStore: central state wiring lib + UI
  transport.ts              Shared preview-transport UI state
                            (volume/rate/loop)
  ui-helpers.ts             Small shared DOM helpers
  panel-library.ts          Asset Browser (import, waveform, search,
                            categories, tags, favorites)
  panel-editor.ts           Non-destructive editor + WAV export
  panel-events.ts           Event Studio (15 events, sequence simulation)
  panel-spatial.ts          Spatial Playground (Three.js scene +
                            PannerNode HRTF preview simulation)
  panel-mixer.ts            Mixer (channels, mute/solo, analyser meters,
                            presets)
  panel-export.ts           Integration & Export (manifest import/export)
  styles.css                Studio styling

tests/                      Vitest suites (5 files, 74 tests):
                            audio-math, event-engine, manifest-processing,
                            mixer-playback, synth
examples/                   simulated-game.ts/.html (library-only demo),
                            example manifest/event/mixer JSON configs
public/samples/             15 generated sample WAVs + samples-manifest.json
                            (WAVs are NOT UPLOADED in the public archive —
                            see EVIDENCE.md; regenerate with npm run samples)
evidence/                   Prior verification artifacts: screenshots, demo
                            video, exported manifest/WAV, import fixtures,
                            verify-log.txt (binaries NOT UPLOADED — see
                            EVIDENCE.md)
scripts/
  generate-samples.mjs      Regenerate public/samples/*.wav from synth.ts
                            (npm run samples; writes a temporary
                            scripts/.synth-bundle.mjs, gitignored)
  build-standalone.mjs      Single-file build →
                            fez-audio-studio-standalone.html
                            (npm run standalone; samples synthesized at
                            runtime, works offline from file://)
  build-example.mjs         Bundle examples/simulated-game.html
                            (npm run example)
  verify-browser.mjs        Headless-Chromium end-to-end verification
                            (npm run verify; needs a production build and a
                            Playwright Chromium — see README.md)
docs/                       INTEGRATION.md, SAMPLE-LICENSE.md,
                            COMPLETION-REPORT.md, plus archive docs
                            (this file, LIMITATIONS-AND-UNTESTED.md,
                            ATTRIBUTION.md, IMPLEMENTATION-REPORT.md,
                            EVIDENCE.md, TEST-RESULTS-ARCHIVE.md)
fez-audio-studio-standalone.html
                            Prebuilt single-file build (557,014 bytes);
                            included in the archive manifest as UTF-8 text
                            (see EVIDENCE.md for the inclusion decision)
```

## Data flow (summary)

1. Clips enter via file import (`formats.ts` pre-check, then browser
   `decodeAudioData` in `player.ts`) or from the procedural starter
   library (`synth.ts`), and are registered under clip ids.
2. The Event Studio assigns clips to the 15 game events; at runtime game
   code calls `audio.trigger('hit_confirmed')` and the event engine
   applies cooldown/pitch/clip-pick rules before asking the player to
   play through the mixer graph.
3. Configuration round-trips as a manifest JSON (`manifest.ts` strict
   validation). The manifest references clips by id; audio data is not
   embedded (see LIMITATIONS-AND-UNTESTED.md).
4. Editor processing is a pure PCM pipeline (trim/fade/gain → resample →
   PCM16 WAV encode); originals are never overwritten.
5. The spatial panel is a preview sandbox: Three.js scene plus real
   `PannerNode` (HRTF) voices, with readouts computed from the same
   PannerNode-spec math in `audio-math.ts`. It is not the in-game
   implementation.

## Build outputs (not archived)

`npm run build` runs `tsc --noEmit && vite build` into `dist/`
(gitignored, excluded from the archive). `node_modules/` is likewise
excluded; `npm install` restores it from `package-lock.json`.
