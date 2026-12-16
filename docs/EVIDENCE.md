# Evidence — MUSE-11 Audio & Sound Studio

For the MUSE-ARCHIVE-01 public archive snapshot (2026-12-16).
Evidence is separated by kind and date. **Prior evidence** means
recorded at the original delivery on 2026-12-16 (earlier that day)
and is cited here as dated prior evidence, not re-observed during
archive preparation. **Archive rerun** means executed during
archive preparation on 2026-12-16.

## Implemented

As delivered (see `docs/COMPLETION-REPORT.md` for the full record):

- Asset Browser: drag-&-drop/file import (WAV/MP3/OGG/FLAC/M4A,
  decode failures reported with reasons), per-clip waveform, search,
  8 categories, tags, favorites, preview transport
  (play/pause/stop/scrub/loop/volume/speed).
- Editor: non-destructive trim, fade in/out, gain, pitch (semitones,
  varispeed), loop region, before/after preview, export processed
  audio as a new WAV (originals never overwritten).
- Event Studio: 15 game events, multi-clip random pick, per-event
  volume/pitch/random pitch variation/cooldown/channel, trigger
  preview, 15-step match-sequence simulation, event-config JSON
  export; presentation-only boundary (audio never controls damage,
  hit detection, skill validity, or outcomes).
- Spatial Playground: Three.js scene, draggable listener/sources,
  real Web Audio `PannerNode` (HRTF), min/max distance, rolloff,
  distance model, live distance/attenuation/pan readouts. Preview
  simulation only.
- Mixer: Master/Music/SFX/Character/Environment/UI, volume,
  mute/solo, real `AnalyserNode` meters, multi-channel preview,
  presets, mixer JSON export.
- Integration & Export: reusable `src/lib` library
  (`audio.trigger('hit_confirmed')`), manifest JSON export/import
  with strict validation, library-only example (`examples/`).
- 15 original procedural sample clips (`src/lib/synth.ts`, seeded/
  deterministic; WAV PCM16 mono 44.1 kHz, 1,650,000 bytes total,
  CC0-style per `docs/SAMPLE-LICENSE.md`, zero commercial audio).
- Single-file standalone build `fez-audio-studio-standalone.html`
  (557,014 bytes); samples synthesized at runtime, works offline
  from `file://`. **Archive inclusion decision:** the standalone
  HTML is included in the archive manifest — it is valid UTF-8
  text, 557,014 bytes (< 2 MiB), and passed the archive secret scan
  with no hits (see `docs/TEST-RESULTS-ARCHIVE.md`).

## Unit-tested

- **Archive rerun, 2026-12-16:** `npm test` (Vitest run, non-watch)
  in the source directory — **74 passed / 74, 5 test files, exit
  code 0**. Per file: audio-math 26, event-engine 10,
  manifest-processing 20, mixer-playback 13, synth 5. Full output
  record: `docs/TEST-RESULTS-ARCHIVE.md`.
- **Archive rerun, 2026-12-16:** `npm run build`
  (`tsc --noEmit && vite build`) — **exit code 0**; 26 modules
  transformed; `dist/assets/index-*.js` 548.97 kB (gzip 145.49 kB),
  CSS 7.39 kB. (`dist/` itself is not archived.)
- Prior delivery evidence (2026-12-16, earlier): the same 74/74
  Vitest suite, covering attenuation models (inside-ref, at-max
  boundary both sides, monotonic, rolloff-0 negative control), pan
  antisymmetry/equal-power law, fade curves incl. zero-length,
  cooldown boundary (249 ms blocked / 250 ms allowed / 251 ms
  allowed), pitch-variation bounds, mixer mute/solo rules, transport
  state machine, manifest round-trip + 8 invalid-config rejections,
  unsupported-format rejection, processing math + input
  immutability, WAV round-trip, synth determinism/audibility/
  no-clip/loop-seam. Testing caught one real defect during
  development (noise-sweep peak 1.52 clipping → soft-clip fix,
  samples regenerated). Prior delivery also verified a fresh-unzip
  `npm install` → 74/74 → build; that fresh-install check was not
  repeated during archive preparation.

## Browser-tested

Prior delivery evidence only (2026-12-16, earlier); **no browser
rerun was performed during archive preparation.**

