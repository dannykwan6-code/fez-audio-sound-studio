import { CATEGORY_TO_CHANNEL, type ClipMeta, type PreviewOptions } from '../lib/index';
import type { StudioStore } from './store';

/** Shared preview-transport UI state (volume / rate / loop) for panels. */
export class TransportController {
  volume = 0.9;
  rate = 1;
  loop = false;

  constructor(private store: StudioStore) {}

  optionsFor(clip: ClipMeta, extra: Partial<PreviewOptions> = {}): PreviewOptions {
    const buffer = this.store.engine.getBuffer(clip.id);
    const dur = buffer?.duration ?? clip.durationSec;
    return {
      loop: this.loop,
      loopStartSec: 0,
      loopEndSec: dur,
      rate: this.rate,
      volume: this.volume,
      channel: CATEGORY_TO_CHANNEL[clip.category],
      ...extra,
    };
  }

  play(clip: ClipMeta, extra: Partial<PreviewOptions> = {}, offsetSec = 0): void {
    this.store.engine.startPreview(clip.id, this.optionsFor(clip, extra), offsetSec);
  }

  toggle(clip: ClipMeta, extra: Partial<PreviewOptions> = {}): void {
    const engine = this.store.engine;
    if (engine.previewClip === clip.id && engine.previewPlaying) {
      engine.pausePreview();
    } else if (engine.previewClip === clip.id && engine.previewPositionSec() > 0) {
      engine.resumePreview();
    } else {
      this.play(clip, extra);
    }
  }

  get playing(): boolean {
    return this.store.engine.previewPlaying;
  }
  get currentClipId(): string | null {
    return this.store.engine.previewClip;
  }
  positionSec(): number {
    return this.store.engine.previewPositionSec();
  }
}
