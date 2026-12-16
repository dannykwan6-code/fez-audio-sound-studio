# Limitations and untested areas — MUSE-11 Audio & Sound Studio

For the MUSE-ARCHIVE-01 public archive snapshot (2026-12-16). Compiled
from `README.md`, `docs/COMPLETION-REPORT.md`, and the prior delivery
record of 2026-12-16. Anything not confirmed by those sources is marked
**unconfirmed** rather than assumed.

## Known limitations

- **Browser-dependent decoding.** FLAC/OGG (and M4A/WebM) import depends
  on the browser's `decodeAudioData`; failures are reported with the
  reason, never silently swallowed. WAV/MP3 are the safest import
  formats.
- **Pitch is varispeed.** Pitch adjustment changes pitch and speed
  together; it is not formant-preserving time-stretch.
- **Manifest references clips by id.** Audio data is not embedded in the
  exported manifest. Bundled procedural samples round-trip anywhere;
  imported files must be re-imported on the target machine (the importer
  names what is missing).
- **Imported buffers do not persist.** Studio configuration (mixer,
  events, favorites) persists in `localStorage`; imported audio buffers
  do not survive a reload and must be re-imported.
- **Spatial panel is a preview simulation.** It uses real `PannerNode`
  (HRTF) voices and PannerNode-spec readouts, but it is a sandbox, not
  the in-game audio implementation, and HRTF quality has not been judged
  with real headphones.
- **Headless "audible" proof is signal-level.** Prior browser
  verification proved playback via `AnalyserNode` RMS > 0 plus playhead
  advancement in headless Chromium (no speakers); it does not prove how
  anything sounds to a human listener.
- **Sample WAVs are not in the public archive.** The 15 WAVs under
  `public/samples/` are NOT UPLOADED (see `EVIDENCE.md`). They are
  procedurally regenerable with `npm run samples` and the standalone
  HTML synthesizes them at runtime, but a fresh archive checkout does
  not contain the `.wav` files themselves.
- **Evidence binaries are not in the public archive.** Screenshots and
  the demo video under `evidence/` are NOT UPLOADED (see `EVIDENCE.md`);
  only the text evidence (verify log, exported/fixture JSON, fixture
  text) travels with the archive.

## Not tested / unverified

- **Real Windows/Dell device:** not tested (prior delivery record).
- **Safari and mobile browsers:** not tested (prior delivery record).
- **Real headphones / HRTF quality judgement:** not done.
- **Physical mouse-drag in a real browser:** spatial dragging was
  verified through the same code paths the numeric inputs/hooks use;
  direct physical mouse-drag was not driven (prior delivery record).
- **Browser rerun during archive preparation:** not performed. The
  browser evidence cited in `EVIDENCE.md` is prior evidence from the
  2026-12-16 delivery, recorded as dated prior evidence only.
- **Fresh-unzip install during archive preparation:** not re-performed;
  the `npm install` → tests → build verification is prior 2026-12-16
  delivery evidence. The archive-preparation rerun used the existing
  `node_modules` (see `TEST-RESULTS-ARCHIVE.md`).
- **Long-session / large-library behaviour** (many imported clips, very
  long files, memory pressure): **unconfirmed** — no source document
  records such testing.
- **Accessibility** (keyboard-only operation, screen readers):
  **unconfirmed** — no source document records such testing.
- **Other operating systems / browsers beyond headless Chromium**
  (e.g. Firefox, desktop Chrome with speakers): **unconfirmed** beyond
  the headless-Chromium verification recorded at delivery.
