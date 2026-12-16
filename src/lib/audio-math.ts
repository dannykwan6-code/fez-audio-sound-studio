/**
 * Pure audio math: gain/dB conversion, distance attenuation, stereo pan,
 * fade curves, cooldown gate. No DOM, no Web Audio — unit-testable in Node.
 */

export function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

export function gainToDb(gain: number): number {
  if (gain <= 0) return -Infinity;
  return 20 * Math.log10(gain);
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/** Semitones → playback-rate multiplier. +12 semitones = 2× rate. */
export function semitonesToRate(semitones: number): number {
  return Math.pow(2, semitones / 12);
}

export function rateToSemitones(rate: number): number {
  if (rate <= 0) return -Infinity;
  return 12 * Math.log2(rate);
}

/**
 * Distance attenuation mirroring the Web Audio PannerNode distance models
 * (spec formulas), so the UI readout and the tests agree with what the
 * PannerNode does:
 * - linear:      1 - rolloff * (d - ref) / (max - ref), clamped 0..1
 * - inverse:     ref / (ref + rolloff * (max(d, ref) - ref))
 * - exponential: (max(d, ref) / ref) ^ -rolloff
 */
export function attenuationGain(
  distance: number,
  refDistance: number,
  maxDistance: number,
  rolloffFactor: number,
  model: 'linear' | 'inverse' | 'exponential',
): number {
  const ref = Math.max(0.0001, refDistance);
  const max = Math.max(ref + 0.0001, maxDistance);
  const d = Math.max(0, distance);
  switch (model) {
    case 'linear': {
      if (d <= ref) return 1;
      if (d >= max) return 0;
      return clamp(1 - (rolloffFactor * (d - ref)) / (max - ref), 0, 1);
    }
    case 'inverse': {
      const dd = Math.max(d, ref);
      return ref / (ref + rolloffFactor * (dd - ref));
    }
    case 'exponential': {
      const dd = Math.max(d, ref);
      return Math.pow(dd / ref, -rolloffFactor);
    }
  }
}

/**
 * Equal-power stereo pan from a source position relative to a listener.
 * Listener faces -Z (Web Audio / Three.js convention), up is +Y.
 * Returns pan in [-1, 1]: -1 = hard left, +1 = hard right, 0 = centre
 * (also 0 when the source is directly ahead or behind).
 */
export function stereoPan(
  listener: { x: number; z: number },
  source: { x: number; z: number },
): number {
  const dx = source.x - listener.x;
  const dz = source.z - listener.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-6) return 0;
  // Right vector for a listener facing -Z is +X. Pan = sin of azimuth.
  return clamp(dx / dist, -1, 1);
}

/** Equal-power pan law gains for a pan value in [-1, 1]. */
export function panGains(pan: number): { left: number; right: number } {
  const p = clamp(pan, -1, 1);
  const angle = ((p + 1) * Math.PI) / 4; // 0..π/2
  return { left: Math.cos(angle), right: Math.sin(angle) };
}

/** Linear fade gain at time t for a fade of `fadeSec` starting at `startSec`. */
export function fadeGain(tSec: number, startSec: number, fadeSec: number, direction: 'in' | 'out'): number {
  if (fadeSec <= 0) return direction === 'in' ? (tSec >= startSec ? 1 : 0) : tSec < startSec ? 1 : 0;
  const x = clamp((tSec - startSec) / fadeSec, 0, 1);
  return direction === 'in' ? x : 1 - x;
}

/**
 * Cooldown gate. A trigger is accepted iff at least `cooldownMs` have
 * elapsed since the last accepted trigger. Exactly at the boundary
 * (elapsed === cooldownMs) the trigger IS accepted.
 */
export function cooldownAllows(lastTriggerMs: number | null, nowMs: number, cooldownMs: number): boolean {
  if (cooldownMs <= 0) return true;
  if (lastTriggerMs === null) return true;
  return nowMs - lastTriggerMs >= cooldownMs;
}

/** Apply ±variation random pitch. `rand` in [0,1) injected for testability. */
export function variedPitch(basePitch: number, variation: number, rand: number): number {
  const v = clamp(variation, 0, 0.5);
  const factor = 1 + (clamp(rand, 0, 1) * 2 - 1) * v;
  return clamp(basePitch * factor, 0.05, 8);
}

/** RMS level of a PCM block, 0..~1. Used for meters and signal-path proof. */
export function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] ?? 0;
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

export function peak(samples: ArrayLike<number>): number {
  let p = 0;
  for (let i = 0; i < samples.length; i++) p = Math.max(p, Math.abs(samples[i] ?? 0));
  return p;
}
