/**
 * Manifest / config export-import with strict validation.
 * Invalid configs are REJECTED with a list of human-readable errors —
 * never partially applied, never silently "fixed" beyond documented clamps.
 */
import {
  CLIP_CATEGORIES,
  GAME_EVENTS,
  MIXER_CHANNELS,
  defaultEventAssignment,
  defaultMixerState,
  defaultSpatialSettings,
  type AudioManifest,
  type ClipCategory,
  type EventAssignment,
  type GameEventName,
  type MixerState,
  type SpatialSettings,
} from './types';

export type ManifestParseResult =
  | { ok: true; manifest: AudioManifest; warnings: string[] }
  | { ok: false; errors: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

export function buildManifest(partial: Omit<AudioManifest, 'format' | 'version' | 'exportedAt'>): AudioManifest {
  return {
    format: 'muse11-audio-manifest',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...partial,
  };
}

export function serializeManifest(manifest: AudioManifest): string {
  return JSON.stringify(manifest, null, 2);
}

export function parseManifest(jsonText: string): ManifestParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  return validateManifest(raw);
}

export function validateManifest(raw: unknown): ManifestParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['Manifest root must be a JSON object'] };
  if (raw.format !== 'muse11-audio-manifest') {
    errors.push(`format must be "muse11-audio-manifest" (got ${JSON.stringify(raw.format)})`);
  }
  if (raw.version !== 1) errors.push(`Unsupported manifest version ${JSON.stringify(raw.version)} (expected 1)`);

  // ---- clips ----
  const clips: AudioManifest['clips'] = [];
  const clipIds = new Set<string>();
  if (!Array.isArray(raw.clips)) {
    errors.push('clips must be an array');
  } else {
    raw.clips.forEach((c, i) => {
      const at = `clips[${i}]`;
      if (!isObj(c)) return void errors.push(`${at} must be an object`);
      if (!isStr(c.id) || !c.id) return void errors.push(`${at}.id must be a non-empty string`);
      if (clipIds.has(c.id)) return void errors.push(`${at}.id "${c.id}" is duplicated`);
      if (!isStr(c.name)) return void errors.push(`${at}.name must be a string`);
      if (!(CLIP_CATEGORIES as readonly string[]).includes(c.category as string)) {
        return void errors.push(`${at}.category "${String(c.category)}" is not a known category`);
      }
      if (!Array.isArray(c.tags) || !c.tags.every(isStr)) return void errors.push(`${at}.tags must be an array of strings`);
      for (const k of ['sizeBytes', 'durationSec', 'sampleRate', 'channels'] as const) {
        if (!isNum(c[k]) || (c[k] as number) < 0) return void errors.push(`${at}.${k} must be a non-negative number`);
      }
      clipIds.add(c.id);
      clips.push({
        id: c.id,
        name: c.name,
        category: c.category as ClipCategory,
        tags: c.tags as string[],
        favorite: c.favorite === true,
        sourceName: isStr(c.sourceName) ? c.sourceName : c.name,
        format: isStr(c.format) ? c.format : 'wav',
        sizeBytes: c.sizeBytes as number,
        durationSec: c.durationSec as number,
        sampleRate: c.sampleRate as number,
        channels: c.channels as number,
        origin: c.origin === 'sample' ? 'sample' : 'imported',
      });
    });
  }

  // ---- events ----
  const events: EventAssignment[] = [];
  const seenEvents = new Set<string>();
  if (!Array.isArray(raw.events)) {
    errors.push('events must be an array');
  } else {
    raw.events.forEach((e, i) => {
      const at = `events[${i}]`;
      if (!isObj(e)) return void errors.push(`${at} must be an object`);
      if (!(GAME_EVENTS as readonly string[]).includes(e.event as string)) {
        return void errors.push(`${at}.event "${String(e.event)}" is not a known game event`);
      }
      const eventName = e.event as GameEventName;
      if (seenEvents.has(eventName)) return void errors.push(`${at}.event "${eventName}" is duplicated`);
      seenEvents.add(eventName);
      if (!Array.isArray(e.clipIds) || !e.clipIds.every(isStr)) {
        return void errors.push(`${at}.clipIds must be an array of strings`);
      }
      for (const k of ['volume', 'pitch', 'pitchVariation', 'cooldownMs'] as const) {
        if (!isNum(e[k])) return void errors.push(`${at}.${k} must be a finite number`);
      }
      if ((e.volume as number) < 0 || (e.volume as number) > 2) errors.push(`${at}.volume must be within 0..2`);
      if ((e.pitch as number) < 0.25 || (e.pitch as number) > 4) errors.push(`${at}.pitch must be within 0.25..4`);
      if ((e.pitchVariation as number) < 0 || (e.pitchVariation as number) > 0.5) {
        errors.push(`${at}.pitchVariation must be within 0..0.5`);
      }
      if ((e.cooldownMs as number) < 0) errors.push(`${at}.cooldownMs must be >= 0`);
      const channel = (MIXER_CHANNELS as readonly string[]).includes(e.channel as string) && e.channel !== 'master'
        ? (e.channel as EventAssignment['channel'])
        : defaultEventAssignment(eventName).channel;
      if (channel !== e.channel) warnings.push(`${at}.channel "${String(e.channel)}" not usable; defaulted to "${channel}"`);
      const knownClipIds = (e.clipIds as string[]).filter((id) => clipIds.has(id));
      const dropped = (e.clipIds as string[]).filter((id) => !clipIds.has(id));
      if (dropped.length) warnings.push(`${at} references unknown clip(s) ${dropped.join(', ')} — dropped from assignment`);
      events.push({
        event: eventName,
        clipIds: knownClipIds,
        volume: e.volume as number,
        pitch: e.pitch as number,
        pitchVariation: e.pitchVariation as number,
        cooldownMs: e.cooldownMs as number,
        channel,
      });
    });
  }
  // Fill any missing events with defaults so consumers always see all 15.
  for (const event of GAME_EVENTS) {
    if (!seenEvents.has(event)) {
      events.push(defaultEventAssignment(event));
      warnings.push(`event "${event}" missing from config; default assignment used`);
    }
  }
  events.sort((a, b) => GAME_EVENTS.indexOf(a.event) - GAME_EVENTS.indexOf(b.event));

  // ---- mixer ----
  let mixer: MixerState = defaultMixerState();
  if (!isObj(raw.mixer)) {
    errors.push('mixer must be an object');
  } else {
    for (const ch of MIXER_CHANNELS) {
      const c = raw.mixer[ch];
      if (!isObj(c)) {
        errors.push(`mixer.${ch} must be an object`);
        continue;
      }
      if (!isNum(c.volume) || c.volume < 0 || c.volume > 1.5) {
        errors.push(`mixer.${ch}.volume must be within 0..1.5`);
        continue;
      }
      mixer[ch] = { volume: c.volume, muted: c.muted === true, solo: c.solo === true };
    }
  }

  // ---- spatial ----
  let spatial: SpatialSettings = defaultSpatialSettings();
  if (raw.spatial !== undefined) {
    if (!isObj(raw.spatial)) {
      errors.push('spatial must be an object');
    } else {
      const s = raw.spatial;
      if (!isNum(s.refDistance) || s.refDistance <= 0) errors.push('spatial.refDistance must be > 0');
      if (!isNum(s.maxDistance) || (isNum(s.refDistance) && s.maxDistance <= s.refDistance)) {
        errors.push('spatial.maxDistance must be greater than refDistance');
      }
      if (!isNum(s.rolloffFactor) || s.rolloffFactor < 0) errors.push('spatial.rolloffFactor must be >= 0');
      if (!['linear', 'inverse', 'exponential'].includes(s.distanceModel as string)) {
        errors.push('spatial.distanceModel must be linear | inverse | exponential');
      }
      if (errors.length === 0) {
        spatial = {
          refDistance: s.refDistance as number,
          maxDistance: s.maxDistance as number,
          rolloffFactor: s.rolloffFactor as number,
          distanceModel: s.distanceModel as SpatialSettings['distanceModel'],
        };
      }
    }
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    warnings,
    manifest: {
      format: 'muse11-audio-manifest',
      version: 1,
      exportedAt: isStr(raw.exportedAt) ? raw.exportedAt : new Date().toISOString(),
      clips,
      events,
      mixer,
      spatial,
    },
  };
}
