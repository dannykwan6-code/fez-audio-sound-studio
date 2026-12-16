import { describe, expect, it } from 'vitest';
import {
  attenuationGain,
  cooldownAllows,
  dbToGain,
  fadeGain,
  gainToDb,
  panGains,
  peak,
  rateToSemitones,
  rms,
  semitonesToRate,
  stereoPan,
  variedPitch,
} from '../src/lib/audio-math';

describe('gain/dB conversion', () => {
  it('unity gain is 0 dB, half gain ≈ -6.02 dB, double ≈ +6.02 dB', () => {
    expect(gainToDb(1)).toBeCloseTo(0, 10);
    expect(gainToDb(0.5)).toBeCloseTo(-6.0206, 3);
    expect(gainToDb(2)).toBeCloseTo(6.0206, 3);
  });
  it('zero/negative gain is -Infinity dB (silence), not NaN', () => {
    expect(gainToDb(0)).toBe(-Infinity);
    expect(gainToDb(-1)).toBe(-Infinity);
  });
  it('dbToGain inverts gainToDb', () => {
    for (const g of [0.01, 0.25, 0.9, 1, 1.5]) expect(dbToGain(gainToDb(g))).toBeCloseTo(g, 10);
  });
});

describe('pitch semitones', () => {
  it('+12 semitones doubles rate, -12 halves, 0 is unity', () => {
    expect(semitonesToRate(12)).toBeCloseTo(2, 10);
    expect(semitonesToRate(-12)).toBeCloseTo(0.5, 10);
    expect(semitonesToRate(0)).toBe(1);
  });
  it('rateToSemitones inverts', () => {
    expect(rateToSemitones(2)).toBeCloseTo(12, 10);
    expect(rateToSemitones(1)).toBe(0);
    expect(rateToSemitones(0)).toBe(-Infinity);
  });
});

describe('distance attenuation (PannerNode spec formulas)', () => {
  it('inside refDistance every model is full volume', () => {
    for (const model of ['linear', 'inverse', 'exponential'] as const) {
      expect(attenuationGain(0, 2, 40, 1, model)).toBe(1);
      expect(attenuationGain(1.99, 2, 40, 1, model)).toBe(1);
      expect(attenuationGain(2, 2, 40, 1, model)).toBe(1);
    }
  });
  it('linear reaches exactly 0 at maxDistance and stays 0 beyond (boundary both sides)', () => {
    expect(attenuationGain(39.9, 2, 40, 1, 'linear')).toBeGreaterThan(0);
    expect(attenuationGain(40, 2, 40, 1, 'linear')).toBe(0);
    expect(attenuationGain(100, 2, 40, 1, 'linear')).toBe(0);
    expect(attenuationGain(21, 2, 40, 1, 'linear')).toBeCloseTo(0.5, 10);
  });
  it('inverse follows ref/(ref+rolloff*(d-ref))', () => {
    expect(attenuationGain(4, 2, 40, 1, 'inverse')).toBeCloseTo(2 / 4, 10);
    expect(attenuationGain(10, 2, 40, 1, 'inverse')).toBeCloseTo(2 / 10, 10);
    expect(attenuationGain(10, 2, 40, 2, 'inverse')).toBeCloseTo(2 / 18, 10);
  });
  it('exponential follows (d/ref)^-rolloff', () => {
    expect(attenuationGain(4, 2, 40, 1, 'exponential')).toBeCloseTo(0.5, 10);
    expect(attenuationGain(8, 2, 40, 2, 'exponential')).toBeCloseTo(1 / 16, 10);
  });
  it('gain decreases monotonically with distance for all models', () => {
    for (const model of ['linear', 'inverse', 'exponential'] as const) {
      let prev = Infinity;
      for (const d of [2, 4, 8, 16, 32]) {
        const g = attenuationGain(d, 2, 40, 1, model);
        expect(g).toBeLessThan(prev);
        prev = g;
      }
    }
  });
  it('rolloff 0 means no attenuation (negative control: falloff knob really controls it)', () => {
    expect(attenuationGain(30, 2, 40, 0, 'inverse')).toBe(1);
    expect(attenuationGain(30, 2, 40, 0, 'exponential')).toBe(1);
    expect(attenuationGain(30, 2, 40, 1, 'inverse')).toBeLessThan(0.1);
  });
});

