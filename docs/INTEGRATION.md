# Integrating the MUSE-11 audio library into a game

The reusable part is `src/lib/`. Copy that folder into another TypeScript
project (or import it as-is) — everything except `player.ts` is pure,
framework-independent, DOM-free logic with unit tests.

## The one rule

**Audio is presentation only.** Game code reports what already happened;
audio never decides damage, hit detection, skill validity, or outcomes.
`AudioEventEngine` has no reference to game state and `trigger()` returns
only a playback report (`played` / `blocked-cooldown` / `no-clips`).

## Minimal integration

```ts
import { AudioEngine, AudioEventEngine, parseManifest } from './lib/index';

// 1. Web Audio engine: owns AudioContext + mixer graph
//    (channel gain → analyser → master gain → analyser → destination).
const engine = new AudioEngine();

// 2. Event engine: assignments, cooldowns, random pitch/clip pick.
const audio = new AudioEventEngine({ player: engine });

// 3. Register decoded clips under the ids used in your config.
const buf = await engine.decodeFile(await (await fetch('sfx/hit.wav')).arrayBuffer());
engine.registerBuffer('sample-hit-impact', buf);

// 4. Load the manifest exported from the studio (strictly validated).
const result = parseManifest(await (await fetch('fez-audio-manifest.json')).text());
if (!result.ok) {
  console.error('Audio config rejected:', result.errors); // nothing applied
} else {
  for (const a of result.manifest.events) audio.setAssignment(a);
  engine.applyMixer(result.manifest.mixer);
  // result.warnings lists e.g. assignments to clips not in the manifest.
}

// 5. Fire events from game code. That's it.
audio.trigger('hit_confirmed');
audio.trigger('ui_click');
```

Remember browsers require a user gesture before audio can start:
call `await engine.resume()` from your first click/key handler.

## Pieces you can take separately

| Module | Use it for |
|---|---|
| `event-engine.ts` | Event → clip routing with cooldown + pitch variation. Inject any `ClipPlayer` (your own engine, a mock in tests). Clock and RNG are injectable for deterministic tests. |
| `mixer.ts` | Pure mute/solo/effective-gain rules + presets. `effectiveGain(state, 'sfx')`. |
| `manifest.ts` | `parseManifest` / `validateManifest` — rejects invalid configs with human-readable errors; fills missing events with defaults + warnings. |
| `audio-math.ts` | `attenuationGain` (linear/inverse/exponential, PannerNode-spec formulas), `stereoPan`, `panGains`, `fadeGain`, `cooldownAllows`, dB/semitone conversion. |
| `processing.ts` + `wav.ts` | Non-destructive trim/fade/gain/resample on PCM + PCM16 WAV encode — e.g. build-time asset baking. |
| `player.ts` | Ready-made Web Audio implementation: decode, one-shot playback, preview transport, `AnalyserNode` levels, HRTF spatial voices (`createSpatialSource`, `setListenerPosition`). |
| `synth.ts` | The procedural sample set (CC0-style) if you want placeholder audio with zero asset files. |
| `playback-state.ts` | Pure transport state machine if you build your own player UI. |
| `formats.ts` | Import format pre-check with honest unsupported reasons. |

## Event catalogue (15)

`character_idle`, `character_walk`, `character_attack`, `skill_start`,
`attack_active`, `hit_confirmed`, `skill_recovery`, `skill_finished`,
`character_hurt`, `character_knockdown`, `character_getup`,
`character_death`, `ui_click`, `match_start`, `match_end`.

Per event you configure: clip list (random pick when several), volume
(0–2), pitch (0.25–4×), random pitch variation (±0–50%), cooldown ms
(exactly-at-expiry triggers are allowed), and mixer channel
(`music` / `sfx` / `character` / `environment` / `ui`).

## Config files

- `examples/manifest.example.json` — full manifest with the starter library.
- `examples/event-config.example.json` — events only.
- `examples/mixer-presets.example.json` — the three built-in presets.

## Runnable example

`examples/simulated-game.html` (rebuild with `npm run example`) is a
single-file page using **only** `src/lib`: a fake game loop decides hits
and damage in game code, then fires `hit_confirmed` etc. into the library.
Source: `examples/simulated-game.ts`.
