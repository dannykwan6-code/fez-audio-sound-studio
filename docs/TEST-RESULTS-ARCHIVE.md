# Test results — archive preparation rerun (2026-12-16)

MUSE-ARCHIVE-01 local archive preparation for MUSE-11 Audio & Sound
Studio (future public repo `fez-audio-sound-studio`, version 1.0.0).
Commands below were run in the source directory during archive
preparation on 2026-12-16, using the project's own scripts and the
existing `node_modules`. No code or tests were changed; had anything
failed, the failure would have been recorded here as-is.

## Unit tests

Command:

```bash
npm test
```

(`package.json` script: `vitest run` — non-watch.)

Result: **exit code 0**. Vitest v2.1.9.

```
 ✓ tests/audio-math.test.ts (26 tests)
 ✓ tests/event-engine.test.ts (10 tests)
 ✓ tests/manifest-processing.test.ts (20 tests)
 ✓ tests/mixer-playback.test.ts (13 tests)
 ✓ tests/synth.test.ts (5 tests)

 Test Files  5 passed (5)
      Tests  74 passed (74)
   Duration  8.96s
```

## Build

Command:

```bash
npm run build
```

(`package.json` script: `tsc --noEmit && vite build`.)

Result: **exit code 0**. TypeScript check clean; Vite v6.4.6,
26 modules transformed, built in 3.51s:

```
dist/index.html                   0.62 kB │ gzip:   0.43 kB
dist/assets/style-BA529owG.css    7.39 kB │ gzip:   2.21 kB
dist/assets/index-WZ7OQJIX.js   548.97 kB │ gzip: 145.49 kB
```

`dist/` is a build output: gitignored and excluded from the archive.

## Not rerun during archive preparation

- Browser verification (`npm run verify`): **not rerun**. The 32/32
  headless-Chromium result cited in `docs/EVIDENCE.md` is prior
  delivery evidence from 2026-12-16 (earlier that day); its text log
  is archived as `evidence/verify-log.txt`.
- Fresh `npm install` from a clean unzip: **not rerun** (prior
  delivery evidence only). The rerun above used the existing
  `node_modules`.
- Sample regeneration (`npm run samples`) and standalone rebuild
  (`npm run standalone`): **not rerun**; the shipped WAVs/standalone
  HTML were inventoried/scanned as found.

## Archive scans (2026-12-16)

- **Secret scan:** all 53 pre-existing text files in the source tree
  (excluding `node_modules/`, `dist/`, `package-lock.json`, and
  binary files; including `fez-audio-studio-standalone.html`) were
  scanned for private-key blocks, AWS access keys, GitHub tokens,
  `sk-` style API keys, Slack tokens, bearer tokens, and
  api-key/secret/token/password assignments with quoted values.
  **Result: 0 hits.** The scan was re-run over all 59 text files in
  the final archive manifest (same exclusions) after the archive
  docs were added: still **0 pattern hits**. A broader keyword grep
  (`api-key|secret|password|passwd|bearer|private-key|access-token`,
  case-insensitive) matches only this file and `docs/EVIDENCE.md`,
  where those words describe the scan itself — labelled false
  positives, no credential values. The only URLs present are
  `http://127.0.0.1:5181` (local dev server) and W3C XML namespace
  identifiers.
- **Proprietary-format scan:** no `.pak`, `.exe`, `.dll`, `.so`,
  `.dylib`, or `.bin` files anywhere in the source tree (excluding
  `node_modules/` and `dist/`). No proprietary FEZ assets are present;
  all bundled audio is original procedural synthesis
  (`docs/SAMPLE-LICENSE.md`).
- **UTF-8 check:** every non-binary file in the source tree
  (excluding `node_modules/`/`dist/`) decodes as UTF-8, including
  `fez-audio-studio-standalone.html` (557,014 bytes, < 2 MiB,
  secret-scan clean → included in the archive manifest).
- **Binary inventory:** 25 binary files, 7,550,015 bytes, NOT
  UPLOADED; path/size/SHA-256 table in `docs/EVIDENCE.md`.
  NOT UPLOADED ≠ verified.
- **`.gitignore` coverage (verified, not modified):** present and
  covering `node_modules/`, `dist/`, `scripts/.synth-bundle.mjs`,
  `*.log`, and `scripts/.bundle/`. It does **not** cover the binary
  evidence/sample files — the archive upload must therefore use the
  explicit path manifest, not a blanket `git add .`, or the
  NOT-UPLOADED binaries would be included.
