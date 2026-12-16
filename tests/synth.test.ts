import { describe, expect, it } from 'vitest';
import { SAMPLE_DEFS, SAMPLE_RATE } from '../src/lib/synth';
import { peak, rms } from '../src/lib/audio-math';
import { CLIP_CATEGORIES } from '../src/lib/types';

describe('procedural sample library', () => {
  it('has 15 samples covering all 8 categories', () => {
    expect(SAMPLE_DEFS).toHaveLength(15);
    const covered = new Set(SAMPLE_DEFS.map((d) => d.category));
    for (const cat of CLIP_CATEGORIES) expect(covered.has(cat)).toBe(true);
    expect(new Set(SAMPLE_DEFS.map((d) => d.id)).size).toBe(15); // unique ids
  });

  it('every sample is audible (RMS > 0.01), not clipping hard (peak ≤ 1), correct duration', () => {
    for (const def of SAMPLE_DEFS) {
      const pcm = def.synth(SAMPLE_RATE);
      expect(rms(pcm), def.id).toBeGreaterThan(0.01);
      expect(peak(pcm), def.id).toBeLessThanOrEqual(1);
      expect(peak(pcm), def.id).toBeGreaterThan(0.1);
      expect(Math.abs(pcm.length / SAMPLE_RATE - def.durationSec), def.id).toBeLessThan(0.01);
    }
  });

  it('synthesis is deterministic: same def renders identical PCM twice', () => {
    for (const def of SAMPLE_DEFS) {
      const a = def.synth(SAMPLE_RATE);
      const b = def.synth(SAMPLE_RATE);
      expect(a.length).toBe(b.length);
      let identical = true;
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
          identical = false;
          break;
        }
      }
      expect(identical).toBe(true);
    }
  });

  it('loopable samples have a click-free seam (end ≈ start level)', () => {
    for (const def of SAMPLE_DEFS.filter((d) => d.loopable)) {
      const pcm = def.synth(SAMPLE_RATE);
      const head = rms(pcm.slice(0, 512));
      const tail = rms(pcm.slice(-512));
      // Seam jump between last and first sample must be small vs signal level.
      const jump = Math.abs((pcm[pcm.length - 1] ?? 0) - (pcm[0] ?? 0));
      expect(jump, def.id).toBeLessThan(0.25);
      expect(Math.abs(head - tail), def.id).toBeLessThan(0.2);
    }
  });

  it('one-shots decay: tail is quieter than head (no abrupt cutoff at full level)', () => {
    for (const def of SAMPLE_DEFS.filter((d) => !d.loopable)) {
      const pcm = def.synth(SAMPLE_RATE);
      const tailRms = rms(pcm.slice(-256));
      expect(tailRms, def.id).toBeLessThan(0.25);
    }
  });
});
