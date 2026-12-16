import {
  CATEGORY_LABELS,
  defaultEditParams,
  encodeWavPcm16,
  processPcm,
  rateToSemitones,
  resamplePcm,
  semitonesToRate,
  validateEditParams,
  type ClipMeta,
  type EditParams,
} from '../lib/index';
import type { StudioStore } from './store';
import type { TransportController } from './transport';
import type { Panel } from './panel-library';
import { button, computePeaks, downloadBlob, drawWaveform, el, formatBytes, formatTime, sliderRow, type SliderRow } from './ui-helpers';

export function createEditorPanel(store: StudioStore, transport: TransportController, toast: (msg: string) => void): Panel {
  const root = el('section', 'panel');
  root.id = 'panel-editor';
  const card = el('div', 'card');
  card.append(el('h2', undefined, 'Audio Editing & Processing'));
  card.append(
    el(
      'p',
      'hint',
      'Non-destructive: edits are parameters only. Export renders a NEW WAV file; the original clip is never overwritten. ' +
        'Pitch is varispeed resampling (pitch + speed together, like playbackRate) — not formant-preserving time-stretch.',
    ),
  );

  const clipSelect = el('select', 'select');
  clipSelect.id = 'editor-clip-select';
  clipSelect.addEventListener('change', () => {
    store.selectedClipId = clipSelect.value;
    rebuild();
  });
  const toolbar = el('div', 'toolbar');
  toolbar.append(el('span', 'hint', 'Clip:'), clipSelect);
  card.append(toolbar);

  const wave = el('canvas', 'waveform tall');
  wave.id = 'editor-waveform';
  card.append(wave);

  const controls = el('div', 'two-col');
  const left = el('div');
  const right = el('div');
  controls.append(left, right);
  card.append(controls);

  const infoBox = el('div');
  infoBox.id = 'editor-info';
  card.append(infoBox);

  const actions = el('div', 'toolbar');
  const beforeBtn = button('▶ Preview BEFORE (original)', 'btn', () => preview(false));
  beforeBtn.id = 'editor-preview-before';
  const afterBtn = button('▶ Preview AFTER (processed)', 'btn primary', () => preview(true));
  afterBtn.id = 'editor-preview-after';
  const stopBtn = button('■ Stop', 'btn', () => store.engine.stopPreview());
  const loopBtn = button('Loop region: off', 'btn', () => {
    transport.loop = !transport.loop;
    loopBtn.textContent = `Loop region: ${transport.loop ? 'on' : 'off'}`;
    loopBtn.classList.toggle('toggle-on', transport.loop);
  });
  loopBtn.id = 'editor-loop';
  const resetBtn = button('Reset edits', 'btn', () => {
    const clip = current();
    if (!clip) return;
    store.edits.set(clip.id, defaultEditParams(clip.durationSec));
    rebuild();
  });
  const exportBtn = button('⬇ Export processed WAV (new file)', 'btn primary', exportProcessed);
  exportBtn.id = 'editor-export';
  const addBtn = button('Add processed to library', 'btn', addToLibrary);
  actions.append(beforeBtn, afterBtn, stopBtn, loopBtn, resetBtn, exportBtn, addBtn);
  card.append(actions);
  root.append(card);

  let sliders: Record<string, SliderRow> = {};
  let peaks: { min: Float32Array; max: Float32Array } | null = null;

  function current(): ClipMeta | undefined {
    return store.selectedClipId ? store.clipById(store.selectedClipId) : undefined;
  }
  function params(): EditParams | undefined {
    const clip = current();
    return clip ? store.edits.get(clip.id) : undefined;
  }

  function rebuild(): void {
    clipSelect.replaceChildren();
    for (const clip of store.clips) {
      const o = el('option', undefined, `${clip.name} (${CATEGORY_LABELS[clip.category]})`);
      o.value = clip.id;
      clipSelect.append(o);
    }
    const clip = current();
    if (clip) clipSelect.value = clip.id;
    left.replaceChildren();
    right.replaceChildren();
    sliders = {};
    const p = params();
    if (!clip || !p) {
      infoBox.textContent = 'No clip selected.';
      return;
    }
    const buffer = store.engine.getBuffer(clip.id);
    peaks = buffer ? computePeaks(buffer) : null;
    const dur = clip.durationSec;
    const sec = (v: number) => `${v.toFixed(3)}s`;
    const mk = (
      parent: HTMLElement,
      key: keyof EditParams,
      label: string,
      min: number,
      max: number,
      step: number,
      format: (v: number) => string,
    ) => {
      const row = sliderRow(label, min, max, step, p[key], format, (v) => {
        p[key] = v;
        drawWave();
        renderInfo();
      });
      row.input.id = `edit-${key}`;
      sliders[key] = row;
      parent.append(row.root);
    };
    left.append(el('h3', undefined, 'Trim & loop region'));
    mk(left, 'trimStartSec', 'Trim start', 0, dur, 0.005, sec);
    mk(left, 'trimEndSec', 'Trim end', 0, dur, 0.005, sec);
    mk(left, 'loopStartSec', 'Loop start', 0, dur, 0.005, sec);
    mk(left, 'loopEndSec', 'Loop end', 0, dur, 0.005, sec);
    right.append(el('h3', undefined, 'Fades, gain, pitch'));
    mk(right, 'fadeInSec', 'Fade in', 0, Math.min(2, dur), 0.01, sec);
    mk(right, 'fadeOutSec', 'Fade out', 0, Math.min(2, dur), 0.01, sec);
    mk(right, 'gain', 'Gain', 0, 3, 0.01, (v) => `${v.toFixed(2)}×`);
    const pitchRow = sliderRow(
      'Pitch (semitones)',
      -12,
      12,
      0.1,
      rateToSemitones(p.pitchRate),
      (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} st (${semitonesToRate(v).toFixed(3)}×)`,
      (v) => {
        p.pitchRate = semitonesToRate(v);
        renderInfo();
      },
    );
    pitchRow.input.id = 'edit-pitchSemitones';
    right.append(pitchRow.root);
    drawWave();
    renderInfo();
  }

  function drawWave(): void {
    const clip = current();
    const p = params();
    if (!clip || !p || !peaks) return;
    const pos = transport.currentClipId === clip.id ? transport.positionSec() : undefined;
    drawWaveform(wave, peaks, clip.durationSec, {
      trimStartSec: p.trimStartSec,
      trimEndSec: p.trimEndSec,
      loopStartSec: p.loopStartSec,
      loopEndSec: p.loopEndSec,
      playheadSec: pos,
    });
  }

  function renderInfo(): void {
    const clip = current();
    const p = params();
    if (!clip || !p) return;
    const validation = validateEditParams(p, clip.durationSec);
    const c = validation.clamped;
    const outDur = (c.trimEndSec - c.trimStartSec) / c.pitchRate;
    const estBytes = 44 + Math.round(outDur * clip.sampleRate) * clip.channels * 2;
    infoBox.replaceChildren();
    const dl = el('dl', 'kv');
    const rows: [string, string][] = [
      ['Original', `${clip.sourceName} · ${formatTime(clip.durationSec)} · ${clip.sampleRate} Hz · ${clip.channels} ch · ${formatBytes(clip.sizeBytes)}`],
      ['Trim region', `${c.trimStartSec.toFixed(3)}s → ${c.trimEndSec.toFixed(3)}s (${(c.trimEndSec - c.trimStartSec).toFixed(3)}s)`],
      ['Fades', `in ${c.fadeInSec.toFixed(3)}s · out ${c.fadeOutSec.toFixed(3)}s`],
      ['Gain / pitch', `${c.gain.toFixed(2)}× · ${c.pitchRate.toFixed(3)}× (${rateToSemitones(c.pitchRate).toFixed(1)} semitones)`],
      ['Loop region', `${c.loopStartSec.toFixed(3)}s → ${c.loopEndSec.toFixed(3)}s`],
      ['Export result', `WAV PCM16 · ${outDur.toFixed(3)}s · ≈ ${formatBytes(estBytes)} · new file, original preserved`],
    ];
    if (!validation.ok) rows.push(['⚠ Validation', validation.errors.join('; ')]);
    for (const [k, v] of rows) {
      dl.append(el('dt', undefined, k), el('dd', undefined, v));
    }
    infoBox.append(dl);
  }

  function preview(processed: boolean): void {
    const clip = current();
    const p = params();
    if (!clip || !p) return;
    if (!processed) {
      transport.play(clip, { loop: transport.loop });
      return;
    }
    const validation = validateEditParams(p, clip.durationSec);
    if (!validation.ok) {
      toast(`Cannot preview: ${validation.errors.join('; ')}`);
      return;
    }
    const c = validation.clamped;
    transport.play(
      clip,
      {
        loop: transport.loop,
        loopStartSec: c.loopStartSec,
        loopEndSec: c.loopEndSec,
        rate: transport.rate * c.pitchRate,
        volume: transport.volume * c.gain,
        trimStartSec: c.trimStartSec,
        trimEndSec: c.trimEndSec,
        fadeInSec: c.fadeInSec,
        fadeOutSec: c.fadeOutSec,
      },
      c.trimStartSec,
    );
  }

  function renderProcessed(): { channels: Float32Array[]; sampleRate: number; filename: string } | null {
    const clip = current();
    const p = params();
    if (!clip || !p) return null;
    const buffer = store.engine.getBuffer(clip.id);
    if (!buffer) return null;
    const validation = validateEditParams(p, clip.durationSec);
    if (!validation.ok) {
      toast(`Cannot export: ${validation.errors.join('; ')}`);
      store.addLog('error', `Export rejected: ${validation.errors.join('; ')}`);
      return null;
    }
    const c = validation.clamped;
    const srcChannels: Float32Array[] = [];
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) srcChannels.push(buffer.getChannelData(ch));
    const trimmed = processPcm(srcChannels, buffer.sampleRate, c);
    const channels = resamplePcm(trimmed.channels, c.pitchRate);
    const filename = `${clip.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase()}-processed.wav`;
    return { channels, sampleRate: buffer.sampleRate, filename };
  }

  function exportProcessed(): void {
    const rendered = renderProcessed();
    if (!rendered) return;
    const wav = encodeWavPcm16(rendered.channels, rendered.sampleRate);
    downloadBlob(new Blob([wav as BlobPart], { type: 'audio/wav' }), rendered.filename);
    const dur = (rendered.channels[0]?.length ?? 0) / rendered.sampleRate;
    store.addLog('export', `Exported ${rendered.filename} (${dur.toFixed(3)}s, ${formatBytes(wav.length)}, PCM16 WAV) — original preserved`);
    toast(`Exported ${rendered.filename} (${formatBytes(wav.length)})`);
  }

  function addToLibrary(): void {
    const clip = current();
    const rendered = renderProcessed();
    if (!clip || !rendered) return;
    const meta = store.addProcessedClip(`${clip.name} (processed)`, clip.category, rendered.channels, rendered.sampleRate);
    store.selectedClipId = meta.id;
    toast(`Added "${meta.name}" to library`);
    rebuild();
  }

  store.subscribe(() => {
    // Keep clip list fresh without clobbering slider drags: only rebuild
    // when the selected clip or clip count changed.
    const clip = current();
    if (clipSelect.options.length !== store.clips.length || (clip && clipSelect.value !== clip.id)) rebuild();
  });
  rebuild();

  return {
    root,
    onShow: () => rebuild(),
    tick: () => {
      if (transport.playing) drawWave();
    },
  };
}
