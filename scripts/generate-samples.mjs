/**
 * Generate the bundled sample WAV files from src/lib/synth.ts so the shipped
 * .wav assets are byte-identical to what the app synthesizes at runtime.
 * All samples are original procedural audio for this project (CC0-style).
 */
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bundlePath = join(root, 'scripts', '.synth-bundle.mjs');

await build({
  stdin: {
    contents: `export * from './src/lib/synth.ts'; export * from './src/lib/wav.ts';`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundlePath,
  logLevel: 'silent',
});

const { SAMPLE_DEFS, SAMPLE_RATE, encodeWavPcm16 } = await import(bundlePath);
const outDir = join(root, 'public', 'samples');
mkdirSync(outDir, { recursive: true });

let total = 0;
const manifest = [];
for (const def of SAMPLE_DEFS) {
  const pcm = def.synth(SAMPLE_RATE);
  const wav = encodeWavPcm16([pcm], SAMPLE_RATE);
  const filename = `${def.id.replace('sample-', '')}.wav`;
  writeFileSync(join(outDir, filename), wav);
  total += wav.length;
  manifest.push({
    id: def.id,
    file: filename,
    name: def.name,
    category: def.category,
    tags: def.tags,
    durationSec: Number((pcm.length / SAMPLE_RATE).toFixed(3)),
    loopable: def.loopable,
    bytes: wav.length,
    source: 'Procedurally synthesized in src/lib/synth.ts for MUSE-11',
    license: 'CC0-style dedication by the project (see docs/SAMPLE-LICENSE.md)',
  });
  console.log(`${filename}  ${(pcm.length / SAMPLE_RATE).toFixed(2)}s  ${wav.length} bytes`);
}
writeFileSync(join(outDir, 'samples-manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`\n${manifest.length} samples, ${total} bytes total -> public/samples/`);
