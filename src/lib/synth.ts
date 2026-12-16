/**
 * Procedural sample synthesis — ALL bundled demo audio is generated here,
 * from code, for this project. No commercial or third-party audio is used.
 * License: CC0-style dedication by the project (see docs/SAMPLE-LICENSE.md).
 *
 * Pure functions returning mono Float32Array PCM; deterministic (seeded),
 * so the in-app starter library and the shipped .wav files are identical.
 */
import type { ClipCategory } from './types';

export interface SampleDef {
  id: string;
  name: string;
  category: ClipCategory;
  tags: string[];
  durationSec: number;
  loopable: boolean;
  synth: (sampleRate: number) => Float32Array;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;

function make(durationSec: number, sr: number, fn: (t: number, i: number) => number): Float32Array {
  const n = Math.round(durationSec * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, fn(i / sr, i)));
  return out;
}

/** One-pole lowpass sweep over a noise buffer. */
function noiseSweep(sr: number, dur: number, seed: number, f0: number, f1: number, env: (t: number) => number): Float32Array {
  const rand = rng(seed);
  const n = Math.round(dur * sr);
  const out = new Float32Array(n);
  let lp = 0;
  let hpPrevIn = 0;
  let hpPrevOut = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const x = t / dur;
    const freq = f0 * Math.pow(f1 / f0, x);
    const alpha = 1 - Math.exp((-TAU * freq) / sr);
    const white = rand() * 2 - 1;
    lp += alpha * (white - lp);
    // crude highpass to keep it airy (band-pass character)
    const hp = 0.98 * (hpPrevOut + lp - hpPrevIn);
    hpPrevIn = lp;
    hpPrevOut = hp;
    out[i] = Math.tanh(hp * env(x) * 2.4); // soft-clip: peak ≤ 1 by construction
  }
  return out;
}

function thump(sr: number, dur: number, f0: number, f1: number, decay: number, noiseAmt: number, seed: number): Float32Array {
  const rand = rng(seed);
  let phase = 0;
  let lp = 0;
  return make(dur, sr, (t) => {
    const f = f0 * Math.pow(f1 / f0, Math.min(1, t / (dur * 0.6)));
    phase += (TAU * f) / sr;
    const env = Math.exp(-t * decay);
    const white = rand() * 2 - 1;
    lp += 0.25 * (white - lp);
    return Math.sin(phase) * env * 0.9 + lp * noiseAmt * Math.exp(-t * decay * 2.2);
  });
}

function toneBurst(sr: number, dur: number, notes: { at: number; freq: number; len: number; gain: number }[]): Float32Array {
  return make(dur, sr, (t) => {
    let s = 0;
    for (const note of notes) {
      const lt = t - note.at;
      if (lt < 0 || lt > note.len) continue;
      const env = Math.min(1, lt / 0.008) * Math.exp(-lt * 6);
      s += (Math.sin(TAU * note.freq * lt) + 0.35 * Math.sin(TAU * note.freq * 2 * lt)) * env * note.gain;
    }
    return s;
  });
}

/** Abstract "voice" blip: sawtooth through two formant-ish resonators (one-pole pairs). */
function voiceBlip(sr: number, dur: number, f0: number, f1: number): Float32Array {
  let phase = 0;
  let r1 = 0;
  let r2 = 0;
  return make(dur, sr, (t) => {
    const x = t / dur;
    const f = f0 + (f1 - f0) * x;
    phase += f / sr;
    const saw = 2 * (phase - Math.floor(phase + 0.5));
    const a1 = 1 - Math.exp((-TAU * 700) / sr);
    const a2 = 1 - Math.exp((-TAU * 1150) / sr);
    r1 += a1 * (saw - r1);
    r2 += a2 * (r1 - r2);
    const env = Math.min(1, t / 0.02) * Math.pow(1 - x, 1.4);
    return r2 * env * 1.5;
  });
}

