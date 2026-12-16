/**
 * MUSE-11 browser verification (headless Chromium via playwright-core).
 * Drives the REAL UI: import → preview → edit → assign → trigger/simulate →
 * spatial → mixer → export → re-import (round-trip) + invalid-config
 * rejection. Audio "hearing" is proven via AnalyserNode RMS > 0 and
 * playhead advancement (headless has no speakers — stated honestly).
 * Screenshots + demo video land in evidence/. Zero console errors required.
 */
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const evidence = join(root, 'evidence');
mkdirSync(evidence, { recursive: true });
const PORT = 5191;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wav': 'audio/wav', '.json': 'application/json' };
const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const filePath = join(root, 'dist', urlPath === '/' ? 'index.html' : urlPath);
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
  res.end(readFileSync(filePath));
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

// Import fixture: 0.6s 660Hz sine WAV, generated here (original test tone).
function sineWav(freq = 660, dur = 0.6, sr = 44100) {
  const frames = Math.round(dur * sr);
  const buf = Buffer.alloc(44 + frames * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + frames * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / sr) * 0.7 * 32767), 44 + i * 2);
  }
  return buf;
}
const fixturePath = join(evidence, 'fixture-import-tone.wav');
writeFileSync(fixturePath, sineWav());
const badFixturePath = join(evidence, 'fixture-not-audio.txt');
writeFileSync(badFixturePath, 'this is not audio');
const badManifestPath = join(evidence, 'fixture-broken-manifest.json');
writeFileSync(badManifestPath, JSON.stringify({ format: 'muse11-audio-manifest', version: 99, clips: 'nope' }));

const exe = join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const browser = await chromium.launch({
  executablePath: exe,
  args: [
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
    '--no-sandbox',
  ],
});
const context = await browser.newContext({
  viewport: { width: 1400, height: 950 },
  recordVideo: { dir: evidence, size: { width: 1280, height: 800 } },
  acceptDownloads: true,
});
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
page.on('response', (res) => {
  if (res.status() >= 400) consoleErrors.push(`HTTP ${res.status()} ${res.url()}`);
});

