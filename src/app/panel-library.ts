import {
  CATEGORY_LABELS,
  CLIP_CATEGORIES,
  type ClipCategory,
  type ClipMeta,
} from '../lib/index';
import type { StudioStore } from './store';
import type { TransportController } from './transport';
import { button, computePeaks, drawWaveform, el, formatBytes, formatTime, selectEl, sliderRow } from './ui-helpers';

export interface Panel {
  root: HTMLElement;
  onShow?: () => void;
  tick?: () => void;
}

export function createLibraryPanel(store: StudioStore, transport: TransportController, toast: (msg: string) => void): Panel {
  const root = el('section', 'panel');
  root.id = 'panel-library';

  const card = el('div', 'card');
  card.append(el('h2', undefined, 'Audio Asset Browser'));
  card.append(
    el(
      'p',
      'hint',
      'Import WAV / MP3 / OGG / FLAC (FLAC & OGG decode depends on the browser — failures are reported, never faked). ' +
        'Bundled starter clips are procedurally synthesized for this project (CC0-style, see docs/SAMPLE-LICENSE.md). Originals are never modified.',
    ),
  );

  // Import drop zone
  const drop = el('div', 'drop-zone', 'Drag & drop audio files here, or click to browse');
  drop.id = 'drop-zone';
  const fileInput = el('input', 'hidden-input');
  fileInput.type = 'file';
  fileInput.accept = 'audio/*,.wav,.mp3,.ogg,.oga,.flac,.m4a,.aac,.webm';
  fileInput.multiple = true;
  fileInput.id = 'import-input';
  drop.append(fileInput);
  drop.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    if (fileInput.files?.length) {
      const { imported, errors } = await store.importFiles(fileInput.files);
      toast(imported.length ? `Imported ${imported.length} clip(s)` : `Import failed: ${errors[0] ?? 'no files'}`);
      fileInput.value = '';
    }
  });
  for (const evt of ['dragenter', 'dragover'] as const) {
    drop.addEventListener(evt, (e) => {
      e.preventDefault();
      drop.classList.add('dragging');
    });
  }
  for (const evt of ['dragleave', 'drop'] as const) {
    drop.addEventListener(evt, (e) => {
      e.preventDefault();
      drop.classList.remove('dragging');
    });
  }
  drop.addEventListener('drop', async (e) => {
    const files = (e as DragEvent).dataTransfer?.files;
    if (files?.length) {
      const { imported, errors } = await store.importFiles(files);
      toast(imported.length ? `Imported ${imported.length} clip(s)` : `Import failed: ${errors[0] ?? 'no files'}`);
    }
  });
  card.append(drop);

  // Filters
  let search = '';
  let categoryFilter: ClipCategory | 'all' | 'favorites' = 'all';
  const toolbar = el('div', 'toolbar');
  const searchInput = el('input', 'text-input');
  searchInput.placeholder = 'Search name or tag…';
  searchInput.id = 'clip-search';
  searchInput.addEventListener('input', () => {
    search = searchInput.value.toLowerCase();
    renderGrid();
  });
  const catSelect = el('select', 'select');
  catSelect.id = 'category-filter';
  const allOpt = el('option', undefined, 'All categories');
  allOpt.value = 'all';
  const favOpt = el('option', undefined, '★ Favorites');
  favOpt.value = 'favorites';
  catSelect.append(allOpt, favOpt);
  for (const c of CLIP_CATEGORIES) {
    const o = el('option', undefined, CATEGORY_LABELS[c]);
    o.value = c;
    catSelect.append(o);
  }
  catSelect.addEventListener('change', () => {
    categoryFilter = catSelect.value as typeof categoryFilter;
    renderGrid();
  });
  const countLabel = el('span', 'hint');
  toolbar.append(searchInput, catSelect, countLabel);
  card.append(toolbar);

  // Shared transport for selected clip
  const transportBox = el('div', 'card');
  transportBox.id = 'transport-box';
  const transportTitle = el('h3', undefined, 'Preview transport');
  const wave = el('canvas', 'waveform tall');
  wave.id = 'transport-waveform';
  const transportRow = el('div', 'transport');
  const playBtn = button('▶ Play', 'btn primary', () => {
    const clip = selected();
    if (clip) transport.toggle(clip);
    syncTransportButtons();
  });
  playBtn.id = 'transport-play';
  const stopBtn = button('■ Stop', 'btn', () => {
    store.engine.stopPreview();
    syncTransportButtons();
  });
  stopBtn.id = 'transport-stop';
  const loopBtn = button('Loop: off', 'btn', () => {
    transport.loop = !transport.loop;
    loopBtn.textContent = `Loop: ${transport.loop ? 'on' : 'off'}`;
    loopBtn.classList.toggle('toggle-on', transport.loop);
    const clip = selected();
    if (clip && transport.playing && transport.currentClipId === clip.id) transport.play(clip, {}, transport.positionSec());
  });
  loopBtn.id = 'transport-loop';
  const timeLabel = el('span', 'time-label', '0:00.00 / 0:00.00');
  timeLabel.id = 'transport-time';
  transportRow.append(playBtn, stopBtn, loopBtn, timeLabel);
  const volRow = sliderRow('Preview volume', 0, 1.5, 0.01, transport.volume, (v) => v.toFixed(2), (v) => {
    transport.volume = v;
    store.engine.setPreviewVolume(v);
  });
  const rateRow = sliderRow('Playback speed', 0.25, 2, 0.01, transport.rate, (v) => `${v.toFixed(2)}×`, (v) => {
    transport.rate = v;
    store.engine.setPreviewRate(v);
  });
  transportBox.append(transportTitle, wave, transportRow, volRow.root, rateRow.root);
  wave.addEventListener('pointerdown', (e) => {
    const clip = selected();
    if (!clip) return;
    const rect = wave.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const pos = frac * clip.durationSec;
    if (transport.currentClipId === clip.id) store.engine.seekPreview(pos);
    else transport.play(clip, {}, pos);
    syncTransportButtons();
  });

  const grid = el('div', 'clip-grid');
  grid.id = 'clip-grid';
  card.append(grid);
  root.append(card, transportBox);

  const peaksCache = new Map<string, { min: Float32Array; max: Float32Array }>();
  function peaksFor(clip: ClipMeta) {
    let peaks = peaksCache.get(clip.id);
    if (!peaks) {
      const buffer = store.engine.getBuffer(clip.id);
      peaks = buffer ? computePeaks(buffer) : { min: new Float32Array(2), max: new Float32Array(2) };
      peaksCache.set(clip.id, peaks);
    }
    return peaks;
  }
  function selected(): ClipMeta | undefined {
    return store.selectedClipId ? store.clipById(store.selectedClipId) : undefined;
  }
  function syncTransportButtons(): void {
    const clip = selected();
    const isPlaying = !!clip && transport.playing && transport.currentClipId === clip.id;
    playBtn.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
  }

  function renderGrid(): void {
    const visible = store.clips.filter((clip) => {
      if (categoryFilter === 'favorites' && !clip.favorite) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'favorites' && clip.category !== categoryFilter) return false;
      if (search && !clip.name.toLowerCase().includes(search) && !clip.tags.some((t) => t.toLowerCase().includes(search))) return false;
      return true;
    });
    countLabel.textContent = `${visible.length} / ${store.clips.length} clips`;
    grid.replaceChildren();
    for (const clip of visible) grid.append(clipCard(clip));
    // Draw waveforms after insertion so clientWidth is real.
    requestAnimationFrame(() => {
      grid.querySelectorAll<HTMLCanvasElement>('canvas[data-clip-wave]').forEach((canvas) => {
        const clip = store.clipById(canvas.dataset.clipWave!);
        if (clip) drawWaveform(canvas, peaksFor(clip), clip.durationSec);
      });
      drawTransportWave();
    });
  }

  function clipCard(clip: ClipMeta): HTMLElement {
    const cardEl = el('div', `clip-card${store.selectedClipId === clip.id ? ' selected' : ''}`);
    cardEl.dataset.clipId = clip.id;
    const head = el('div', 'clip-head');
    const name = el('div', 'clip-name', clip.name);
    const fav = button(clip.favorite ? '★' : '☆', `fav-btn${clip.favorite ? ' on' : ''}`, () => {
      clip.favorite = !clip.favorite;
      store.persist();
      renderGrid();
    }, 'Toggle favorite');
    head.append(name, fav);
    const badges = el('div');
    const origin = el('span', `badge ${clip.origin}`, clip.origin === 'sample' ? 'bundled sample' : 'imported');
    const fmt = el('span', 'badge', clip.format.toUpperCase());
    badges.append(origin, document.createTextNode(' '), fmt);
    const meta = el(
      'div',
      'clip-meta',
      `${formatTime(clip.durationSec)} · ${clip.sampleRate} Hz · ${clip.channels} ch · ${formatBytes(clip.sizeBytes)} · ${clip.sourceName}`,
    );
    const canvas = el('canvas', 'waveform');
    canvas.dataset.clipWave = clip.id;
    canvas.title = 'Click to select & scrub';
    canvas.addEventListener('pointerdown', (e) => {
      store.selectedClipId = clip.id;
      const rect = canvas.getBoundingClientRect();
      const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      transport.play(clip, {}, frac * clip.durationSec);
      renderGrid();
      syncTransportButtons();
    });

    const catRow = el('div', 'toolbar');
    const catSel = selectEl(CLIP_CATEGORIES, CATEGORY_LABELS, clip.category, (v) => {
      clip.category = v;
      store.persist();
      store.emit();
    });
    catSel.title = 'Category';
    catRow.append(catSel);

    const tagRow = el('div');
    for (const tag of clip.tags) {
      const chip = el('span', 'tag-chip', tag);
      const x = button('×', '', () => {
        clip.tags = clip.tags.filter((t) => t !== tag);
        store.persist();
        renderGrid();
      }, 'Remove tag');
      chip.append(x);
      tagRow.append(chip, document.createTextNode(' '));
    }
    const tagInput = el('input', 'text-input');
    tagInput.placeholder = 'Add tag + Enter';
    tagInput.style.minWidth = '110px';
    tagInput.style.width = '110px';
    tagInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && tagInput.value.trim()) {
        clip.tags.push(tagInput.value.trim().toLowerCase());
        store.persist();
        renderGrid();
      }
    });
    tagRow.append(tagInput);

    const actions = el('div', 'transport');
    const play = button('▶', 'btn small primary', () => {
      store.selectedClipId = clip.id;
      transport.toggle(clip);
      renderGrid();
      syncTransportButtons();
    }, 'Play / pause');
    play.dataset.action = 'play-clip';
    const select = button('Select', 'btn small', () => {
      store.selectedClipId = clip.id;
      renderGrid();
    });
    const del = button('Delete', 'btn small danger', () => {
      store.deleteClip(clip.id);
      toast(`Deleted "${clip.name}" from library (original file untouched)`);
    });
    actions.append(play, select, del);
    cardEl.append(head, badges, meta, canvas, catRow, tagRow, actions);
    return cardEl;
  }

  function drawTransportWave(): void {
    const clip = selected();
    if (!clip) return;
    transportTitle.textContent = `Preview transport — ${clip.name}`;
    const pos = transport.currentClipId === clip.id ? transport.positionSec() : 0;
    drawWaveform(wave, peaksFor(clip), clip.durationSec, { playheadSec: pos });
    timeLabel.textContent = `${formatTime(pos)} / ${formatTime(clip.durationSec)}`;
  }

  store.subscribe(() => {
    renderGrid();
    syncTransportButtons();
  });
  renderGrid();

  return {
    root,
    onShow: () => renderGrid(),
    tick: () => {
      if (transport.playing || transport.currentClipId) drawTransportWave();
      syncTransportButtons();
    },
  };
}
