import { parseManifest, serializeManifest } from '../lib/index';
import type { StudioStore } from './store';
import type { Panel } from './panel-library';
import { button, downloadBlob, el } from './ui-helpers';

export function createExportPanel(store: StudioStore, toast: (msg: string) => void): Panel {
  const root = el('section', 'panel');
  root.id = 'panel-export';
  const card = el('div', 'card');
  card.append(el('h2', undefined, 'Integration & Export'));
  card.append(
    el(
      'p',
      'hint',
      'The full manifest carries clip metadata, all 15 event assignments, mixer state, and spatial settings. ' +
        'Import is strictly validated: an invalid config is rejected with reasons and nothing is applied. ' +
        'Audio data itself is not embedded — clips are referenced by id, so bundled samples round-trip anywhere; ' +
        'imported files must be re-imported on the target machine (the importer tells you which).',
    ),
  );

  const status = el('div', 'log-box');
  status.id = 'export-status';
  status.style.height = 'auto';
  status.style.minHeight = '90px';

  const toolbar = el('div', 'toolbar');
  const exportBtn = button('⬇ Export full manifest JSON', 'btn primary', () => {
    const manifest = store.buildManifest();
    downloadBlob(new Blob([serializeManifest(manifest)], { type: 'application/json' }), 'fez-audio-manifest.json');
    store.addLog('export', `Exported manifest: ${manifest.clips.length} clips, ${manifest.events.length} events, mixer + spatial`);
    showStatus([`Exported fez-audio-manifest.json — ${manifest.clips.length} clips, ${manifest.events.length} events.`], 'export');
    toast('Manifest exported');
  });
  exportBtn.id = 'export-manifest';

  const importInput = el('input', 'hidden-input');
  importInput.type = 'file';
  importInput.accept = 'application/json,.json';
  importInput.id = 'import-manifest-input';
  const importBtn = button('⬆ Import manifest JSON', 'btn', () => importInput.click());
  importBtn.id = 'import-manifest';
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    await importManifestText(await file.text(), file.name);
  });

  const copyBtn = button('Copy manifest to clipboard', 'btn', async () => {
    try {
      await navigator.clipboard.writeText(serializeManifest(store.buildManifest()));
      toast('Manifest copied to clipboard');
    } catch {
      toast('Clipboard unavailable in this browser context');
    }
  });
  toolbar.append(exportBtn, importBtn, copyBtn, importInput);
  card.append(toolbar, status);

  const guide = el('div', 'card');
  guide.append(el('h2', undefined, 'Using the library in a game'));
  const pre = el('pre');
  pre.style.overflowX = 'auto';
  pre.style.fontSize = '12.5px';
  pre.textContent = [
    "import { AudioEngine, AudioEventEngine, parseManifest } from './lib/index';",
    '',
    'const engine = new AudioEngine();            // Web Audio + mixer graph',
    'const audio = new AudioEventEngine({ player: engine });',
    '',
    '// Load config exported from this studio (validated, never half-applied):',
    "const result = parseManifest(await (await fetch('fez-audio-manifest.json')).text());",
    'if (result.ok) for (const a of result.manifest.events) audio.setAssignment(a);',
    '',
    '// Game code only reports what happened — presentation only:',
    "audio.trigger('hit_confirmed');   // never drives damage or hit detection",
    "audio.trigger('ui_click');",
  ].join('\n');
  guide.append(
    el('p', 'hint', 'Full guide: docs/INTEGRATION.md · Runnable example: examples/simulated-game.html'),
    pre,
  );
  root.append(card, guide);

  function showStatus(lines: string[], kind: 'info' | 'error' | 'export'): void {
    status.replaceChildren();
    for (const line of lines) status.append(el('div', `log-${kind}`, line));
  }

  async function importManifestText(text: string, sourceName: string): Promise<boolean> {
    const result = parseManifest(text);
    if (!result.ok) {
      showStatus([`Import REJECTED (${sourceName}) — nothing was applied:`, ...result.errors.map((e) => `• ${e}`)], 'error');
      store.addLog('error', `Manifest import rejected: ${result.errors.join('; ')}`);
      toast('Manifest rejected — see reasons');
      return false;
    }
    const notes = store.applyManifest(result.manifest);
    const lines = [
      `Imported ${sourceName}: ${result.manifest.clips.length} clips, ${result.manifest.events.length} events, mixer + spatial applied.`,
      ...result.warnings.map((w) => `warning: ${w}`),
      ...notes,
    ];
    showStatus(lines, 'info');
    store.addLog('export', `Imported manifest from ${sourceName} (${result.warnings.length} warnings, ${notes.length} missing-audio notes)`);
    toast('Manifest imported');
    return true;
  }

  showStatus(['Ready. Export a manifest, change something, then import it back to verify the round-trip.'], 'info');

  // Exposed for the browser verification script (same code path as the file input).
  (root as unknown as { importManifestText: typeof importManifestText }).importManifestText = importManifestText;

  return { root };
}
