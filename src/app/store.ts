import {
  AudioEngine,
  AudioEventEngine,
  SAMPLE_DEFS,
  SAMPLE_RATE,
  buildManifest,
  checkAudioFile,
  defaultEditParams,
  defaultMixerState,
  defaultSpatialSettings,
  encodeWavPcm16,
  type AudioManifest,
  type ClipCategory,
  type ClipMeta,
  type EditParams,
  type MixerState,
  type SpatialSettings,
} from '../lib/index';

export interface LogEntry {
  time: string;
  kind: 'info' | 'play' | 'blocked' | 'error' | 'export';
  text: string;
}

const LS_KEY = 'muse11-studio-state-v1';

interface PersistedState {
  mixer: MixerState;
  spatial: SpatialSettings;
  events: AudioManifest['events'];
  clipMetaOverrides: Record<string, Partial<ClipMeta>>;
  customPresets: { name: string; state: MixerState }[];
}

export class StudioStore {
  readonly engine = new AudioEngine();
  readonly events: AudioEventEngine;
  clips: ClipMeta[] = [];
  edits = new Map<string, EditParams>();
  selectedClipId: string | null = null;
  mixer: MixerState = defaultMixerState();
  spatial: SpatialSettings = defaultSpatialSettings();
  customPresets: { name: string; state: MixerState }[] = [];
  log: LogEntry[] = [];
  private listeners = new Set<() => void>();
  private importCounter = 0;

  constructor() {
    this.events = new AudioEventEngine({ player: this.engine });
    this.events.onTrigger = (result) => {
      if (result.status === 'played') {
        const clip = this.clipById(result.clipId);
        this.addLog('play', `${result.event} → "${clip?.name ?? result.clipId}" vol ${result.volume.toFixed(2)} pitch ${result.pitch.toFixed(3)}× [${result.channel}]`);
      } else if (result.status === 'blocked-cooldown') {
        this.addLog('blocked', `${result.event} blocked by cooldown (${Math.ceil(result.remainingMs)}ms remaining)`);
      } else {
        this.addLog('info', `${result.event} triggered but no clip assigned`);
      }
    };
    this.loadSamples();
    this.restore();
    this.engine.applyMixer(this.mixer);
  }

  subscribe(fn: () => void): void {
    this.listeners.add(fn);
  }
  emit(): void {
    for (const fn of this.listeners) fn();
  }

  addLog(kind: LogEntry['kind'], text: string): void {
    this.log.unshift({ time: new Date().toLocaleTimeString('en-GB'), kind, text });
    if (this.log.length > 200) this.log.length = 200;
    this.emit();
  }

  clipById(id: string): ClipMeta | undefined {
    return this.clips.find((c) => c.id === id);
  }

  private loadSamples(): void {
    for (const def of SAMPLE_DEFS) {
      const pcm = def.synth(SAMPLE_RATE);
      const buffer = this.engine.bufferFromPcm([pcm], SAMPLE_RATE);
      this.engine.registerBuffer(def.id, buffer);
      const wavBytes = encodeWavPcm16([pcm], SAMPLE_RATE).length;
      this.clips.push({
        id: def.id,
        name: def.name,
        category: def.category,
        tags: [...def.tags],
        favorite: false,
        sourceName: `${def.id.replace('sample-', '')}.wav`,
        format: 'wav',
        sizeBytes: wavBytes,
        durationSec: buffer.duration,
        sampleRate: SAMPLE_RATE,
        channels: 1,
        origin: 'sample',
      });
      this.edits.set(def.id, defaultEditParams(buffer.duration));
    }
    this.selectedClipId = this.clips[0]?.id ?? null;
    // Starter event assignments so the Event Studio works on first open.
    const starter: [Parameters<AudioEventEngine['assignClip']>[0], string, Partial<{ cooldownMs: number; pitchVariation: number }>][] = [
      ['character_walk', 'sample-footstep', { cooldownMs: 220, pitchVariation: 0.08 }],
      ['character_attack', 'sample-voice-attack', { pitchVariation: 0.05 }],
      ['skill_start', 'sample-skill-charge', {}],
      ['attack_active', 'sample-sword-swing', { pitchVariation: 0.06 }],
      ['hit_confirmed', 'sample-hit-impact', { cooldownMs: 90, pitchVariation: 0.07 }],
      ['skill_finished', 'sample-skill-cast', {}],
      ['character_hurt', 'sample-voice-hurt', { cooldownMs: 300, pitchVariation: 0.06 }],
      ['character_knockdown', 'sample-knockdown-thud', {}],
      ['ui_click', 'sample-ui-click', {}],
      ['match_start', 'sample-match-start', {}],
      ['match_end', 'sample-ui-confirm', {}],
    ];
    for (const [event, clipId, extra] of starter) {
      const a = this.events.getAssignment(event);
      a.clipIds = [clipId];
      Object.assign(a, extra);
      this.events.setAssignment(a);
    }
  }

