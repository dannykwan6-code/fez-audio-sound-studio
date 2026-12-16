import { describe, expect, it } from 'vitest';
import { checkAudioFile } from '../src/lib/formats';
import { buildManifest, parseManifest, serializeManifest, validateManifest } from '../src/lib/manifest';
import { defaultEditParams, processPcm, resamplePcm, validateEditParams } from '../src/lib/processing';
import { decodeWavPcm16, encodeWavPcm16 } from '../src/lib/wav';
import {
  defaultEventAssignment,
  defaultMixerState,
  defaultSpatialSettings,
  GAME_EVENTS,
  type AudioManifest,
} from '../src/lib/types';

function sampleManifest(): AudioManifest {
  const events = GAME_EVENTS.map((e) => defaultEventAssignment(e));
  events.find((e) => e.event === 'hit_confirmed')!.clipIds = ['clip-1'];
  events.find((e) => e.event === 'hit_confirmed')!.cooldownMs = 90;
  return buildManifest({
    clips: [
      {
        id: 'clip-1', name: 'Hit', category: 'hit-impacts', tags: ['hit'], favorite: true,
        sourceName: 'hit.wav', format: 'wav', sizeBytes: 1234, durationSec: 0.35,
        sampleRate: 44100, channels: 1, origin: 'sample',
      },
    ],
    events,
    mixer: defaultMixerState(),
    spatial: defaultSpatialSettings(),
  });
}

describe('manifest round-trip', () => {
  it('serialize → parse preserves clips, events, mixer, spatial exactly', () => {
    const manifest = sampleManifest();
    const result = parseManifest(serializeManifest(manifest));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.clips).toEqual(manifest.clips);
    expect(result.manifest.events).toEqual(manifest.events);
    expect(result.manifest.mixer).toEqual(manifest.mixer);
    expect(result.manifest.spatial).toEqual(manifest.spatial);
    expect(result.warnings).toEqual([]);
  });

  it('missing events are filled with defaults + warning (all 15 always present)', () => {
    const manifest = sampleManifest();
    manifest.events = manifest.events.filter((e) => e.event === 'ui_click');
    const result = validateManifest(manifest);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.events).toHaveLength(15);
    expect(result.warnings.some((w) => w.includes('hit_confirmed'))).toBe(true);
  });

  it('event referencing unknown clip: assignment dropped with warning, config still loads', () => {
    const manifest = sampleManifest();
    manifest.events.find((e) => e.event === 'ui_click')!.clipIds = ['ghost-clip'];
    const result = validateManifest(manifest);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.events.find((e) => e.event === 'ui_click')!.clipIds).toEqual([]);
    expect(result.warnings.some((w) => w.includes('ghost-clip'))).toBe(true);
  });
});

describe('invalid manifest handling (negative controls — must be REJECTED)', () => {
  it('rejects non-JSON text', () => {
    const r = parseManifest('this is not json {');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain('Not valid JSON');
  });
  it('rejects wrong format tag and wrong version', () => {
    const m = sampleManifest() as unknown as Record<string, unknown>;
    expect(validateManifest({ ...m, format: 'something-else' }).ok).toBe(false);
    expect(validateManifest({ ...m, version: 99 }).ok).toBe(false);
  });
  it('rejects unknown category, unknown event, duplicate clip ids', () => {
    const bad1 = sampleManifest();
    (bad1.clips[0] as { category: string }).category = 'explosions';
    expect(validateManifest(bad1).ok).toBe(false);

    const bad2 = sampleManifest();
    (bad2.events[0] as { event: string }).event = 'player_wins_instantly';
    const r2 = validateManifest(bad2);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.errors.join()).toContain('not a known game event');

    const bad3 = sampleManifest();
    bad3.clips.push({ ...bad3.clips[0]! });
    expect(validateManifest(bad3).ok).toBe(false);
  });
  it('rejects out-of-range numbers (volume/pitch/cooldown/mixer/spatial)', () => {
    const cases: ((m: AudioManifest) => void)[] = [
      (m) => (m.events[0]!.volume = 5),
      (m) => (m.events[0]!.pitch = 0.01),
      (m) => (m.events[0]!.pitchVariation = 0.9),
      (m) => (m.events[0]!.cooldownMs = -1),
      (m) => (m.mixer.sfx.volume = 3),
      (m) => (m.spatial.refDistance = 0),
      (m) => (m.spatial.maxDistance = m.spatial.refDistance), // must exceed ref
      (m) => ((m.spatial as { distanceModel: string }).distanceModel = 'quadratic'),
    ];
    for (const mutate of cases) {
      const m = sampleManifest();
      mutate(m);
      expect(validateManifest(m).ok).toBe(false);
    }
  });
  it('rejects non-object roots and missing sections', () => {
    expect(validateManifest(null).ok).toBe(false);
    expect(validateManifest([1, 2]).ok).toBe(false);
    expect(validateManifest({ format: 'muse11-audio-manifest', version: 1 }).ok).toBe(false);
  });
});

describe('format detection / unsupported files', () => {
  it('accepts wav/mp3/ogg/flac/m4a by extension and audio/* by MIME', () => {
    for (const name of ['a.wav', 'b.MP3', 'c.ogg', 'd.flac', 'e.m4a', 'f.webm']) {
      expect(checkAudioFile(name, '').ok).toBe(true);
    }
    expect(checkAudioFile('noext', 'audio/wav').ok).toBe(true);
  });
  it('rejects non-audio files with a reason (negative control)', () => {
    for (const name of ['notes.txt', 'image.png', 'archive.zip', 'movie.mp4']) {
      const r = checkAudioFile(name, 'application/octet-stream');
      expect(r.ok).toBe(false);
      expect(r.reason).toContain('Unsupported');
    }
  });
});

