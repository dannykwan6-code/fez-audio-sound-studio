import { describe, expect, it } from 'vitest';
import { anySolo, channelNodeGain, cloneMixerState, effectiveGain, masterNodeGain } from '../src/lib/mixer';
import {
  createTransport,
  transportAdvance,
  transportPause,
  transportPlay,
  transportSeek,
  transportStop,
} from '../src/lib/playback-state';
import { defaultMixerState } from '../src/lib/types';

describe('mixer effective gain', () => {
  it('default state: channel gain passes through master', () => {
    const s = defaultMixerState();
    expect(effectiveGain(s, 'sfx')).toBeCloseTo(0.9, 12);
    expect(effectiveGain(s, 'master')).toBe(1);
  });

  it('master volume scales every channel; master mute silences everything', () => {
    const s = defaultMixerState();
    s.master.volume = 0.5;
    expect(effectiveGain(s, 'music')).toBeCloseTo(0.45, 12);
    s.master.muted = true;
    for (const ch of ['master', 'music', 'sfx', 'character', 'environment', 'ui'] as const) {
      expect(effectiveGain(s, ch)).toBe(0);
    }
    expect(masterNodeGain(s)).toBe(0);
  });

  it('muted channel is silent, others unaffected (negative control)', () => {
    const s = defaultMixerState();
    s.sfx.muted = true;
    expect(effectiveGain(s, 'sfx')).toBe(0);
    expect(effectiveGain(s, 'music')).toBeCloseTo(0.9, 12);
  });

  it('solo: only soloed channels audible; master still applies', () => {
    const s = defaultMixerState();
    s.ui.solo = true;
    expect(anySolo(s)).toBe(true);
    expect(effectiveGain(s, 'ui')).toBeCloseTo(0.9, 12);
    expect(effectiveGain(s, 'sfx')).toBe(0);
    expect(effectiveGain(s, 'music')).toBe(0);
    s.master.volume = 0.5;
    expect(effectiveGain(s, 'ui')).toBeCloseTo(0.45, 12);
  });

  it('two solos both audible; mute beats solo on the same channel (safety)', () => {
    const s = defaultMixerState();
    s.ui.solo = true;
    s.sfx.solo = true;
    expect(effectiveGain(s, 'ui')).toBeGreaterThan(0);
    expect(effectiveGain(s, 'sfx')).toBeGreaterThan(0);
    s.ui.muted = true;
    expect(effectiveGain(s, 'ui')).toBe(0);
    expect(channelNodeGain(s, 'ui')).toBe(0);
    expect(effectiveGain(s, 'sfx')).toBeGreaterThan(0);
  });

  it('master solo is ignored (master is the sum bus)', () => {
    const s = defaultMixerState();
    s.master.solo = true;
    expect(anySolo(s)).toBe(false);
    expect(effectiveGain(s, 'sfx')).toBeCloseTo(0.9, 12);
  });

  it('volume clamped to 0..1.5 in gain computation; clone is deep', () => {
    const s = defaultMixerState();
    s.sfx.volume = 99;
    expect(channelNodeGain(s, 'sfx')).toBe(1.5);
    const copy = cloneMixerState(s);
    copy.sfx.volume = 0.1;
    expect(s.sfx.volume).toBe(99);
  });
});

describe('playback transport state machine', () => {
  it('play → advance → pause holds position → play resumes → stop resets', () => {
    let t = createTransport(10);
    expect(t.state).toBe('stopped');
    t = transportPlay(t);
    t = transportAdvance(t, 2);
    expect(t.positionSec).toBe(2);
    t = transportPause(t);
    t = transportAdvance(t, 5); // paused: no advance
    expect(t.positionSec).toBe(2);
    t = transportPlay(t);
    t = transportAdvance(t, 1);
    expect(t.positionSec).toBe(3);
    t = transportStop(t);
    expect(t).toMatchObject({ state: 'stopped', positionSec: 0 });
  });

  it('rate scales advancement (speed control)', () => {
    let t = { ...createTransport(10), rate: 2 };
    t = transportPlay(t);
    t = transportAdvance(t, 1);
    expect(t.positionSec).toBe(2);
    t = { ...t, rate: 0.5 };
    t = transportAdvance(t, 2);
    expect(t.positionSec).toBe(3);
  });

  it('non-looping clip ends: stops and parks at duration (boundary both sides)', () => {
    let t = transportPlay(createTransport(3));
    t = transportAdvance(t, 2.999);
    expect(t.state).toBe('playing');
    t = transportAdvance(t, 0.002);
    expect(t.state).toBe('stopped');
    expect(t.positionSec).toBe(3);
    // Play again from the end restarts at the beginning.
    t = transportPlay(t);
    expect(t.positionSec).toBe(0);
    expect(t.state).toBe('playing');
  });

  it('loop wraps inside [loopStart, loopEnd), including multi-wrap', () => {
    let t = { ...createTransport(10), loop: true, loopStartSec: 2, loopEndSec: 4 };
    t = transportPlay({ ...t, positionSec: 3.5 });
    t = transportAdvance(t, 1); // 4.5 → wraps to 2.5
    expect(t.positionSec).toBeCloseTo(2.5, 12);
    expect(t.state).toBe('playing');
    t = transportAdvance(t, 10); // many wraps: 2.5+10 → 2 + (10.5 % 2) = 2.5
    expect(t.positionSec).toBeCloseTo(2.5, 12);
  });

  it('loop disabled negative control: same advance ends instead of wrapping', () => {
    let t = { ...createTransport(4), loop: false, loopStartSec: 2, loopEndSec: 4 };
    t = transportPlay({ ...t, positionSec: 3.5 });
    t = transportAdvance(t, 1);
    expect(t.state).toBe('stopped');
    expect(t.positionSec).toBe(4);
  });

  it('seek clamps into [0, duration]', () => {
    const t = createTransport(5);
    expect(transportSeek(t, -2).positionSec).toBe(0);
    expect(transportSeek(t, 99).positionSec).toBe(5);
    expect(transportSeek(t, 2.5).positionSec).toBe(2.5);
  });
});