- Headless-Chromium end-to-end verification (`npm run verify`,
  `scripts/verify-browser.mjs`): **32/32 checks passed, zero console
  errors**, driving the real UI: starter library (15 clips),
  AudioContext running, WAV import, unsupported `.txt` rejected,
  preview playhead advancing with master analyser RMS 0.0713, pause
  holds playhead, search filter, editor AFTER preview RMS 0.0853,
  processed WAV download (39,688 bytes, RIFF), event assignment,
  `hit_confirmed` trigger (sfx peak RMS 0.4733), cooldown block
  logged, sequence simulation, spatial source audible (environment
  RMS 0.0127), pan −1.000/+1.000, attenuation gain 1.000 at ref →
  0.100 at 20 m, mixer multi-preview, mute/solo, manifest
  export → mutate → re-import restores exactly, invalid manifest
  rejected with state untouched, standalone `file://` loads 15
  clips with zero console errors. The text log of that run is
  archived as `evidence/verify-log.txt`.
- Headless Chromium has no speakers: "audible" in that evidence
  means `AnalyserNode` RMS > 0 plus playhead advancement, stated as
  such at delivery.
- Dev server at delivery: `npm run dev` → HTTP 200 on
  http://127.0.0.1:5181 (prior evidence; not re-checked during
  archive preparation).

## Manually verified

- Prior delivery evidence (2026-12-16, earlier): 7 screenshots
  (`evidence/01-library.png` … `07-standalone-file.png`, all six
  panels + standalone) and a 22.9 s demo video
  (`evidence/demo-video.webm`) were captured and reviewed as part
  of delivery. Those binary files are NOT UPLOADED in this archive
  (inventory below); this section records that they existed and
  were part of the delivery evidence, not that they can be
  inspected from the archive.
- No additional manual verification was performed during archive
  preparation beyond running the unit tests/build and the scans
  recorded in `docs/TEST-RESULTS-ARCHIVE.md`.
- User playtest verdict on a real device: **unconfirmed** — no
  source document records one for this tool.

## Not tested

- Real Windows/Dell device; Safari; mobile browsers.
- HRTF quality with real headphones.
- Physical mouse-drag in a real browser (drag verified via the same
  code paths as numeric inputs/hooks at delivery).
- Browser rerun and fresh-unzip install during archive preparation
  (prior evidence only, above).
- Long-session / large-library behaviour and accessibility:
  **unconfirmed** (no source document records such testing).
- See also `docs/LIMITATIONS-AND-UNTESTED.md`.

## Known limitations

- FLAC/OGG/M4A decoding depends on the browser's
  `decodeAudioData`; WAV/MP3 are safest. Failures are surfaced with
  reasons.
- Pitch adjustment is varispeed (pitch + speed), not
  formant-preserving time-stretch.
- Manifest export references clips by id; audio data is not
  embedded. Imported files must be re-imported on another machine.
- Imported audio buffers do not persist across reloads
  (configuration persists in `localStorage`).
- Spatial panel is a preview simulation, not the in-game
  implementation.
- Full list: `docs/LIMITATIONS-AND-UNTESTED.md`.

## Binary files NOT UPLOADED (inventory)

The following binary files exist in the source directory but are
**NOT UPLOADED** to the public archive (excluded from the archive
manifest; `node_modules/` and `dist/` are excluded entirely and not
inventoried here). 25 files, 7,550,015 bytes total. Sizes and
SHA-256 hashes were computed during archive preparation
(2026-12-16) from the local files.

**NOT UPLOADED ≠ verified.** Listing a file here records only that
it existed locally with the stated size and hash at archive time.
It does not verify the file's contents, quality, or correctness,
and archive readers cannot inspect these files. The sample WAVs are
procedurally regenerable (`npm run samples`, deterministic, see
`docs/SAMPLE-LICENSE.md`) and the standalone HTML synthesizes the
same samples at runtime — but the `.wav` files are still NOT
UPLOADED, and regeneration byte-identity was prior delivery
evidence, not re-verified during archive preparation.

