/** Bundle examples/simulated-game.ts into a runnable single-file HTML page. */
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const result = await build({
  entryPoints: [join(root, 'examples/simulated-game.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  write: false,
  logLevel: 'silent',
});
const js = result.outputFiles[0].text.replaceAll('</script', '<\\/script');
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>MUSE-11 library example — simulated game</title>
<style>
  body { background:#0b1017; color:#e2e8f0; font-family:system-ui,sans-serif; margin:32px; }
  button { background:#0369a1; color:#fff; border:1px solid #38bdf8; border-radius:8px; padding:10px 18px; margin:0 8px 12px 0; font-size:15px; cursor:pointer; min-width:0; }
  #log { background:#0a111c; border:1px solid #24334a; border-radius:10px; padding:14px; height:320px; overflow-y:auto; font-family:ui-monospace,monospace; font-size:13px; }
  .hint { color:#94a3b8; max-width:720px; }
</style>
</head>
<body>
<h1>Simulated game → MUSE-11 audio library</h1>
<p class="hint">This page uses only <code>src/lib</code> (no studio UI). The fake game decides hits and damage;
audio merely reacts to events. Presentation only — audio never controls combat outcomes.</p>
<div>
  <button id="btn-start">Match start</button>
  <button id="btn-walk">Walk (4 steps)</button>
  <button id="btn-attack">Attack</button>
  <button id="btn-hurt">Take damage</button>
</div>
<div id="log"></div>
<script>
${js}
</script>
</body>
</html>
`;
const out = join(root, 'examples', 'simulated-game.html');
writeFileSync(out, html);
console.log(`Example written: ${out} (${Buffer.byteLength(html)} bytes)`);
