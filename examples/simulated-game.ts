/**
 * Example integration: a simulated game event source driving the reusable
 * MUSE-11 audio library WITHOUT the studio UI.
 *
 * The "game" below only reports what happened (attack pressed, hit landed).
 * Audio is presentation only — it never decides damage or hit validity.
 * Build a runnable single-file page with: npm run example
 */
import {
  AudioEngine,
  AudioEventEngine,
  SAMPLE_DEFS,
  SAMPLE_RATE,
  parseManifest,
  type GameEventName,
} from '../src/lib/index';

const engine = new AudioEngine();
const audio = new AudioEventEngine({ player: engine });

// Register the bundled procedural samples as this game's clip library.
// (A real game would decode its own files and register those buffers.)
for (const def of SAMPLE_DEFS) {
  engine.registerBuffer(def.id, engine.bufferFromPcm([def.synth(SAMPLE_RATE)], SAMPLE_RATE));
}

// Option A: assign in code.
const starter: Partial<Record<GameEventName, { clips: string[]; cooldownMs?: number; pitchVariation?: number }>> = {
  character_walk: { clips: ['sample-footstep'], cooldownMs: 220, pitchVariation: 0.08 },
  character_attack: { clips: ['sample-voice-attack'], pitchVariation: 0.05 },
  attack_active: { clips: ['sample-sword-swing'], pitchVariation: 0.06 },
  hit_confirmed: { clips: ['sample-hit-impact', 'sample-hit-critical'], cooldownMs: 90, pitchVariation: 0.07 },
  character_hurt: { clips: ['sample-voice-hurt'], cooldownMs: 300 },
  ui_click: { clips: ['sample-ui-click'] },
  match_start: { clips: ['sample-match-start'] },
  match_end: { clips: ['sample-ui-confirm'] },
};
for (const [event, cfg] of Object.entries(starter)) {
  const a = audio.getAssignment(event as GameEventName);
  a.clipIds = cfg!.clips;
  a.cooldownMs = cfg!.cooldownMs ?? 0;
  a.pitchVariation = cfg!.pitchVariation ?? 0;
  audio.setAssignment(a);
}

// Option B (what a shipped game would do): load the manifest exported
// from the studio and apply it — validated, never half-applied.
//   const result = parseManifest(await (await fetch('fez-audio-manifest.json')).text());
//   if (result.ok) {
//     for (const a of result.manifest.events) audio.setAssignment(a);
//     engine.applyMixer(result.manifest.mixer);
//   }
void parseManifest; // referenced so the import documents the real path

// ---- simulated game -------------------------------------------------------
const logEl = document.getElementById('log')!;
function log(text: string): void {
  const line = document.createElement('div');
  line.textContent = `${new Date().toLocaleTimeString('en-GB')}  ${text}`;
  logEl.prepend(line);
}
audio.onTrigger = (r) => log(`audio: ${r.status} ${r.event}${r.status === 'played' ? ` → ${r.clipId} pitch ${r.pitch.toFixed(3)}×` : ''}`);

// Fake combat loop: the GAME decides outcomes; audio only reacts.
let enemyHp = 100;
function gameAttack(): void {
  void engine.resume();
  audio.trigger('character_attack');
  audio.trigger('attack_active');
  // Hit detection + damage live here in game code, never in audio.
  const hit = Math.random() < 0.85;
  window.setTimeout(() => {
    if (hit) {
      const damage = 12 + Math.round(Math.random() * 18);
      enemyHp = Math.max(0, enemyHp - damage);
      log(`game: hit landed, ${damage} damage, enemy HP ${enemyHp}`);
      audio.trigger('hit_confirmed');
      if (enemyHp === 0) {
        log('game: enemy defeated — match over');
        audio.trigger('match_end');
        enemyHp = 100;
      }
    } else {
      log('game: attack missed (no hit_confirmed event fired)');
    }
  }, 260);
}

document.getElementById('btn-attack')!.addEventListener('click', gameAttack);
document.getElementById('btn-walk')!.addEventListener('click', () => {
  void engine.resume();
  for (let i = 0; i < 4; i++) window.setTimeout(() => audio.trigger('character_walk'), i * 380);
});
document.getElementById('btn-hurt')!.addEventListener('click', () => {
  void engine.resume();
  log('game: player took damage');
  audio.trigger('character_hurt');
});
document.getElementById('btn-start')!.addEventListener('click', () => {
  void engine.resume();
  enemyHp = 100;
  log('game: match started');
  audio.trigger('match_start');
});
log('Simulated game ready. Audio library loaded without the studio UI.');
