/** Small DOM helpers shared by panels. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(label: string, className: string, onClick: () => void, title?: string): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

export interface SliderRow {
  root: HTMLElement;
  input: HTMLInputElement;
  valueLabel: HTMLElement;
  set(value: number): void;
}

export function sliderRow(
  label: string,
  min: number,
  max: number,
  step: number,
  value: number,
  format: (v: number) => string,
  onInput: (v: number) => void,
): SliderRow {
  const root = el('label', 'slider-row');
  const name = el('span', 'slider-label', label);
  const input = el('input', 'slider');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  const valueLabel = el('span', 'slider-value', format(value));
  input.addEventListener('input', () => {
    const v = Number(input.value);
    valueLabel.textContent = format(v);
    onInput(v);
  });
  root.append(name, input, valueLabel);
  return {
    root,
    input,
    valueLabel,
    set(v: number) {
      input.value = String(v);
      valueLabel.textContent = format(v);
    },
  };
}

export function selectEl<T extends string>(
  options: readonly T[],
  labels: Record<string, string>,
  value: T,
  onChange: (v: T) => void,
): HTMLSelectElement {
  const sel = el('select', 'select');
  for (const opt of options) {
    const o = el('option', undefined, labels[opt] ?? opt);
    o.value = opt;
    sel.append(o);
  }
  sel.value = value;
  sel.addEventListener('change', () => onChange(sel.value as T));
  return sel;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00.00';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Compute min/max peaks for waveform display. Cached per buffer by caller. */
export function computePeaks(buffer: AudioBuffer, buckets = 720): { min: Float32Array; max: Float32Array } {
  const min = new Float32Array(buckets).fill(0);
  const max = new Float32Array(buckets).fill(0);
  const channels: Float32Array[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
  const frames = buffer.length;
  const per = Math.max(1, Math.floor(frames / buckets));
  for (let b = 0; b < buckets; b++) {
    let lo = 0;
    let hi = 0;
    const start = b * per;
    const end = Math.min(frames, start + per);
    const stride = Math.max(1, Math.floor((end - start) / 256));
    for (let i = start; i < end; i += stride) {
      for (const ch of channels) {
        const v = ch[i] ?? 0;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    min[b] = lo;
    max[b] = hi;
  }
  return { min, max };
}

export interface WaveformOverlay {
  trimStartSec?: number;
  trimEndSec?: number;
  loopStartSec?: number;
  loopEndSec?: number;
  playheadSec?: number;
}

export function drawWaveform(
  canvas: HTMLCanvasElement,
  peaks: { min: Float32Array; max: Float32Array },
  durationSec: number,
  overlay: WaveformOverlay = {},
): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  const xFor = (sec: number) => (durationSec > 0 ? (sec / durationSec) * w : 0);

  // Loop region shading
  if (overlay.loopStartSec !== undefined && overlay.loopEndSec !== undefined && overlay.loopEndSec > overlay.loopStartSec) {
    ctx.fillStyle = 'rgba(94, 234, 212, 0.10)';
    ctx.fillRect(xFor(overlay.loopStartSec), 0, xFor(overlay.loopEndSec) - xFor(overlay.loopStartSec), h);
  }
  // Trimmed-out regions
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  if (overlay.trimStartSec !== undefined && overlay.trimStartSec > 0) ctx.fillRect(0, 0, xFor(overlay.trimStartSec), h);
  if (overlay.trimEndSec !== undefined && overlay.trimEndSec < durationSec) {
    ctx.fillRect(xFor(overlay.trimEndSec), 0, w - xFor(overlay.trimEndSec), h);
  }

  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, mid);
  ctx.lineTo(w, mid);
  ctx.stroke();

  const buckets = peaks.min.length;
  ctx.fillStyle = '#7dd3fc';
  for (let b = 0; b < buckets; b++) {
    const x = (b / buckets) * w;
    const bw = Math.max(1, w / buckets);
    const top = mid - (peaks.max[b] ?? 0) * (mid - 2);
    const bottom = mid - (peaks.min[b] ?? 0) * (mid - 2);
    ctx.fillRect(x, top, bw, Math.max(1, bottom - top));
  }

  // Trim / loop markers
  const marker = (sec: number | undefined, color: string) => {
    if (sec === undefined) return;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(xFor(sec), 0);
    ctx.lineTo(xFor(sec), h);
    ctx.stroke();
  };
  marker(overlay.trimStartSec, '#fbbf24');
  marker(overlay.trimEndSec, '#fbbf24');
  marker(overlay.loopStartSec, '#2dd4bf');
  marker(overlay.loopEndSec, '#2dd4bf');

  if (overlay.playheadSec !== undefined) {
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xFor(overlay.playheadSec), 0);
    ctx.lineTo(xFor(overlay.playheadSec), h);
    ctx.stroke();
    ctx.lineWidth = 1;
  }
}