  async importFiles(files: FileList | File[]): Promise<{ imported: ClipMeta[]; errors: string[] }> {
    const imported: ClipMeta[] = [];
    const errors: string[] = [];
    for (const file of Array.from(files)) {
      const check = checkAudioFile(file.name, file.type);
      if (!check.ok) {
        errors.push(`${file.name}: ${check.reason}`);
        continue;
      }
      try {
        const data = await file.arrayBuffer();
        const buffer = await this.engine.decodeFile(data);
        const id = `imported-${Date.now().toString(36)}-${++this.importCounter}`;
        this.engine.registerBuffer(id, buffer);
        const meta: ClipMeta = {
          id,
          name: file.name.replace(/\.[^.]+$/, ''),
          category: guessCategory(file.name),
          tags: [],
          favorite: false,
          sourceName: file.name,
          format: check.format,
          sizeBytes: file.size,
          durationSec: buffer.duration,
          sampleRate: buffer.sampleRate,
          channels: buffer.numberOfChannels,
          origin: 'imported',
        };
        this.clips.unshift(meta);
        this.edits.set(id, defaultEditParams(buffer.duration));
        imported.push(meta);
        this.addLog('info', `Imported "${file.name}" (${buffer.duration.toFixed(2)}s, ${buffer.sampleRate}Hz, ${buffer.numberOfChannels}ch)`);
      } catch (e) {
        errors.push(
          `${file.name}: browser could not decode this ${check.format.toUpperCase()} file (${(e as Error).message || 'decode error'}). ` +
            'FLAC/OGG support depends on the browser; WAV/MP3 are safest.',
        );
      }
    }
    if (imported.length) {
      this.selectedClipId = imported[0]!.id;
      this.emit();
    }
    for (const err of errors) this.addLog('error', err);
    return { imported, errors };
  }

  addProcessedClip(name: string, category: ClipCategory, channels: Float32Array[], sampleRate: number): ClipMeta {
    const id = `processed-${Date.now().toString(36)}-${++this.importCounter}`;
    const buffer = this.engine.bufferFromPcm(channels, sampleRate);
    this.engine.registerBuffer(id, buffer);
    const meta: ClipMeta = {
      id,
      name,
      category,
      tags: ['processed'],
      favorite: false,
      sourceName: `${name}.wav`,
      format: 'wav',
      sizeBytes: encodeWavPcm16(channels, sampleRate).length,
      durationSec: buffer.duration,
      sampleRate,
      channels: channels.length,
      origin: 'imported',
    };
    this.clips.unshift(meta);
    this.edits.set(id, defaultEditParams(buffer.duration));
    this.emit();
    return meta;
  }

  deleteClip(id: string): void {
    this.clips = this.clips.filter((c) => c.id !== id);
    this.edits.delete(id);
    this.engine.removeClip(id);
    this.events.removeClipEverywhere(id);
    if (this.selectedClipId === id) this.selectedClipId = this.clips[0]?.id ?? null;
    this.persist();
    this.emit();
  }

