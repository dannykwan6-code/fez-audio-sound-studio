/**
 * Pure playback state machine for a single clip preview transport.
 * The Web Audio player mirrors this; keeping the logic pure makes
 * play/pause/stop/seek/loop transitions unit-testable without a browser.
 */

export type TransportState = 'stopped' | 'playing' | 'paused';

export interface Transport {
  state: TransportState;
  /** Playhead position in seconds (clip time, before rate scaling). */
  positionSec: number;
  durationSec: number;
  loop: boolean;
  loopStartSec: number;
  loopEndSec: number;
  rate: number;
}

export function createTransport(durationSec: number): Transport {
  return {
    state: 'stopped',
    positionSec: 0,
    durationSec: Math.max(0, durationSec),
    loop: false,
    loopStartSec: 0,
    loopEndSec: Math.max(0, durationSec),
    rate: 1,
  };
}

export function transportPlay(t: Transport): Transport {
  // Pressing play at the very end restarts from the loop start / beginning.
  const atEnd = t.positionSec >= t.durationSec - 1e-6;
  return { ...t, state: 'playing', positionSec: atEnd ? t.loopStartSec : t.positionSec };
}

export function transportPause(t: Transport): Transport {
  return t.state === 'playing' ? { ...t, state: 'paused' } : t;
}

export function transportStop(t: Transport): Transport {
  return { ...t, state: 'stopped', positionSec: 0 };
}

export function transportSeek(t: Transport, positionSec: number): Transport {
  const pos = Math.min(Math.max(0, positionSec), t.durationSec);
  return { ...t, positionSec: pos };
}

/**
 * Advance the playhead by wall-clock dt (rate applied). Returns the new
 * transport; when a non-looping clip ends, state becomes 'stopped' and
 * position parks at duration. When looping, position wraps into
 * [loopStart, loopEnd).
 */
export function transportAdvance(t: Transport, dtSec: number): Transport {
  if (t.state !== 'playing' || dtSec <= 0) return t;
  let pos = t.positionSec + dtSec * t.rate;
  if (t.loop && t.loopEndSec > t.loopStartSec) {
    if (pos >= t.loopEndSec) {
      const span = t.loopEndSec - t.loopStartSec;
      pos = t.loopStartSec + ((pos - t.loopStartSec) % span);
    }
    return { ...t, positionSec: pos };
  }
  if (pos >= t.durationSec) {
    return { ...t, state: 'stopped', positionSec: t.durationSec };
  }
  return { ...t, positionSec: pos };
}
