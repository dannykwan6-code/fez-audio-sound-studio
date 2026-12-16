# Changelog

## 1.0.0 — 2026-12-16 (public archive snapshot)

- Prepared for public archiving under MUSE-ARCHIVE-01 as the future public
  repository `fez-audio-sound-studio`. Archive preparation only: no feature,
  code, or test changes were made in this step.
- Added archive documentation: `docs/ARCHITECTURE.md`,
  `docs/LIMITATIONS-AND-UNTESTED.md`, `docs/ATTRIBUTION.md`,
  `docs/IMPLEMENTATION-REPORT.md`, `docs/EVIDENCE.md`, and
  `docs/TEST-RESULTS-ARCHIVE.md`, plus an archive section in `README.md`.
- Binary files (screenshots, demo video, sample/evidence WAVs) are
  **NOT UPLOADED** to the public archive; they are inventoried with sizes
  and SHA-256 hashes in `docs/EVIDENCE.md`. The sample WAVs are
  procedurally regenerable with `npm run samples` (see
  `docs/SAMPLE-LICENSE.md`), but are still not uploaded.
- No open-source licence is granted for this repository's own code (see
  `docs/ATTRIBUTION.md`). The bundled procedural sample sounds remain
  CC0-style per `docs/SAMPLE-LICENSE.md`.
- Version is taken from `package.json` (`1.0.0`). No git commit exists yet
  for this snapshot: the source directory was not a git repository at
  archive-preparation time, so there is no commit SHA to record here. The
  SHA of the first archive commit should be noted by whoever performs the
  upload.

## 1.0.0 — 2026-12-16 (original delivery)

- MUSE-11 Audio & Sound Studio delivered: Asset Browser, non-destructive
  Editor, Event Studio (15 events, presentation-only boundary), Spatial
  Playground (Web Audio `PannerNode` HRTF preview simulation), Mixer
  (`AnalyserNode` meters), reusable `src/lib` library with manifest
  import/export, 15 original procedural sample clips, and a single-file
  standalone HTML build. Full details: `docs/COMPLETION-REPORT.md`.
