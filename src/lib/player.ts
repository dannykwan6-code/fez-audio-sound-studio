/**
 * Web Audio playback layer (browser only). Owns the AudioContext, the
 * mixer graph (channel gain + analyser → master gain + analyser →
 * destination), clip decoding, one-shot event playback, and a preview
 * transport with play/pause/stop/seek/loop/rate/volume.
 *
 * Signal chain per one-shot: BufferSource → clip gain → channel gain →
 * channel analyser → master gain → master analyser → destination.
 */
import { channelNodeGain, masterNodeGain } from './mixer';
import { clamp } from './audio-math';
import {
  MIXER_CHANNELS,
  defaultMixerState,
  type MixerChannelName,
  type MixerState,
} from './types';
import type { PlayRequest } from './event-engine';

export type ChannelName = Exclude<MixerChannelName, 'master'>;

export interface PreviewOptions {
  loop: boolean;
  loopStartSec: number;
  loopEndSec: number;
  rate: number;
  volume: number;
  channel: ChannelName;
  /** Apply edit fades/gain live during preview (editor "after" preview). */
  fadeInSec?: number;
  fadeOutSec?: number;
  trimStartSec?: number;
  trimEndSec?: number;
}

export class AudioEngine {
  readonly ctx: AudioContext;
  private buffers = new Map<string, AudioBuffer>();
  private channelGains = new Map<ChannelName, GainNode>();
  private channelAnalysers = new Map<ChannelName, AnalyserNode>();
  private masterGain: GainNode;
  private masterAnalyser: AnalyserNode;
  mixerState: MixerState = defaultMixerState();

  // Preview transport state
  private previewSource: AudioBufferSourceNode | null = null;
  private previewGain: GainNode | null = null;
  private previewClipId: string | null = null;
  private previewStartedAtCtx = 0;
  private previewOffsetSec = 0;
  private previewOpts: PreviewOptions | null = null;
  previewPlaying = false;
  onPreviewEnded: (() => void) | null = null;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.masterGain = this.ctx.createGain();
    this.masterAnalyser = this.ctx.createAnalyser();
    this.masterAnalyser.fftSize = 2048;
    this.masterGain.connect(this.masterAnalyser);
    this.masterAnalyser.connect(this.ctx.destination);
    for (const ch of MIXER_CHANNELS) {
      if (ch === 'master') continue;
      const gain = this.ctx.createGain();
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 1024;
      gain.connect(analyser);
      analyser.connect(this.masterGain);
      this.channelGains.set(ch, gain);
      this.channelAnalysers.set(ch, analyser);
    }
    this.applyMixer(this.mixerState);
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  get contextState(): string {
    return this.ctx.state;
  }

  // ---- clip registry ----
  registerBuffer(clipId: string, buffer: AudioBuffer): void {
    this.buffers.set(clipId, buffer);
  }
  getBuffer(clipId: string): AudioBuffer | undefined {
    return this.buffers.get(clipId);
  }
  hasClip(clipId: string): boolean {
    return this.buffers.has(clipId);
  }
  removeClip(clipId: string): void {
    this.buffers.delete(clipId);
    if (this.previewClipId === clipId) this.stopPreview();
  }

  /** Decode an imported file. Throws with the browser's reason on failure. */
  async decodeFile(data: ArrayBuffer): Promise<AudioBuffer> {
    return this.ctx.decodeAudioData(data.slice(0));
  }

  bufferFromPcm(channels: Float32Array[], sampleRate: number): AudioBuffer {
    const frames = channels[0]?.length ?? 0;
    const buffer = this.ctx.createBuffer(Math.max(1, channels.length), Math.max(1, frames), sampleRate);
    channels.forEach((ch, i) => buffer.copyToChannel(ch as Float32Array<ArrayBuffer>, i));
    return buffer;
  }

  // ---- mixer ----
  applyMixer(state: MixerState): void {
    this.mixerState = state;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(masterNodeGain(state), t, 0.02);
    for (const [ch, gain] of this.channelGains) {
      gain.gain.setTargetAtTime(channelNodeGain(state, ch), t, 0.02);
    }
  }

  channelInput(channel: ChannelName): GainNode {
    return this.channelGains.get(channel)!;
  }

