/**
 * Mixer channel logic (pure). Effective gain rules:
 * - Master muted → everything silent.
 * - A channel muted → silent.
 * - If ANY non-master channel is soloed, non-solo channels are silent
 *   (solo wins over mute for the soloed channel itself? No — a channel
 *   that is both muted and soloed stays silent: mute is the safety).
 * - Master solo is ignored (master is the sum bus).
 */
import { clamp } from './audio-math';
import { MIXER_CHANNELS, type MixerChannelName, type MixerState } from './types';

export function anySolo(state: MixerState): boolean {
  return MIXER_CHANNELS.some((c) => c !== 'master' && state[c].solo);
}

/** Effective linear gain for a channel including the master bus. */
export function effectiveGain(state: MixerState, channel: MixerChannelName): number {
  const master = state.master;
  if (master.muted) return 0;
  const masterGain = clamp(master.volume, 0, 1.5);
  if (channel === 'master') return masterGain;
  const ch = state[channel];
  if (ch.muted) return 0;
  if (anySolo(state) && !ch.solo) return 0;
  return clamp(ch.volume, 0, 1.5) * masterGain;
}

/** Gain to apply at the channel's own gain node (before master). */
export function channelNodeGain(state: MixerState, channel: Exclude<MixerChannelName, 'master'>): number {
  const ch = state[channel];
  if (ch.muted) return 0;
  if (anySolo(state) && !ch.solo) return 0;
  return clamp(ch.volume, 0, 1.5);
}

export function masterNodeGain(state: MixerState): number {
  return state.master.muted ? 0 : clamp(state.master.volume, 0, 1.5);
}

export interface MixerPreset {
  name: string;
  state: MixerState;
}

export const BUILTIN_PRESETS: MixerPreset[] = [
  {
    name: 'Balanced (default)',
    state: {
      master: { volume: 1, muted: false, solo: false },
      music: { volume: 0.7, muted: false, solo: false },
      sfx: { volume: 0.95, muted: false, solo: false },
      character: { volume: 0.9, muted: false, solo: false },
      environment: { volume: 0.6, muted: false, solo: false },
      ui: { volume: 0.8, muted: false, solo: false },
    },
  },
  {
    name: 'Combat focus (music ducked)',
    state: {
      master: { volume: 1, muted: false, solo: false },
      music: { volume: 0.35, muted: false, solo: false },
      sfx: { volume: 1.1, muted: false, solo: false },
      character: { volume: 1, muted: false, solo: false },
      environment: { volume: 0.4, muted: false, solo: false },
      ui: { volume: 0.7, muted: false, solo: false },
    },
  },
  {
    name: 'UI check (solo UI)',
    state: {
      master: { volume: 1, muted: false, solo: false },
      music: { volume: 0.7, muted: false, solo: false },
      sfx: { volume: 0.95, muted: false, solo: false },
      character: { volume: 0.9, muted: false, solo: false },
      environment: { volume: 0.6, muted: false, solo: false },
      ui: { volume: 0.9, muted: false, solo: true },
    },
  },
];

export function cloneMixerState(state: MixerState): MixerState {
  return JSON.parse(JSON.stringify(state)) as MixerState;
}
