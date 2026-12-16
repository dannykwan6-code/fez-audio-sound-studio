/**
 * MUSE-11 reusable audio library — public entry point.
 *
 * Framework-independent core (types, math, event engine, mixer logic,
 * manifest validation, processing, WAV codec, format detection, synth)
 * has no DOM dependencies. `player.ts` is the Web Audio implementation
 * of the ClipPlayer interface; swap it for your own engine if needed.
 *
 * PRESENTATION ONLY: audio events never control damage, hit detection,
 * skill validity, or combat outcomes.
 */
export * from './types';
export * from './audio-math';
export * from './formats';
export * from './processing';
export * from './wav';
export * from './mixer';
export * from './event-engine';
export * from './manifest';
export * from './playback-state';
export * from './synth';
export { AudioEngine, type ChannelName, type PreviewOptions, type SpatialVoice } from './player';
