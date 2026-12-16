import {
  BUILTIN_PRESETS,
  CATEGORY_TO_CHANNEL,
  MIXER_CHANNELS,
  cloneMixerState,
  effectiveGain,
  gainToDb,
  type MixerChannelName,
} from '../lib/index';
import type { StudioStore } from './store';
import type { Panel } from './panel-library';
import { button, downloadBlob, el, sliderRow } from './ui-helpers';

export function createMixerPanel(store: StudioStore, toast: (msg: string) => void): Panel {
  const root = el('section', 'panel');
  root.id = 'panel-mixer';
  const card = el('div', 'card');
  card.append(el('h2', undefined, 'Audio Mixer'));
  card.append(
    el(
      'p',
      'hint',
      'Channel gain → analyser meter → master. Mute is the safety (muted+soloed stays silent); if any channel is soloed, ' +
        'non-solo channels are silent. Meters show real AnalyserNode RMS levels.',
    ),
  );

  const toolbar = el('div', 'toolbar');
  const presetSelect = el('select', 'select');
  presetSelect.id = 'mixer-preset';
  const previewAllBtn = button('▶ Preview all channels at once', 'btn primary', previewAll);
  previewAllBtn.id = 'mixer-preview-all';
  const savePresetBtn = button('Save as preset', 'btn', () => {
    const name = window.prompt('Preset name:', `My preset ${store.customPresets.length + 1}`);
    if (!name) return;
    store.customPresets.push({ name, state: cloneMixerState(store.mixer) });
    store.persist();
    renderPresets();
    toast(`Saved mixer preset "${name}"`);
  });
  const exportBtn = button('⬇ Export mixer JSON', 'btn', () => {
    downloadBlob(
      new Blob([JSON.stringify({ format: 'muse11-mixer-config', version: 1, mixer: store.mixer }, null, 2)], { type: 'application/json' }),
      'fez-audio-mixer.json',
    );
    store.addLog('export', 'Exported mixer configuration JSON');
    toast('Mixer config exported');
  });
  exportBtn.id = 'export-mixer';
  toolbar.append(el('span', 'hint', 'Preset:'), presetSelect, previewAllBtn, savePresetBtn, exportBtn);
  card.append(toolbar);

  const grid = el('div', 'mixer-grid');
  grid.id = 'mixer-grid';
  card.append(grid);
  root.append(card);

  const meterFills = new Map<MixerChannelName, HTMLElement>();
  const effLabels = new Map<MixerChannelName, HTMLElement>();

  function renderPresets(): void {
    presetSelect.replaceChildren();
    const placeholder = el('option', undefined, 'Load preset…');
    placeholder.value = '';
    presetSelect.append(placeholder);
    for (const preset of [...BUILTIN_PRESETS, ...store.customPresets]) {
      const o = el('option', undefined, preset.name);
      o.value = preset.name;
      presetSelect.append(o);
    }
  }
  presetSelect.addEventListener('change', () => {
    const preset = [...BUILTIN_PRESETS, ...store.customPresets].find((p) => p.name === presetSelect.value);
    if (preset) {
      store.setMixer(cloneMixerState(preset.state));
      renderStrips();
      toast(`Loaded mixer preset "${preset.name}"`);
    }
    presetSelect.value = '';
  });

  function previewAll(): void {
    void store.engine.resume();
    // One representative clip per channel, all at once.
    const picks: [Exclude<MixerChannelName, 'master'>, string][] = [
      ['music', 'sample-music-loop'],
      ['sfx', 'sample-hit-impact'],
      ['character', 'sample-voice-attack'],
      ['environment', 'sample-ambient-wind'],
      ['ui', 'sample-ui-confirm'],
    ];
    let played = 0;
    for (const [channel, clipId] of picks) {
      const clip = store.clipById(clipId) ?? store.clips.find((c) => CATEGORY_TO_CHANNEL[c.category] === channel);
      if (clip && store.engine.playOnce(clip.id, 0.9, 1, channel)) played++;
    }
    store.addLog('play', `Mixer multi-preview: ${played} channels playing simultaneously`);
  }

  function renderStrips(): void {
    grid.replaceChildren();
    meterFills.clear();
    effLabels.clear();
    for (const channel of MIXER_CHANNELS) {
      const state = store.mixer[channel];
      const strip = el('div', `channel-strip${channel === 'master' ? ' master' : ''}`);
      strip.dataset.channel = channel;
      strip.append(el('div', 'channel-name', channel));
      const meter = el('div', 'meter');
      const fill = el('div', 'meter-fill');
      meter.append(fill);
      meterFills.set(channel, fill);
      strip.append(meter);
      const vol = sliderRow('Volume', 0, 1.5, 0.01, state.volume, (v) => v.toFixed(2), (v) => {
        const next = cloneMixerState(store.mixer);
        next[channel].volume = v;
        store.setMixer(next);
        updateEffLabels();
      });
      vol.input.id = `mixer-volume-${channel}`;
      // Slider label column is wide in rows; in a strip stack it vertically.
      vol.root.style.flexDirection = 'column';
      vol.root.style.alignItems = 'stretch';
      strip.append(vol.root);
      const msRow = el('div', 'ms-row');
      const muteBtn = button('Mute', `btn small${state.muted ? ' mute-on' : ''}`, () => {
        const next = cloneMixerState(store.mixer);
        next[channel].muted = !next[channel].muted;
        store.setMixer(next);
        renderStrips();
      });
      muteBtn.id = `mixer-mute-${channel}`;
      msRow.append(muteBtn);
      if (channel !== 'master') {
        const soloBtn = button('Solo', `btn small${state.solo ? ' solo-on' : ''}`, () => {
          const next = cloneMixerState(store.mixer);
          next[channel].solo = !next[channel].solo;
          store.setMixer(next);
          renderStrips();
        });
        soloBtn.id = `mixer-solo-${channel}`;
        msRow.append(soloBtn);
        const testBtn = button('▶ Test', 'btn small', () => {
          void store.engine.resume();
          const clip =
            (store.selectedClipId ? store.clipById(store.selectedClipId) : undefined) ??
            store.clips.find((c) => CATEGORY_TO_CHANNEL[c.category] === channel);
          if (clip) {
            store.engine.playOnce(clip.id, 0.95, 1, channel);
            store.addLog('play', `Mixer test: "${clip.name}" → ${channel} channel`);
          }
        });
        testBtn.id = `mixer-test-${channel}`;
        msRow.append(testBtn);
      }
      strip.append(msRow);
      const eff = el('div', 'eff-gain');
      effLabels.set(channel, eff);
      strip.append(eff);
      grid.append(strip);
    }
    updateEffLabels();
  }

  function updateEffLabels(): void {
    for (const channel of MIXER_CHANNELS) {
      const label = effLabels.get(channel);
      if (!label) continue;
      const g = effectiveGain(store.mixer, channel);
      const db = gainToDb(g);
      label.textContent = `effective ${g.toFixed(2)}× (${Number.isFinite(db) ? `${db.toFixed(1)} dB` : '-∞ dB'})`;
    }
  }

  renderPresets();
  renderStrips();

  return {
    root,
    onShow: () => {
      renderPresets();
      renderStrips();
    },
    tick: () => {
      for (const channel of MIXER_CHANNELS) {
        const fill = meterFills.get(channel);
        if (!fill) continue;
        const level = store.engine.level(channel);
        const pct = Math.min(100, Math.round(level * 160));
        const next = `${pct}%`;
        if (fill.style.width !== next) fill.style.width = next;
      }
    },
  };
}
