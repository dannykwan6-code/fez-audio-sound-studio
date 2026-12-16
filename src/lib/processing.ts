/**
 * Non-destructive edit parameters + pure PCM processing for export.
 * Originals are never modified: processing always produces NEW samples
 * that are encoded to a new file.
 */
import { clamp, fadeGain } from './audio-math';

export interface EditParams {
  trimStartSec: number;
  trimEndSec: number; // exclusive end, seconds from clip start
  fadeInSec: number;
  fadeOutSec: number;
  /** Linear gain multiplier 0..3. */
  gain: number;
  /** Pitch/speed multiplier applied by resampling on export (0.25..4). */
  pitchRate: number;
  loopStartSec: number;
  loopEndSec: number;
}

export function defaultEditParams(durationSec: number): EditParams {
  return {
    trimStartSec: 0,
    trimEndSec: durationSec,
    fadeInSec: 0,
    fadeOutSec: 0,
    gain: 1,
    pitchRate: 1,
    loopStartSec: 0,
    loopEndSec: durationSec,
  };
}

export interface EditValidation {
  ok: boolean;
  errors: string[];
  /** Params clamped into legal ranges (used when ok, or for UI display). */
  clamped: EditParams;
}

/**
 * Validate + clamp edit params against a clip duration.
 * Hard errors: empty/inverted trim region, non-finite values.
 * Soft clamps: trim/fade/loop bounds pulled inside the clip.
 */
export function validateEditParams(p: EditParams, durationSec: number): EditValidation {
  const errors: string[] = [];
  const dur = Math.max(0, durationSec);
  for (const [key, value] of Object.entries(p)) {
    if (!Number.isFinite(value as number)) errors.push(`${key} is not a finite number`);
  }
  const clamped: EditParams = {
    trimStartSec: clamp(p.trimStartSec, 0, dur),
    trimEndSec: clamp(p.trimEndSec, 0, dur),
    fadeInSec: clamp(p.fadeInSec, 0, dur),
    fadeOutSec: clamp(p.fadeOutSec, 0, dur),
    gain: clamp(p.gain, 0, 3),
    pitchRate: clamp(p.pitchRate, 0.25, 4),
    loopStartSec: clamp(p.loopStartSec, 0, dur),
    loopEndSec: clamp(p.loopEndSec, 0, dur),
  };
  if (clamped.trimEndSec <= clamped.trimStartSec) {
    errors.push(
      `Trim region is empty or inverted (start ${clamped.trimStartSec.toFixed(3)}s, end ${clamped.trimEndSec.toFixed(3)}s)`,
    );
  }
  if (clamped.loopEndSec < clamped.loopStartSec) {
    errors.push('Loop end is before loop start');
  }
  const trimLen = clamped.trimEndSec - clamped.trimStartSec;
  if (clamped.fadeInSec + clamped.fadeOutSec > trimLen && trimLen > 0) {
    // Not fatal: fades overlap and multiply. Report as clamped info via scaling.
    const scale = trimLen / (clamped.fadeInSec + clamped.fadeOutSec);
    clamped.fadeInSec *= scale;
    clamped.fadeOutSec *= scale;
  }
  return { ok: errors.length === 0, errors, clamped };
}

/**
 * Apply trim + fades + gain to interleaved-by-channel PCM.
 * `channels` is one Float32Array per channel, all the same length.
 * Returns new arrays; input is untouched.
 */
export function processPcm(
  channels: Float32Array[],
  sampleRate: number,
  params: EditParams,
): { channels: Float32Array[]; durationSec: number } {
  const srcLen = channels[0]?.length ?? 0;
  const startFrame = clamp(Math.round(params.trimStartSec * sampleRate), 0, srcLen);
  const endFrame = clamp(Math.round(params.trimEndSec * sampleRate), startFrame, srcLen);
  const outLen = endFrame - startFrame;
  const outDur = outLen / sampleRate;
  const out = channels.map((ch) => {
    const result = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const t = i / sampleRate;
      let g = params.gain;
      if (params.fadeInSec > 0) g *= fadeGain(t, 0, params.fadeInSec, 'in');
      if (params.fadeOutSec > 0) g *= fadeGain(t, outDur - params.fadeOutSec, params.fadeOutSec, 'out');
      result[i] = clamp((ch[startFrame + i] ?? 0) * g, -1, 1);
    }
    return result;
  });
  return { channels: out, durationSec: outDur };
}

/**
 * Resample by linear interpolation to apply pitch/speed on export.
 * rate > 1 → shorter + higher pitch; rate < 1 → longer + lower pitch.
 * (Simple varispeed, same character as playbackRate; not a formant-
 * preserving time-stretch. Documented honestly in the UI.)
 */
export function resamplePcm(channels: Float32Array[], rate: number): Float32Array[] {
  const r = clamp(rate, 0.05, 16);
  if (Math.abs(r - 1) < 1e-9) return channels.map((c) => new Float32Array(c));
  return channels.map((ch) => {
    const outLen = Math.max(1, Math.floor(ch.length / r));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * r;
      const i0 = Math.floor(pos);
      const i1 = Math.min(ch.length - 1, i0 + 1);
      const frac = pos - i0;
      out[i] = (ch[i0] ?? 0) * (1 - frac) + (ch[i1] ?? 0) * frac;
    }
    return out;
  });
}