  /** Current RMS level 0..~1 at a channel analyser (or master). */
  level(channel: MixerChannelName): number {
    const analyser = channel === 'master' ? this.masterAnalyser : this.channelAnalysers.get(channel)!;
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += (data[i] ?? 0) ** 2;
    return Math.sqrt(sum / data.length);
  }

  // ---- one-shot event playback (ClipPlayer interface) ----
  play(req: PlayRequest): void {
    const buffer = this.buffers.get(req.clipId);
    if (!buffer) return;
    void this.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = clamp(req.pitch, 0.05, 8);
    const gain = this.ctx.createGain();
    gain.gain.value = clamp(req.volume, 0, 2);
    source.connect(gain);
    gain.connect(this.channelInput(req.channel));
    source.start();
  }

  /** Play a clip once at given volume/pitch on a channel (mixer multi-preview). */
  playOnce(clipId: string, volume: number, pitch: number, channel: ChannelName): boolean {
    if (!this.buffers.has(clipId)) return false;
    this.play({ clipId, event: 'ui_click', volume, pitch, channel });
    return true;
  }

  // ---- preview transport ----
  get previewClip(): string | null {
    return this.previewClipId;
  }

  previewPositionSec(): number {
    if (!this.previewClipId || !this.previewOpts) return 0;
    if (!this.previewPlaying) return this.previewOffsetSec;
    const buffer = this.buffers.get(this.previewClipId);
    if (!buffer) return 0;
    const trimStart = this.previewOpts.trimStartSec ?? 0;
    const trimEnd = this.previewOpts.trimEndSec ?? buffer.duration;
    const elapsed = (this.ctx.currentTime - this.previewStartedAtCtx) * this.previewOpts.rate;
    let pos = this.previewOffsetSec + elapsed;
    if (this.previewOpts.loop) {
      const loopStart = Math.max(trimStart, this.previewOpts.loopStartSec);
      const loopEnd = Math.min(trimEnd, this.previewOpts.loopEndSec);
      if (loopEnd > loopStart && pos >= loopEnd) {
        pos = loopStart + ((pos - loopStart) % (loopEnd - loopStart));
      }
    }
    return clamp(pos, 0, buffer.duration);
  }

  startPreview(clipId: string, opts: PreviewOptions, offsetSec = 0): boolean {
    const buffer = this.buffers.get(clipId);
    if (!buffer) return false;
    void this.resume();
    this.stopPreviewSource();
    const trimStart = clamp(opts.trimStartSec ?? 0, 0, buffer.duration);
    const trimEnd = clamp(opts.trimEndSec ?? buffer.duration, trimStart, buffer.duration);
    const startAt = clamp(offsetSec, trimStart, Math.max(trimStart, trimEnd - 0.01));

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = clamp(opts.rate, 0.1, 4);
    if (opts.loop) {
      source.loop = true;
      source.loopStart = clamp(Math.max(trimStart, opts.loopStartSec), 0, buffer.duration);
      source.loopEnd = clamp(Math.min(trimEnd, opts.loopEndSec), source.loopStart, buffer.duration);
    }
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    const fadeIn = opts.fadeInSec ?? 0;
    const fadeOut = opts.fadeOutSec ?? 0;
    const regionDur = (trimEnd - startAt) / clamp(opts.rate, 0.1, 4);
    if (fadeIn > 0 && startAt <= trimStart + 0.001) {
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(opts.volume, now + fadeIn / clamp(opts.rate, 0.1, 4));
    } else {
      gain.gain.setValueAtTime(opts.volume, now);
    }
    if (fadeOut > 0 && !opts.loop) {
      const fadeStart = now + Math.max(0, regionDur - fadeOut / clamp(opts.rate, 0.1, 4));
      gain.gain.setValueAtTime(opts.volume, fadeStart);
      gain.gain.linearRampToValueAtTime(0, now + regionDur);
    }
    source.connect(gain);
    gain.connect(this.channelInput(opts.channel));
    source.onended = () => {
      if (this.previewSource === source && !opts.loop) {
        this.previewPlaying = false;
        this.previewOffsetSec = trimEnd;
        this.previewSource = null;
        this.onPreviewEnded?.();
      }
    };
    if (opts.loop) source.start(0, startAt);
    else source.start(0, startAt, Math.max(0.01, trimEnd - startAt));

    this.previewSource = source;
    this.previewGain = gain;
    this.previewClipId = clipId;
    this.previewOpts = { ...opts };
    this.previewStartedAtCtx = this.ctx.currentTime;
    this.previewOffsetSec = startAt;
    this.previewPlaying = true;
    return true;
  }

