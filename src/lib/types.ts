/**
 * MUSE-11 Audio & Sound Studio — core types.
 *
 * Framework-independent: this module (and the whole `src/lib` folder except
 * `player.ts` / `spatial.ts`, which wrap Web Audio nodes) has no DOM or UI
 * dependencies and can be dropped into another TypeScript game project.
 *
 * BOUNDARY: audio events are PRESENTATION ONLY. Nothing in this library may
 * control damage, hit detection, skill validity, or combat outcomes. The
 * game tells the audio system "this happened"; audio never tells the game
 * what may happen.
 */

export const CLIP_CATEGORIES = [
  'character-voices',
  'weapon-attacks',
  'skill-effects',
  'hit-impacts',
  'movement-footsteps',
  'ui-sounds',
  'environment',
  'background-music',
] as const;

export type ClipCategory = (typeof CLIP_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ClipCategory, string> = {
  'character-voices': 'Character voices',
  'weapon-attacks': 'Weapon attacks',
  'skill-effects': 'Skill effects',
  'hit-impacts': 'Hit impacts',
  'movement-footsteps': 'Movement & footsteps',
  'ui-sounds': 'UI sounds',
  environment: 'Environment',
  'background-music': 'Background music',
};

export const GAME_EVENTS = [
  'character_idle',
  'character_walk',
  'character_attack',
  'skill_start',
  'attack_active',
  'hit_confirmed',
  'skill_recovery',
  'skill_finished',
  'character_hurt',
  'character_knockdown',
  'character_getup',
  'character_death',
  'ui_click',
  'match_start',
  'match_end',
] as const;

export type GameEventName = (typeof GAME_EVENTS)[number];

export const MIXER_CHANNELS = ['master', 'music', 'sfx', 'character', 'environment', 'ui'] as const;
export type MixerChannelName = (typeof MIXER_CHANNELS)[number];

/** Which mixer channel a clip category routes to by default. */
export const CATEGORY_TO_CHANNEL: Record<ClipCategory, Exclude<MixerChannelName, 'master'>> = {
  'character-voices': 'character',
  'weapon-attacks': 'sfx',
  'skill-effects': 'sfx',
  'hit-impacts': 'sfx',
  'movement-footsteps': 'character',
  'ui-sounds': 'ui',
  environment: 'environment',
  'background-music': 'music',
};

/** Which mixer channel a game event routes to by default. */
export const EVENT_TO_CHANNEL: Record<GameEventName, Exclude<MixerChannelName, 'master'>> = {
  character_idle: 'character',
  character_walk: 'character',
  character_attack: 'sfx',
  skill_start: 'sfx',
  attack_active: 'sfx',
  hit_confirmed: 'sfx',
  skill_recovery: 'sfx',
  skill_finished: 'sfx',
  character_hurt: 'character',
  character_knockdown: 'character',
  character_getup: 'character',
  character_death: 'character',
  ui_click: 'ui',
  match_start: 'ui',
  match_end: 'ui',
};

export interface ClipMeta {
  id: string;
  name: string;
  category: ClipCategory;
  tags: string[];
  favorite: boolean;
  /** Original file name, or sample id for bundled procedural samples. */
  sourceName: string;
  format: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate: number;
  channels: number;
  /** 'sample' = bundled procedurally generated demo clip; 'imported' = user file. */
  origin: 'sample' | 'imported';
}

export interface EventAssignment {
  event: GameEventName;
  /** Clip ids; when several are assigned one is picked at random per trigger. */
  clipIds: string[];
  /** Linear gain 0..2 (1 = unity). */
  volume: number;
  /** Playback-rate pitch multiplier 0.25..4 (1 = original pitch). */
  pitch: number;
  /** Random pitch variation, ± fraction (0..0.5). 0.06 = ±6%. */
  pitchVariation: number;
  /** Minimum milliseconds between two accepted triggers of this event. */
  cooldownMs: number;
  channel: Exclude<MixerChannelName, 'master'>;
}

export interface MixerChannelState {
  volume: number; // linear 0..1.5
  muted: boolean;
  solo: boolean;
}

export type MixerState = Record<MixerChannelName, MixerChannelState>;

export interface SpatialSettings {
  refDistance: number; // "minimum distance": full volume inside this radius
  maxDistance: number;
  rolloffFactor: number;
  distanceModel: 'linear' | 'inverse' | 'exponential';
}

export interface AudioManifest {
  format: 'muse11-audio-manifest';
  version: 1;
  exportedAt: string;
  clips: ClipMeta[];
  events: EventAssignment[];
  mixer: MixerState;
  spatial: SpatialSettings;
}

export function defaultEventAssignment(event: GameEventName): EventAssignment {
  return {
    event,
    clipIds: [],
    volume: 1,
    pitch: 1,
    pitchVariation: 0,
    cooldownMs: 0,
    channel: EVENT_TO_CHANNEL[event],
  };
}

export function defaultMixerState(): MixerState {
  const ch = (): MixerChannelState => ({ volume: 0.9, muted: false, solo: false });
  return { master: { volume: 1, muted: false, solo: false }, music: ch(), sfx: ch(), character: ch(), environment: ch(), ui: ch() };
}

export function defaultSpatialSettings(): SpatialSettings {
  return { refDistance: 2, maxDistance: 40, rolloffFactor: 1, distanceModel: 'inverse' };
}