export const SAMPLE_DEFS: SampleDef[] = [
  {
    id: 'sample-sword-swing', name: 'Sword Swing', category: 'weapon-attacks',
    tags: ['sword', 'whoosh', 'melee'], durationSec: 0.45, loopable: false,
    synth: (sr) => noiseSweep(sr, 0.45, 101, 3800, 700, (x) => Math.sin(Math.PI * Math.pow(x, 0.8)) ** 1.5),
  },
  {
    id: 'sample-heavy-swing', name: 'Heavy Weapon Swing', category: 'weapon-attacks',
    tags: ['axe', 'heavy', 'whoosh'], durationSec: 0.7, loopable: false,
    synth: (sr) => noiseSweep(sr, 0.7, 102, 2200, 380, (x) => Math.sin(Math.PI * Math.pow(x, 0.7)) ** 1.3),
  },
  {
    id: 'sample-hit-impact', name: 'Hit Impact', category: 'hit-impacts',
    tags: ['hit', 'thump', 'melee'], durationSec: 0.35, loopable: false,
    synth: (sr) => thump(sr, 0.35, 160, 55, 14, 0.7, 201),
  },
  {
    id: 'sample-hit-critical', name: 'Critical Hit Ring', category: 'hit-impacts',
    tags: ['critical', 'metal', 'ring'], durationSec: 0.6, loopable: false,
    synth: (sr) => {
      const base = thump(sr, 0.6, 190, 60, 10, 0.5, 202);
      const ring = make(0.6, sr, (t) =>
        (Math.sin(TAU * 2637 * t) * 0.22 + Math.sin(TAU * 3951 * t) * 0.13 + Math.sin(TAU * 5274 * t) * 0.07) *
        Math.exp(-t * 7) * Math.min(1, t / 0.004));
      for (let i = 0; i < base.length; i++) base[i] = Math.max(-1, Math.min(1, (base[i] ?? 0) + (ring[i] ?? 0)));
      return base;
    },
  },
  {
    id: 'sample-knockdown-thud', name: 'Knockdown Thud', category: 'hit-impacts',
    tags: ['knockdown', 'fall', 'ground'], durationSec: 0.65, loopable: false,
    synth: (sr) => thump(sr, 0.65, 110, 38, 8, 0.9, 203),
  },
  {
    id: 'sample-skill-charge', name: 'Skill Charge', category: 'skill-effects',
    tags: ['charge', 'rising', 'magic'], durationSec: 0.9, loopable: false,
    synth: (sr) => {
      let phase = 0;
      return make(0.9, sr, (t) => {
        const x = t / 0.9;
        const f = 220 * Math.pow(4, x); // 220 → 880
        phase += (TAU * f) / sr;
        const trem = 0.75 + 0.25 * Math.sin(TAU * (6 + 14 * x) * t);
        return (Math.sin(phase) * 0.5 + Math.sin(phase * 2.01) * 0.18) * trem * Math.pow(x, 1.2) * 0.8;
      });
    },
  },
  {
    id: 'sample-skill-cast', name: 'Skill Cast Burst', category: 'skill-effects',
    tags: ['cast', 'burst', 'magic'], durationSec: 0.8, loopable: false,
    synth: (sr) => {
      const sweep = noiseSweep(sr, 0.8, 301, 600, 5200, (x) => Math.pow(1 - x, 1.6) * Math.min(1, x / 0.06));
      const shimmer = toneBurst(sr, 0.8, [
        { at: 0.02, freq: 1318, len: 0.5, gain: 0.16 },
        { at: 0.1, freq: 1760, len: 0.5, gain: 0.14 },
        { at: 0.2, freq: 2637, len: 0.45, gain: 0.1 },
      ]);
      for (let i = 0; i < sweep.length; i++) sweep[i] = Math.max(-1, Math.min(1, (sweep[i] ?? 0) * 0.8 + (shimmer[i] ?? 0)));
      return sweep;
    },
  },
  {
    id: 'sample-voice-attack', name: 'Attack Shout (abstract)', category: 'character-voices',
    tags: ['voice', 'shout', 'attack'], durationSec: 0.38, loopable: false,
    synth: (sr) => voiceBlip(sr, 0.38, 240, 150),
  },
  {
    id: 'sample-voice-hurt', name: 'Hurt Grunt (abstract)', category: 'character-voices',
    tags: ['voice', 'hurt', 'grunt'], durationSec: 0.3, loopable: false,
    synth: (sr) => voiceBlip(sr, 0.3, 190, 110),
  },
  {
    id: 'sample-footstep', name: 'Footstep (dirt)', category: 'movement-footsteps',
    tags: ['step', 'walk', 'dirt'], durationSec: 0.18, loopable: false,
    synth: (sr) => thump(sr, 0.18, 95, 55, 26, 1.1, 401),
  },
  {
    id: 'sample-ui-click', name: 'UI Click', category: 'ui-sounds',
    tags: ['ui', 'click', 'button'], durationSec: 0.09, loopable: false,
    synth: (sr) => toneBurst(sr, 0.09, [{ at: 0, freq: 1900, len: 0.09, gain: 0.5 }]),
  },
  {
    id: 'sample-ui-confirm', name: 'UI Confirm', category: 'ui-sounds',
    tags: ['ui', 'confirm', 'accept'], durationSec: 0.35, loopable: false,
    synth: (sr) => toneBurst(sr, 0.35, [
      { at: 0, freq: 880, len: 0.2, gain: 0.4 },
      { at: 0.09, freq: 1318, len: 0.26, gain: 0.4 },
    ]),
  },
  {
    id: 'sample-match-start', name: 'Match Start Sting', category: 'ui-sounds',
    tags: ['match', 'start', 'sting'], durationSec: 1.2, loopable: false,
    synth: (sr) => toneBurst(sr, 1.2, [
      { at: 0, freq: 523, len: 0.5, gain: 0.35 },
      { at: 0.16, freq: 659, len: 0.5, gain: 0.35 },
      { at: 0.32, freq: 784, len: 0.6, gain: 0.38 },
      { at: 0.48, freq: 1046, len: 0.72, gain: 0.42 },
    ]),
  },
  {
    id: 'sample-ambient-wind', name: 'Ambient Wind Loop', category: 'environment',
    tags: ['wind', 'ambient', 'loop'], durationSec: 3.75, loopable: true, // 4s generated, 0.25s seam crossfade trimmed
    synth: (sr) => {
      const rand = rng(501);
      const n = Math.round(4 * sr);
      const raw = new Float32Array(n);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const cutoff = 380 + 260 * Math.sin(TAU * t / 4) + 120 * Math.sin(TAU * t / 1.333);
        const alpha = 1 - Math.exp((-TAU * Math.max(60, cutoff)) / sr);
        lp += alpha * ((rand() * 2 - 1) - lp);
        raw[i] = lp * (0.55 + 0.3 * Math.sin(TAU * t / 4 + 1.2));
      }
      // Crossfade the seam so the loop is click-free.
      const fade = Math.round(0.25 * sr);
      for (let i = 0; i < fade; i++) {
        const w = i / fade;
        raw[i] = (raw[i] ?? 0) * w + (raw[n - fade + i] ?? 0) * (1 - w);
      }
      return raw.slice(0, n - fade);
    },
  },
  {
    id: 'sample-music-loop', name: 'Menu Music Loop (pentatonic)', category: 'background-music',
    tags: ['music', 'menu', 'loop'], durationSec: 8, loopable: true,
    synth: (sr) => {
      // A-minor pentatonic pluck pattern over a soft pad. 8s = 16 eighth notes at 60bpm-ish.
      const scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
      const pattern = [0, 2, 4, 5, 4, 2, 3, 2, 0, 2, 4, 6, 5, 4, 3, 2];
      const notes = pattern.map((idx, i) => ({
        at: i * 0.5, freq: scale[idx]!, len: 0.9, gain: 0.3,
      }));
      const plucks = toneBurst(sr, 8, notes);
      const pad = make(8, sr, (t) => {
        const chord = t < 4 ? [110, 164.81, 220] : [98, 146.83, 196];
        const env = Math.min(1, Math.min(t % 4, 4 - (t % 4)) / 0.8);
        return chord.reduce((s, f) => s + Math.sin(TAU * f * t), 0) * 0.055 * env;
      });
      for (let i = 0; i < plucks.length; i++) plucks[i] = Math.max(-1, Math.min(1, (plucks[i] ?? 0) + (pad[i] ?? 0)));
      return plucks;
    },
  },
];

export const SAMPLE_RATE = 44100;