let passed = 0;
let failed = 0;
const results = [];
function check(name, ok, detail = '') {
  if (ok) passed++;
  else failed++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  console.log(results[results.length - 1]);
}
const shot = (name) => page.screenshot({ path: join(evidence, name), fullPage: false });
const ev = (fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => page.waitForTimeout(ms);

try {
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#clip-grid .clip-card');

  // 0. Starter library
  const clipCount = await ev(() => window.__muse11.store.clips.length);
  check('starter library loads bundled samples', clipCount === 15, `${clipCount} clips`);
  const cardCount = await page.locator('#clip-grid .clip-card').count();
  check('library grid renders all clips', cardCount === 15, `${cardCount} cards`);
  await shot('01-library.png');

  // Enable audio (autoplay policy) via real button if present
  if (await page.locator('#enable-audio').isVisible()) await page.click('#enable-audio');
  await sleep(300);
  const ctxState = await ev(() => window.__muse11.engine.contextState);
  check('AudioContext running', ctxState === 'running', ctxState);

  // 1. Import audio file through the real file input
  await page.setInputFiles('#import-input', fixturePath);
  await sleep(600);
  const afterImport = await ev(() => ({
    count: window.__muse11.store.clips.length,
    selected: window.__muse11.store.clipById(window.__muse11.store.selectedClipId)?.name,
  }));
  check('import WAV via file input', afterImport.count === 16, `clips=${afterImport.count}, selected="${afterImport.selected}"`);

  // Unsupported file is rejected with reason
  await page.setInputFiles('#import-input', badFixturePath);
  await sleep(400);
  const afterBad = await ev(() => ({
    count: window.__muse11.store.clips.length,
    log: window.__muse11.store.log[0]?.text ?? '',
  }));
  check('unsupported .txt import rejected, library unchanged', afterBad.count === 16 && /Unsupported/.test(afterBad.log), afterBad.log.slice(0, 90));

  // 2. Preview: select music loop, play, prove signal + playhead
  await ev(() => {
    window.__muse11.store.selectedClipId = 'sample-music-loop';
    window.__muse11.store.emit();
  });
  await page.click('#transport-play');
  await sleep(900);
  const playState = await ev(() => ({
    playing: window.__muse11.engine.previewPlaying,
    pos: window.__muse11.engine.previewPositionSec(),
    rms: window.__muse11.engine.level('master'),
  }));
  check('preview playing, playhead advancing', playState.playing && playState.pos > 0.3, `pos=${playState.pos.toFixed(2)}s`);
  check('analyser RMS > 0 (signal path proof)', playState.rms > 0.001, `master RMS=${playState.rms.toFixed(4)}`);
  await page.click('#transport-play'); // pause
  await sleep(200);
  const pausedPos = await ev(() => window.__muse11.engine.previewPositionSec());
  await sleep(400);
  const pausedPos2 = await ev(() => window.__muse11.engine.previewPositionSec());
  check('pause holds playhead', Math.abs(pausedPos2 - pausedPos) < 0.05, `${pausedPos.toFixed(2)}s → ${pausedPos2.toFixed(2)}s`);
  await page.click('#transport-stop');

  // Search filter
  await page.fill('#clip-search', 'sword');
  await sleep(300);
  const searchCount = await page.locator('#clip-grid .clip-card').count();
  check('search filters clips', searchCount === 1, `"sword" → ${searchCount} card(s)`);
  await page.fill('#clip-search', '');
  await sleep(200);

  // 3. Editor: trim + fade + pitch, preview AFTER, export processed WAV
  await page.click('#tab-editor');
  await sleep(400);
  await ev(() => {
    window.__muse11.store.selectedClipId = 'sample-skill-charge';
    window.__muse11.showPanel('editor');
  });
  await sleep(300);
  await ev(() => {
    const set = (id, v) => {
      const input = document.getElementById(id);
      input.value = String(v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('edit-trimStartSec', 0.2);
    set('edit-trimEndSec', 0.8);
    set('edit-fadeInSec', 0.1);
    set('edit-fadeOutSec', 0.15);
    set('edit-gain', 1.4);
    set('edit-pitchSemitones', 5);
  });
  await sleep(200);
  const editInfo = await page.locator('#editor-info').innerText();
  check('editor shows processing parameters + export info', /Trim region/.test(editInfo) && /Export result/.test(editInfo), editInfo.split('\n').slice(0, 2).join(' | '));
  await page.click('#editor-preview-after');
  await sleep(500);
  const afterPreview = await ev(() => ({
    playing: window.__muse11.engine.previewPlaying,
    rms: window.__muse11.engine.level('master'),
  }));
  check('editor AFTER preview audible (RMS>0)', afterPreview.playing && afterPreview.rms > 0.0005, `RMS=${afterPreview.rms.toFixed(4)}`);
  await shot('02-editor.png');
  const [processedDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#editor-export'),
  ]);
  const processedPath = join(evidence, 'exported-processed.wav');
  await processedDownload.saveAs(processedPath);
  const processedBytes = readFileSync(processedPath);
  check(
    'processed WAV exported as new file (RIFF header, sane size)',
    processedBytes.subarray(0, 4).toString() === 'RIFF' && processedBytes.length > 10000,
    `${processedDownload.suggestedFilename()} ${processedBytes.length} bytes`,
  );

  // 4. Event Studio: assign clip, trigger, cooldown block
  await page.click('#tab-events');
  await sleep(400);
  await page.selectOption('[data-add-clip-for="character_death"]', 'sample-knockdown-thud');
  await sleep(300);
  const assigned = await ev(() => window.__muse11.events.getAssignment('character_death').clipIds);
  check('assign clip to event via UI', assigned.includes('sample-knockdown-thud'), JSON.stringify(assigned));
  await page.click('[data-trigger-event="hit_confirmed"]');
  // Hit impact is 0.35s: poll the analyser DURING playback, take the max.
  const hitRms = await ev(async () => {
    let max = 0;
    for (let i = 0; i < 30; i++) {
      max = Math.max(max, window.__muse11.engine.level('sfx'));
      await new Promise((r) => setTimeout(r, 10));
    }
    return max;
  });
  const hitLog = await ev(() => window.__muse11.store.log.map((l) => l.text).join('\n'));
  check('trigger hit_confirmed plays assigned clip', /hit_confirmed → "Hit Impact"/.test(hitLog));
  check('event audio reaches sfx channel analyser', hitRms > 0.0005, `sfx peak RMS=${hitRms.toFixed(4)}`);

  await ev(() => {
    const input = document.getElementById('event-cooldown-ui_click');
    input.value = '5000';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.click('[data-trigger-event="ui_click"]');
  await sleep(150);
  await page.click('[data-trigger-event="ui_click"]');
  await sleep(300);
  const cooldownLog = await ev(() => window.__muse11.store.log.map((l) => l.text).join('\n'));
  check('cooldown blocks rapid retrigger (logged)', /ui_click blocked by cooldown/.test(cooldownLog));
  await shot('03-events.png');

  // Simulate sequence
  await page.click('#simulate-sequence');
  await sleep(2500);
  const simLog = await ev(() => window.__muse11.store.log.map((l) => l.text).join('\n'));
  check('event sequence simulation runs', /Simulation started/.test(simLog) && /match_start →/.test(simLog));

  // 5. Spatial: add source, move left/right/far, verify pan+gain math via readouts
  await page.click('#tab-spatial');
  await sleep(600);
  await page.selectOption('#spatial-clip-select', 'sample-ambient-wind');
  await page.click('#spatial-add-source');
  await sleep(700);
  const srcCount = await ev(() => window.__muse11.spatial.sourceCount());
  check('spatial source added (looping PannerNode)', srcCount === 1, `${srcCount} source(s)`);
  const spatialRms = await ev(() => window.__muse11.engine.level('environment'));
  check('spatial source audible on environment channel', spatialRms > 0.0005, `RMS=${spatialRms.toFixed(4)}`);

  const leftReadout = await ev(() => {
    const api = window.__muse11.spatial;
    api.moveListener(0, 6);
    api.moveSourceById(1, -10, 6);
    return api.readoutById(1);
  });
  check('source hard-left → pan ≈ -1', leftReadout.pan < -0.99, `pan=${leftReadout.pan.toFixed(3)} dist=${leftReadout.distance.toFixed(1)}m`);
  const rightReadout = await ev(() => {
    const api = window.__muse11.spatial;
    api.moveSourceById(1, 10, 6);
    return api.readoutById(1);
  });
  check('source hard-right → pan ≈ +1 (sign flips)', rightReadout.pan > 0.99, `pan=${rightReadout.pan.toFixed(3)}`);
  const nearFar = await ev(() => {
    const api = window.__muse11.spatial;
    api.moveSourceById(1, 0, 4); // 2m ahead = refDistance
    const near = api.readoutById(1);
    api.moveSourceById(1, 0, -14); // 20m ahead
    const far = api.readoutById(1);
    return { near, far };
  });
  check(
    'distance attenuation: full at ref, quieter far away',
    nearFar.near.gain === 1 && nearFar.far.gain < 0.15 && nearFar.far.gain > 0,
    `near gain=${nearFar.near.gain.toFixed(3)} far gain=${nearFar.far.gain.toFixed(3)}`,
  );
  await ev(() => window.__muse11.spatial.moveSourceById(1, -7, -4));
  await sleep(500);
  await shot('04-spatial.png');

  // 6. Mixer: mute sfx → effective 0; preview all; solo ui
  await page.click('#tab-mixer');
  await sleep(400);
  await page.click('#mixer-preview-all');
  await sleep(700);
  const mixerLevels = await ev(() => ({
    master: window.__muse11.engine.level('master'),
    music: window.__muse11.engine.level('music'),
  }));
  check('mixer multi-preview: channels sounding together', mixerLevels.master > 0.001, `master RMS=${mixerLevels.master.toFixed(4)} music=${mixerLevels.music.toFixed(4)}`);
  await page.click('#mixer-mute-sfx');
  await sleep(300);
  const sfxEff = await page.locator('[data-channel="sfx"] .eff-gain').innerText();
  check('mute sfx → effective gain 0.00', /effective 0\.00/.test(sfxEff), sfxEff);
  await page.click('#mixer-mute-sfx'); // unmute
  await page.click('#mixer-solo-ui');
  await sleep(300);
  const soloEff = await page.evaluate(() => ({
    ui: document.querySelector('[data-channel="ui"] .eff-gain')?.textContent ?? '',
    sfx: document.querySelector('[data-channel="sfx"] .eff-gain')?.textContent ?? '',
  }));
  check('solo UI silences sfx, keeps ui', /effective 0\.00/.test(soloEff.sfx) && !/effective 0\.00/.test(soloEff.ui), `ui="${soloEff.ui}" sfx="${soloEff.sfx}"`);
  await page.click('#mixer-solo-ui'); // unsolo
  await shot('05-mixer.png');

  // 7. Export manifest, mutate state, re-import → restored
  await page.click('#tab-export');
  await sleep(400);
  const exportedCooldown = await ev(() => window.__muse11.events.getAssignment('ui_click').cooldownMs);
  const [manifestDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#export-manifest'),
  ]);
  const manifestPath = join(evidence, 'exported-manifest.json');
  await manifestDownload.saveAs(manifestPath);
  const manifestJson = JSON.parse(readFileSync(manifestPath, 'utf8'));
  check(
    'manifest exported (clips+15 events+mixer+spatial)',
    manifestJson.format === 'muse11-audio-manifest' && manifestJson.events.length === 15 && manifestJson.clips.length === 16,
    `${manifestJson.clips.length} clips, ${manifestJson.events.length} events`,
  );
  await ev(() => {
    const a = window.__muse11.events.getAssignment('ui_click');
    a.cooldownMs = 123;
    window.__muse11.events.setAssignment(a);
  });
  const mutated = await ev(() => window.__muse11.events.getAssignment('ui_click').cooldownMs);
  await page.setInputFiles('#import-manifest-input', manifestPath);
  await sleep(600);
  const restored = await ev(() => window.__muse11.events.getAssignment('ui_click').cooldownMs);
  check(
    'manifest re-import restores exported state (round-trip)',
    mutated === 123 && restored === exportedCooldown,
    `exported=${exportedCooldown} mutated=${mutated} restored=${restored}`,
  );
  const importStatus = await page.locator('#export-status').innerText();
  check('import status reported', /Imported/.test(importStatus), importStatus.split('\n')[0]);

  // 8. Invalid manifest rejected, state untouched
  await page.setInputFiles('#import-manifest-input', badManifestPath);
  await sleep(500);
  const rejectStatus = await page.locator('#export-status').innerText();
  const stateAfterReject = await ev(() => window.__muse11.events.getAssignment('ui_click').cooldownMs);
  check(
    'invalid manifest REJECTED with reasons, nothing applied',
    /REJECTED/.test(rejectStatus) && stateAfterReject === exportedCooldown,
    rejectStatus.split('\n').slice(0, 2).join(' | '),
  );
  await shot('06-export.png');

  // 9. Standalone file:// build
  const standalonePath = join(root, 'fez-audio-studio-standalone.html');
  if (existsSync(standalonePath)) {
    const page2 = await context.newPage();
    const errors2 = [];
    page2.on('console', (m) => m.type() === 'error' && errors2.push(m.text()));
    page2.on('pageerror', (e) => errors2.push(e.message));
    await page2.goto(`file://${standalonePath}`);
    await page2.waitForSelector('#clip-grid .clip-card', { timeout: 15000 });
    const standaloneClips = await page2.evaluate(() => window.__muse11.store.clips.length);
    check('standalone file:// loads with starter library', standaloneClips === 15, `${standaloneClips} clips`);
    await page2.screenshot({ path: join(evidence, '07-standalone-file.png') });
    check('standalone file:// zero console errors', errors2.length === 0, errors2.join('; ') || 'none');
    await page2.close();
  } else {
    check('standalone file exists', false, 'fez-audio-studio-standalone.html missing — run npm run standalone');
  }
} catch (err) {
  check('verification script completed without exception', false, String(err).slice(0, 300));
  await shot('99-failure.png').catch(() => {});
}

check('zero console errors (main app)', consoleErrors.length === 0, consoleErrors.join('; ') || 'none');

await context.close(); // flushes video
await browser.close();
server.close();

const summary = `\nBrowser verification: ${passed} passed, ${failed} failed, ${passed + failed} total`;
console.log(summary);
writeFileSync(join(evidence, 'verify-log.txt'), `${results.join('\n')}\n${summary}\n`);
process.exit(failed === 0 ? 0 : 1);
