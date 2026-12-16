/**
 * Build a single-file standalone HTML (file:// double-click).
 * Samples are synthesized at runtime, so nothing external is needed:
 * the whole studio, including the starter library, works offline.
 * Run `npm run build` first (this script also runs it if dist/ is missing).
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
if (!existsSync(join(dist, 'index.html'))) {
  console.log('dist/ missing — running vite build…');
  execSync('npx vite build', { cwd: root, stdio: 'inherit' });
}

let html = readFileSync(join(dist, 'index.html'), 'utf8');
const assets = readdirSync(join(dist, 'assets'));
const jsFile = assets.find((f) => f.endsWith('.js'));
const cssFile = assets.find((f) => f.endsWith('.css'));
if (!jsFile) throw new Error('No JS bundle found in dist/assets');

const js = readFileSync(join(dist, 'assets', jsFile), 'utf8').replaceAll('</script', '<\\/script');
const css = cssFile ? readFileSync(join(dist, 'assets', cssFile), 'utf8') : '';

html = html.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/, () => `<script type="module">\n${js}\n</script>`);
if (cssFile) {
  html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/, () => `<style>\n${css}\n</style>`);
}
html = html.replace(
  '<title>',
  '<!-- MUSE-11 Audio & Sound Studio — single-file standalone. Samples are synthesized at runtime; works offline from file://. -->\n    <title>',
);

const out = join(root, 'fez-audio-studio-standalone.html');
writeFileSync(out, html);
console.log(`Standalone written: ${out} (${html.length} bytes)`);