  pausePreview(): void {
    if (!this.previewPlaying) return;
    this.previewOffsetSec = this.previewPositionSec();
    this.stopPreviewSource();
    this.previewPlaying = false;
  }

  resumePreview(): boolean {
    if (!this.previewClipId || !this.previewOpts) return false;
    return this.startPreview(this.previewClipId, this.previewOpts, this.previewOffsetSec);
  }

  seekPreview(positionSec: number): void {
    if (!this.previewClipId || !this.previewOpts) return;
    const wasPlaying = this.previewPlaying;
    this.stopPreviewSource();
    this.previewPlaying = false;
    this.previewOffsetSec = positionSec;
    if (wasPlaying) this.startPreview(this.previewClipId, this.previewOpts, positionSec);
  }

  stopPreview(): void {
    this.stopPreviewSource();
    this.previewPlaying = false;
    this.previewOffsetSec = 0;
  }

  setPreviewVolume(volume: number): void {
    if (this.previewGain) this.previewGain.gain.setTargetAtTime(clamp(volume, 0, 2), this.ctx.currentTime, 0.02);
    if (this.previewOpts) this.previewOpts.volume = volume;
  }

  setPreviewRate(rate: number): void {
    if (this.previewSource && this.previewOpts) {
      // Re-anchor position before changing rate so position math stays true.
      this.previewOffsetSec = this.previewPositionSec();
      this.previewStartedAtCtx = this.ctx.currentTime;
      this.previewSource.playbackRate.setTargetAtTime(clamp(rate, 0.1, 4), this.ctx.currentTime, 0.02);
      this.previewOpts.rate = rate;
    } else if (this.previewOpts) {
      this.previewOpts.rate = rate;
    }
  }

  private stopPreviewSource(): void {
    if (this.previewSource) {
      this.previewSource.onended = null;
      try {
        this.previewSource.stop();
      } catch {
        /* already stopped */
      }
      this.previewSource.disconnect();
      this.previewSource = null;
    }
    if (this.previewGain) {
      this.previewGain.disconnect();
      this.previewGain = null;
    }
  }

  // ---- spatial source factory (used by Spatial panel) ----
  createSpatialSource(clipId: string, channel: ChannelName): SpatialVoice | null {
    const buffer = this.buffers.get(clipId);
    if (!buffer) return null;
    void this.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    const gain = this.ctx.createGain();
    source.connect(gain);
    gain.connect(panner);
    panner.connect(this.channelInput(channel));
    source.start();
    return {
      clipId,
      panner,
      gain,
      setPosition: (x, y, z) => {
        const t = this.ctx.currentTime;
        if (panner.positionX) {
          panner.positionX.setTargetAtTime(x, t, 0.03);
          panner.positionY.setTargetAtTime(y, t, 0.03);
          panner.positionZ.setTargetAtTime(z, t, 0.03);
        } else {
          panner.setPosition(x, y, z);
        }
      },
      stop: () => {
        try {
          source.stop();
        } catch {
          /* already stopped */
        }
        source.disconnect();
        gain.disconnect();
        panner.disconnect();
      },
    };
  }

  setListenerPosition(x: number, y: number, z: number): void {
    const listener = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(x, t, 0.03);
      listener.positionY.setTargetAtTime(y, t, 0.03);
      listener.positionZ.setTargetAtTime(z, t, 0.03);
      listener.forwardX.setTargetAtTime(0, t, 0.03);
      listener.forwardY.setTargetAtTime(0, t, 0.03);
      listener.forwardZ.setTargetAtTime(-1, t, 0.03);
      listener.upX.setTargetAtTime(0, t, 0.03);
      listener.upY.setTargetAtTime(1, t, 0.03);
      listener.upZ.setTargetAtTime(0, t, 0.03);
    } else {
      listener.setPosition(x, y, z);
      listener.setOrientation(0, 0, -1, 0, 1, 0);
    }
  }
}

export interface SpatialVoice {
  clipId: string;
  panner: PannerNode;
  gain: GainNode;
  setPosition: (x: number, y: number, z: number) => void;
  stop: () => void;
}