describe('edit parameter validation', () => {
  it('defaults are valid; trim bounds clamp into the clip', () => {
    const v = validateEditParams({ ...defaultEditParams(2), trimStartSec: -1, trimEndSec: 99 }, 2);
    expect(v.ok).toBe(true);
    expect(v.clamped.trimStartSec).toBe(0);
    expect(v.clamped.trimEndSec).toBe(2);
  });
  it('empty or inverted trim region is a hard error (boundary: end == start fails)', () => {
    const base = defaultEditParams(2);
    expect(validateEditParams({ ...base, trimStartSec: 1, trimEndSec: 1 }, 2).ok).toBe(false);
    expect(validateEditParams({ ...base, trimStartSec: 1.5, trimEndSec: 1 }, 2).ok).toBe(false);
    expect(validateEditParams({ ...base, trimStartSec: 1, trimEndSec: 1.001 }, 2).ok).toBe(true);
  });
  it('overlapping fades are scaled to fit, not rejected', () => {
    const v = validateEditParams({ ...defaultEditParams(1), fadeInSec: 0.8, fadeOutSec: 0.8 }, 1);
    expect(v.ok).toBe(true);
    expect(v.clamped.fadeInSec + v.clamped.fadeOutSec).toBeCloseTo(1, 10);
  });
  it('non-finite values rejected; gain/pitch clamped', () => {
    const base = defaultEditParams(2);
    expect(validateEditParams({ ...base, gain: NaN }, 2).ok).toBe(false);
    const v = validateEditParams({ ...base, gain: 99, pitchRate: 99 }, 2);
    expect(v.clamped.gain).toBe(3);
    expect(v.clamped.pitchRate).toBe(4);
  });
});

describe('PCM processing (export path)', () => {
  const sr = 1000; // 1 frame = 1ms for readable math
  const ramp = Float32Array.from({ length: 1000 }, (_, i) => i / 1000);

  it('trim extracts exactly the requested region; input untouched (non-destructive)', () => {
    const copy = new Float32Array(ramp);
    const { channels, durationSec } = processPcm([ramp], sr, {
      ...defaultEditParams(1), trimStartSec: 0.25, trimEndSec: 0.75,
    });
    expect(channels[0]).toHaveLength(500);
    expect(channels[0]![0]).toBeCloseTo(0.25, 6);
    expect(durationSec).toBeCloseTo(0.5, 10);
    expect(ramp).toEqual(copy); // original preserved
  });

  it('gain multiplies and hard-clamps to [-1, 1]', () => {
    const { channels } = processPcm([Float32Array.from([0.4, 0.9, -0.9])], sr, {
      ...defaultEditParams(0.003), gain: 2,
    });
    expect(channels[0]![0]).toBeCloseTo(0.8, 6);
    expect(channels[0]![1]).toBe(1);
    expect(channels[0]![2]).toBe(-1);
  });

  it('fade in/out shape the ends, middle untouched', () => {
    const flat = new Float32Array(1000).fill(1);
    const { channels } = processPcm([flat], sr, {
      ...defaultEditParams(1), fadeInSec: 0.1, fadeOutSec: 0.1,
    });
    expect(channels[0]![0]).toBe(0);
    expect(channels[0]![50]).toBeCloseTo(0.5, 2);
    expect(channels[0]![500]).toBe(1);
    expect(channels[0]![950]).toBeCloseTo(0.5, 2);
    expect(channels[0]![999]).toBeCloseTo(0.01, 2); // last frame is 1ms before fade completes
  });

  it('resample: rate 2 halves length, rate 0.5 doubles, rate 1 is identity copy', () => {
    const src = [Float32Array.from({ length: 100 }, (_, i) => i / 100)];
    expect(resamplePcm(src, 2)[0]).toHaveLength(50);
    expect(resamplePcm(src, 0.5)[0]).toHaveLength(200);
    const identity = resamplePcm(src, 1)[0]!;
    expect(identity).toEqual(src[0]);
    expect(identity).not.toBe(src[0]); // copy, not alias
  });
});

describe('WAV encode/decode round-trip', () => {
  it('mono and stereo survive with correct header fields', () => {
    const sr = 44100;
    const left = Float32Array.from({ length: 441 }, (_, i) => Math.sin(i / 10) * 0.8);
    const right = Float32Array.from({ length: 441 }, (_, i) => Math.cos(i / 10) * 0.6);
    const wav = encodeWavPcm16([left, right], sr);
    expect(wav.length).toBe(44 + 441 * 2 * 2);
    const decoded = decodeWavPcm16(wav);
    expect(decoded.channels).toBe(2);
    expect(decoded.sampleRate).toBe(sr);
    expect(decoded.bitsPerSample).toBe(16);
    expect(decoded.frames).toBe(441);
    expect(decoded.durationSec).toBeCloseTo(0.01, 10);
    for (let i = 0; i < 441; i += 37) {
      expect(decoded.pcm[0]![i]).toBeCloseTo(left[i]!, 3); // 16-bit quantization
      expect(decoded.pcm[1]![i]).toBeCloseTo(right[i]!, 3);
    }
  });

  it('decoder rejects garbage (negative control)', () => {
    expect(() => decodeWavPcm16(new Uint8Array(10))).toThrow(/too small/);
    expect(() => decodeWavPcm16(new Uint8Array(100).fill(65))).toThrow(/RIFF/);
  });
});
