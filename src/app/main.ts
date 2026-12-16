import './styles.css';
import { StudioStore } from './store';
import { TransportController } from './transport';
import { createLibraryPanel, type Panel } from './panel-library';
import { createEditorPanel } from './panel-editor';
import { createEventsPanel } from './panel-events';
import { createSpatialPanel } from './panel-spatial';
import { createMixerPanel } from './panel-mixer';
import { createExportPanel } from './panel-export';
import { button, el } from './ui-helpers';

const store = new StudioStore();
const transport = new TransportController(store);

const app = document.getElementById('app')!;

let toastTimer = 0;
function toast(message: string): void {
  document.querySelector('.toast')?.remove();
  const node = el('div', 'toast', message);
  document.body.append(node);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.remove(), 3600);
}

const header = el('header', 'app-header');
const title = el('div', 'app-title');
title.append(document.createTextNode('MUSE-11 — Audio & Sound Studio '), el('span', 'sub', '· FEZ Reborn'));
const ctxState = el('span', 'ctx-state');
ctxState.id = 'ctx-state';
const resumeBtn = button('Enable audio', 'btn small primary', async () => {
  await store.engine.resume();
  toast(`AudioContext: ${store.engine.contextState}`);
});
resumeBtn.id = 'enable-audio';
header.append(title, el('div', 'header-spacer'), ctxState, resumeBtn);
app.append(header);

const panels: { id: string; label: string; panel: Panel }[] = [
  { id: 'library', label: 'Asset Browser', panel: createLibraryPanel(store, transport, toast) },
  { id: 'editor', label: 'Editor', panel: createEditorPanel(store, transport, toast) },
  { id: 'events', label: 'Event Studio', panel: createEventsPanel(store, toast) },
  { id: 'spatial', label: 'Spatial Playground', panel: createSpatialPanel(store, toast) },
  { id: 'mixer', label: 'Mixer', panel: createMixerPanel(store, toast) },
  { id: 'export', label: 'Integration & Export', panel: createExportPanel(store, toast) },
];

const tabs = el('nav', 'tabs');
const main = el('main', 'main');
let activeId = 'library';
function showPanel(id: string): void {
  activeId = id;
  for (const entry of panels) {
    entry.panel.root.classList.toggle('active', entry.id === id);
  }
  tabs.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.panel === id);
  });
  panels.find((p) => p.id === id)?.panel.onShow?.();
}
for (const entry of panels) {
  const btn = button(entry.label, 'tab-btn', () => showPanel(entry.id));
  btn.dataset.panel = entry.id;
  btn.id = `tab-${entry.id}`;
  tabs.append(btn);
  main.append(entry.panel.root);
}
app.append(tabs, main);
showPanel('library');

store.addLog('info', `Studio ready: ${store.clips.length} bundled sample clips loaded (procedurally generated, CC0-style). Import your own audio in the Asset Browser.`);

// Single rAF loop: meters, playheads, spatial render, context state.
function frame(): void {
  const state = store.engine.contextState;
  const label = `AudioContext: ${state} · ${store.engine.ctx.sampleRate} Hz`;
  if (ctxState.textContent !== label) ctxState.textContent = label;
  resumeBtn.style.display = state === 'running' ? 'none' : '';
  panels.find((p) => p.id === activeId)?.panel.tick?.();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// First user gesture anywhere unlocks audio (browser autoplay policy).
window.addEventListener('pointerdown', () => void store.engine.resume(), { once: true });

// Verification / integration hooks. Same objects the UI uses — no test-only paths.
const spatialPanel = panels.find((p) => p.id === 'spatial')!.panel as Panel & {
  spatialApi?: unknown;
};
const exportPanel = panels.find((p) => p.id === 'export')!.panel.root as HTMLElement & {
  importManifestText?: (text: string, name: string) => Promise<boolean>;
};
(window as unknown as { __muse11: unknown }).__muse11 = {
  version: '1.0.0',
  store,
  engine: store.engine,
  events: store.events,
  transport,
  showPanel,
  spatial: spatialPanel.spatialApi,
  importManifestText: exportPanel.importManifestText,
};