| Path | Bytes | SHA-256 |
|---|---:|---|
| evidence/01-library.png | 242185 | 642babaa52c2fe4f0b8567876ddb17b1ab6f9b7aaeefeae3b356381a984c7daf |
| evidence/02-editor.png | 150427 | b45e5a6a248442add6cb39bb0de9290bae5ac2ec1342840cbb50ccc05a1fb3d6 |
| evidence/03-events.png | 204999 | 57eed5521b6b445fd6458a680d906c466338696718a14c3695fd8220e8ddbc73 |
| evidence/04-spatial.png | 176557 | f33f71158c38f7345aef5e82279b59c6a480026a6e01bf96ef4288945d796404 |
| evidence/05-mixer.png | 96187 | 6cd83056e4a759d7adaaeb8cf8fbbcc1fd670f4e9a6e12c759bba72cab602f75 |
| evidence/06-export.png | 154879 | 5d07c6957a811ce6f683aaecf90ef3a464ce13b7cd34ef2bd1f8b25ba02a494c |
| evidence/07-standalone-file.png | 242185 | 642babaa52c2fe4f0b8567876ddb17b1ab6f9b7aaeefeae3b356381a984c7daf |
| evidence/demo-video.webm | 4539944 | b3fdd4c2ab5a80a62b774fc590cde25fa8ac50956e0e1b73670e067f5bada2ae |
| evidence/exported-processed.wav | 39688 | d3bd1820dd2b3c32e6aed570e6064648245e517f7c67ba0bae54a9f1fea7cf5b |
| evidence/fixture-import-tone.wav | 52964 | 4c87db3399f5790ed50c8990e58a19a7f78fa3e2ca1a8400c52dd612458b1ffc |
| public/samples/ambient-wind.wav | 330794 | f4ecff7adea56015706f8d3c19437f702cc0e731a8603c56b9d059444c4a2279 |
| public/samples/footstep.wav | 15920 | d2401199d00acbdfa5685c457b19426920512213a40a191c9cf77dd821630747 |
| public/samples/heavy-swing.wav | 61784 | bba9960d646e6a222f28162005c915a093e05701eea8d9199bd6291152c0c3aa |
| public/samples/hit-critical.wav | 52964 | 3bc141ed44a893bd52f18210640aabd53f0122ccb68c70fef3201eeec0462ae6 |
| public/samples/hit-impact.wav | 30914 | 42ba91f40825c77d741fb04da28c5c611c04ab090454a18bfabe00908e6e67b4 |
| public/samples/knockdown-thud.wav | 57374 | e2f9bdd2baa27d577d84aa2e59e85c0510ea6fe308188dad55b07c1c308aa14b |
| public/samples/match-start.wav | 105884 | b4bd92f4c562f89d0ed03fb99369f9e62c50bc0577143f17e6d215c67880fb24 |
| public/samples/music-loop.wav | 705644 | f324da1d33c9f8e1430414a7acc97a7537ad7dcd0d9e2f30184210d836083c10 |
| public/samples/skill-cast.wav | 70604 | cdb0b0a4de7277361a3becff5e310b0552a9e80a27644becfa4d64a8d2402e4d |
| public/samples/skill-charge.wav | 79424 | 6f6e461e3939c1be8ca060f217a205b7d2b36d7d8f6f21ec4db1eb36e620e4dc |
| public/samples/sword-swing.wav | 39734 | c4f807bf497ef132de99386195f3a23881cfe4058961132e4dc91741743930da |
| public/samples/ui-click.wav | 7982 | 1c4040291dc4b3a401af3998a76e57733a04e6828796b2fe0f7ac6de8a1de2e4 |
| public/samples/ui-confirm.wav | 30914 | 0edc57338cf147ca18b7c0ea14b1a421cc717c1a6c2be78c0d419ff00f2c0430 |
| public/samples/voice-attack.wav | 33560 | 481e0705fa351237e431f06341a47ab0900e4f240fce9812b57186572260d139 |
| public/samples/voice-hurt.wav | 26504 | d073e5a0eac6600ab1c0ab70f1e08c390189179abfb2eb5d27556ec19bb8322c |

Notes: `evidence/01-library.png` and
`evidence/07-standalone-file.png` have identical size and SHA-256
(same image bytes). The 15 `public/samples/*.wav` files total
1,650,000 bytes, matching `docs/SAMPLE-LICENSE.md`.
