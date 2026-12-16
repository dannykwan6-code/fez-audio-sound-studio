import { describe, expect, it } from 'vitest';
import { AudioEventEngine, type PlayRequest } from '../src/lib/event-engine';
import { GAME_EVENTS } from '../src/lib/types';

function harness(randomSeq: number[] = [0.5]) {
  const played: PlayRequest[] = [];
  let now = 0;
  let ri = 0;
  const engine = new AudioEventEngine({
    player: { play: (req) => played.push(req) },
    now: () => now,
    random: () => randomSeq[ri++ % randomSeq.length]!,
  });
  return { engine, played, setNow: (v: number) => (now = v) };
}

describe('AudioEventEngine', () => {
  it('starts with all 15 events, none assigned; triggering unassigned is a report, not a crash', () => {
    const { engine, played } = harness();
    expect(engine.getAllAssignments()).toHaveLength(15);
    expect(engine.getAllAssignments().map((a) => a.event)).toEqual([...GAME_EVENTS]);
    expect(engine.trigger('hit_confirmed')).toEqual({ status: 'no-clips', event: 'hit_confirmed' });
    expect(played).toHaveLength(0);
  });

  it('assigned clip plays with configured volume/pitch/channel', () => {
    const { engine, played } = harness();
    const a = engine.getAssignment('hit_confirmed');
    a.clipIds = ['clip-a'];
    a.volume = 0.7;
    a.pitch = 1.2;
    a.channel = 'sfx';
    engine.setAssignment(a);
    const result = engine.trigger('hit_confirmed');
    expect(result.status).toBe('played');
    expect(played).toEqual([
      { clipId: 'clip-a', event: 'hit_confirmed', volume: 0.7, pitch: 1.2, channel: 'sfx' },
    ]);
  });

  it('cooldown: blocked just before expiry, allowed exactly at and after expiry', () => {
    const { engine, played, setNow } = harness();
    const a = engine.getAssignment('character_walk');
    a.clipIds = ['step'];
    a.cooldownMs = 250;
    engine.setAssignment(a);

    setNow(1000);
    expect(engine.trigger('character_walk').status).toBe('played');
    setNow(1249); // 249ms later — inside cooldown
    const blocked = engine.trigger('character_walk');
    expect(blocked.status).toBe('blocked-cooldown');
    if (blocked.status === 'blocked-cooldown') expect(blocked.remainingMs).toBe(1);
    setNow(1250); // exactly at expiry — allowed
    expect(engine.trigger('character_walk').status).toBe('played');
    setNow(1499);
    expect(engine.trigger('character_walk').status).toBe('blocked-cooldown');
    setNow(1501);
    expect(engine.trigger('character_walk').status).toBe('played');
    expect(played).toHaveLength(3); // blocked triggers never reach the player
  });

  it('cooldown is per-event: one event cooling down does not block another', () => {
    const { engine, setNow } = harness();
    for (const ev of ['hit_confirmed', 'ui_click'] as const) {
      const a = engine.getAssignment(ev);
      a.clipIds = ['x'];
      a.cooldownMs = 1000;
      engine.setAssignment(a);
    }
    setNow(0);
    expect(engine.trigger('hit_confirmed').status).toBe('played');
    setNow(10);
    expect(engine.trigger('ui_click').status).toBe('played');
    expect(engine.trigger('hit_confirmed').status).toBe('blocked-cooldown');
  });

  it('multiple clips: random pick uses the injected random source', () => {
    const { engine, played } = harness([0, 0.5, 0.99]);
    const a = engine.getAssignment('attack_active');
    a.clipIds = ['a', 'b', 'c'];
    engine.setAssignment(a);
    engine.trigger('attack_active'); // rand 0 → a (also consumes rand for pitch)
    engine.trigger('attack_active'); // rand 0.99 → c
    expect(played[0]!.clipId).toBe('a');
    expect(played[1]!.clipId).toBe('c');
  });

  it('pitch variation stays within ± bounds and zero variation is exact', () => {
    const { engine, played } = harness([0.5, 0, 0.5, 1]);
    const a = engine.getAssignment('skill_start');
    a.clipIds = ['charge'];
    a.pitch = 1;
    a.pitchVariation = 0.1;
    engine.setAssignment(a);
    engine.trigger('skill_start'); // pick rand .5, pitch rand 0 → 0.9
    engine.trigger('skill_start'); // pick rand .5, pitch rand 1 → 1.1
    expect(played[0]!.pitch).toBeCloseTo(0.9, 12);
    expect(played[1]!.pitch).toBeCloseTo(1.1, 12);

    const exact = harness([0.13, 0.87]);
    const b = exact.engine.getAssignment('skill_start');
    b.clipIds = ['charge'];
    b.pitch = 1.25;
    b.pitchVariation = 0;
    exact.engine.setAssignment(b);
    exact.engine.trigger('skill_start');
    expect(exact.played[0]!.pitch).toBe(1.25);
  });

  it('assign/unassign/removeClipEverywhere maintain assignments without duplicates', () => {
    const { engine } = harness();
    engine.assignClip('hit_confirmed', 'x');
    engine.assignClip('hit_confirmed', 'x'); // duplicate ignored
    engine.assignClip('character_hurt', 'x');
    expect(engine.getAssignment('hit_confirmed').clipIds).toEqual(['x']);
    engine.unassignClip('hit_confirmed', 'x');
    expect(engine.getAssignment('hit_confirmed').clipIds).toEqual([]);
    engine.removeClipEverywhere('x');
    expect(engine.getAssignment('character_hurt').clipIds).toEqual([]);
    expect(engine.trigger('character_hurt').status).toBe('no-clips');
  });

  it('setAssignment clamps out-of-range values instead of storing them raw', () => {
    const { engine } = harness();
    const a = engine.getAssignment('ui_click');
    a.volume = 99;
    a.pitch = 0.01;
    a.pitchVariation = 3;
    a.cooldownMs = -50;
    engine.setAssignment(a);
    const stored = engine.getAssignment('ui_click');
    expect(stored.volume).toBe(2);
    expect(stored.pitch).toBe(0.25);
    expect(stored.pitchVariation).toBe(0.5);
    expect(stored.cooldownMs).toBe(0);
  });

  it('onTrigger observer receives every result including blocked/no-clips', () => {
    const { engine, setNow } = harness();
    const seen: string[] = [];
    engine.onTrigger = (r) => seen.push(r.status);
    const a = engine.getAssignment('match_start');
    a.clipIds = ['sting'];
    a.cooldownMs = 500;
    engine.setAssignment(a);
    setNow(0);
    engine.trigger('match_start');
    engine.trigger('match_start');
    engine.trigger('match_end');
    expect(seen).toEqual(['played', 'blocked-cooldown', 'no-clips']);
  });

  it('presentation-only: engine exposes no game-state mutation surface', () => {
    const { engine } = harness();
    const keys = Object.getOwnPropertyNames(Object.getPrototypeOf(engine));
    for (const forbidden of ['damage', 'hit', 'health', 'combat', 'skillValid']) {
      expect(keys.some((k) => k.toLowerCase().includes(forbidden))).toBe(false);
    }
  });
});