  setMixer(state: MixerState): void {
    this.mixer = state;
    this.engine.applyMixer(state);
    this.persist();
    this.emit();
  }

  buildManifest(): AudioManifest {
    return buildManifest({
      clips: this.clips.map((c) => ({ ...c, tags: [...c.tags] })),
      events: this.events.getAllAssignments(),
      mixer: JSON.parse(JSON.stringify(this.mixer)) as MixerState,
      spatial: { ...this.spatial },
    });
  }

  /** Apply a validated manifest. Returns notes about clips not present locally. */
  applyManifest(manifest: AudioManifest): string[] {
    const notes: string[] = [];
    const localIds = new Set(this.clips.map((c) => c.id));
    for (const clip of manifest.clips) {
      const local = this.clipById(clip.id);
      if (local) {
        local.name = clip.name;
        local.category = clip.category;
        local.tags = [...clip.tags];
        local.favorite = clip.favorite;
      } else {
        notes.push(`Clip "${clip.name}" (${clip.id}) is in the config but its audio is not in this library — re-import the file to restore it.`);
      }
    }
    for (const assignment of manifest.events) {
      const usable = assignment.clipIds.filter((id) => localIds.has(id));
      this.events.setAssignment({ ...assignment, clipIds: usable });
    }
    this.spatial = { ...manifest.spatial };
    this.setMixer(JSON.parse(JSON.stringify(manifest.mixer)) as MixerState);
    this.persist();
    this.emit();
    return notes;
  }

  persist(): void {
    try {
      const overrides: Record<string, Partial<ClipMeta>> = {};
      for (const c of this.clips) {
        if (c.origin === 'sample') {
          overrides[c.id] = { name: c.name, category: c.category, tags: c.tags, favorite: c.favorite };
        }
      }
      const state: PersistedState = {
        mixer: this.mixer,
        spatial: this.spatial,
        events: this.events.getAllAssignments(),
        clipMetaOverrides: overrides,
        customPresets: this.customPresets,
      };
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable (file:// in some browsers) — studio still works */
    }
  }

  private restore(): void {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      const state = JSON.parse(raw) as PersistedState;
      if (state.mixer) this.mixer = state.mixer;
      if (state.spatial) this.spatial = state.spatial;
      if (Array.isArray(state.customPresets)) this.customPresets = state.customPresets;
      if (state.clipMetaOverrides) {
        for (const [id, o] of Object.entries(state.clipMetaOverrides)) {
          const clip = this.clipById(id);
          if (clip && o) Object.assign(clip, o);
        }
      }
      if (Array.isArray(state.events)) {
        const localIds = new Set(this.clips.map((c) => c.id));
        for (const a of state.events) {
          this.events.setAssignment({ ...a, clipIds: a.clipIds.filter((id) => localIds.has(id)) });
        }
      }
    } catch {
      /* corrupted saved state: fall back to defaults */
    }
  }
}

function guessCategory(filename: string): ClipCategory {
  const n = filename.toLowerCase();
  if (/(voice|shout|grunt|hurt|death|laugh)/.test(n)) return 'character-voices';
  if (/(sword|axe|swing|weapon|blade|bow|arrow)/.test(n)) return 'weapon-attacks';
  if (/(skill|spell|magic|cast|charge|fire|ice|thunder)/.test(n)) return 'skill-effects';
  if (/(hit|impact|punch|thud|knock)/.test(n)) return 'hit-impacts';
  if (/(step|walk|run|foot|jump|land)/.test(n)) return 'movement-footsteps';
  if (/(ui|click|button|menu|confirm|cancel)/.test(n)) return 'ui-sounds';
  if (/(wind|rain|ambient|env|forest|water|bird)/.test(n)) return 'environment';
  if (/(music|bgm|theme|song|loop)/.test(n)) return 'background-music';
  return 'skill-effects';
}