describe('stereo pan (listener faces -Z)', () => {
  const listener = { x: 0, z: 0 };
  it('source ahead is centre, right is +, left is -', () => {
    expect(stereoPan(listener, { x: 0, z: -10 })).toBe(0);
    expect(stereoPan(listener, { x: 10, z: 0 })).toBe(1);
    expect(stereoPan(listener, { x: -10, z: 0 })).toBe(-1);
  });
  it('diagonal gives sin(azimuth); behind-centre is 0', () => {
    expect(stereoPan(listener, { x: 10, z: -10 })).toBeCloseTo(Math.SQRT1_2, 10);
    expect(stereoPan(listener, { x: 0, z: 10 })).toBe(0);
  });
  it('coincident source is centre, not NaN', () => {
    expect(stereoPan(listener, { x: 0, z: 0 })).toBe(0);
  });
  it('pan is antisymmetric: mirror position flips sign exactly', () => {
    const a = stereoPan(listener, { x: 3, z: -7 });
    const b = stereoPan(listener, { x: -3, z: -7 });
    expect(a).toBeCloseTo(-b, 12);
  });
  it('equal-power pan law preserves power', () => {
    for (const pan of [-1, -0.5, 0, 0.3, 1]) {
      const { left, right } = panGains(pan);
      expect(left * left + right * right).toBeCloseTo(1, 10);
    }
    expect(panGains(-1).right).toBeCloseTo(0, 10);
    expect(panGains(1).left).toBeCloseTo(0, 10);
  });
});

describe('fade curves', () => {
  it('fade-in goes 0 → 1 across the window, clamped outside', () => {
    expect(fadeGain(0, 0, 1, 'in')).toBe(0);
    expect(fadeGain(0.5, 0, 1, 'in')).toBe(0.5);
    expect(fadeGain(1, 0, 1, 'in')).toBe(1);
    expect(fadeGain(5, 0, 1, 'in')).toBe(1);
  });
  it('fade-out goes 1 → 0', () => {
    expect(fadeGain(2, 2, 1, 'out')).toBe(1);
    expect(fadeGain(2.5, 2, 1, 'out')).toBe(0.5);
    expect(fadeGain(3, 2, 1, 'out')).toBe(0);
  });
  it('zero-length fade is a step, not NaN', () => {
    expect(fadeGain(0.5, 1, 0, 'in')).toBe(0);
    expect(fadeGain(1, 1, 0, 'in')).toBe(1);
    expect(fadeGain(0.5, 1, 0, 'out')).toBe(1);
    expect(fadeGain(1, 1, 0, 'out')).toBe(0);
  });
});

describe('cooldown gate (boundary both sides)', () => {
  it('first trigger always allowed; zero cooldown always allowed', () => {
    expect(cooldownAllows(null, 1000, 500)).toBe(true);
    expect(cooldownAllows(1000, 1000, 0)).toBe(true);
  });
  it('just before expiry blocked, exactly at expiry allowed, just after allowed', () => {
    expect(cooldownAllows(1000, 1499, 500)).toBe(false);
    expect(cooldownAllows(1000, 1500, 500)).toBe(true);
    expect(cooldownAllows(1000, 1501, 500)).toBe(true);
  });
});

describe('random pitch variation', () => {
  it('rand 0.5 = no change; rand 0 / 1 hit the ± bounds', () => {
    expect(variedPitch(1, 0.1, 0.5)).toBeCloseTo(1, 12);
    expect(variedPitch(1, 0.1, 0)).toBeCloseTo(0.9, 12);
    expect(variedPitch(1, 0.1, 1)).toBeCloseTo(1.1, 12);
  });
  it('zero variation never changes pitch (negative control)', () => {
    for (const r of [0, 0.25, 0.5, 0.99]) expect(variedPitch(1.3, 0, r)).toBeCloseTo(1.3, 12);
  });
  it('variation is clamped to ±50%', () => {
    expect(variedPitch(1, 5, 1)).toBeCloseTo(1.5, 12);
  });
});

describe('level measurement', () => {
  it('rms of silence is 0; rms of constant 0.5 is 0.5; sine rms ≈ A/√2', () => {
    expect(rms(new Float32Array(100))).toBe(0);
    expect(rms(new Float32Array(100).fill(0.5))).toBeCloseTo(0.5, 10);
    const sine = Float32Array.from({ length: 4410 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 44100));
    expect(rms(sine)).toBeCloseTo(Math.SQRT1_2, 2);
  });
  it('peak finds max absolute value', () => {
    expect(peak(Float32Array.from([0.1, -0.9, 0.3]))).toBeCloseTo(0.9, 6);
    expect(peak(new Float32Array(0))).toBe(0);
  });
});
