/**
 * Audio Event Engine — the reusable, framework-independent core.
 *
 * The game calls `trigger('hit_confirmed')`; the engine decides which clip
 * plays, at what volume/pitch, respecting per-event cooldown. Playback
 * itself is delegated to an injected `ClipPlayer`, so the engine runs in
 * Node tests, in this studio, or inside another game.
 *
 * PRESENTATION ONLY: triggering an event can never change damage, hit
 * detection, skill validity, or any combat outcome. The engine has no
 * reference to game state and returns only a playback report.
 */
import { clamp, cooldownAllows, variedPitch } from './audio-math';
import {
  GAME_EVENTS,
  defaultEventAssignment,
  type EventAssignment,
  type GameEventName,
  type MixerChannelName,
} from './types';

export interface PlayRequest {
  clipId: string;
  event: GameEventName;
  volume: number;
  pitch: number;
  channel: Exclude<MixerChannelName, 'master'>;
}

export interface ClipPlayer {
  play(req: PlayRequest): void;
}

export type TriggerResult =
  | { status: 'played'; event: GameEventName; clipId: string; volume: number; pitch: number; channel: PlayRequest['channel'] }
  | { status: 'blocked-cooldown'; event: GameEventName; remainingMs: number }
  | { status: 'no-clips'; event: GameEventName };

export interface EventEngineOptions {
  player: ClipPlayer;
  /** Clock in ms; injectable for deterministic tests. */
  now?: () => number;
  /** Random source in [0,1); injectable for deterministic tests. */
  random?: () => number;
}

export class AudioEventEngine {
  private assignments = new Map<GameEventName, EventAssignment>();
  private lastTriggerMs = new Map<GameEventName, number>();
  private readonly player: ClipPlayer;
  private readonly now: () => number;
  private readonly random: () => number;
  /** Optional observer (UI log, analytics). Receives every trigger result. */
  onTrigger: ((result: TriggerResult) => void) | null = null;

  constructor(options: EventEngineOptions) {
    this.player = options.player;
    this.now = options.now ?? (() => performance.now());
    this.random = options.random ?? Math.random;
    for (const event of GAME_EVENTS) this.assignments.set(event, defaultEventAssignment(event));
  }

  getAssignment(event: GameEventName): EventAssignment {
    return { ...this.assignments.get(event)!, clipIds: [...this.assignments.get(event)!.clipIds] };
  }

  getAllAssignments(): EventAssignment[] {
    return GAME_EVENTS.map((e) => this.getAssignment(e));
  }

  setAssignment(assignment: EventAssignment): void {
    this.assignments.set(assignment.event, {
      ...assignment,
      clipIds: [...assignment.clipIds],
      volume: clamp(assignment.volume, 0, 2),
      pitch: clamp(assignment.pitch, 0.25, 4),
      pitchVariation: clamp(assignment.pitchVariation, 0, 0.5),
      cooldownMs: clamp(assignment.cooldownMs, 0, 60_000),
    });
  }

  assignClip(event: GameEventName, clipId: string): void {
    const a = this.assignments.get(event)!;
    if (!a.clipIds.includes(clipId)) a.clipIds.push(clipId);
  }

  unassignClip(event: GameEventName, clipId: string): void {
    const a = this.assignments.get(event)!;
    a.clipIds = a.clipIds.filter((id) => id !== clipId);
  }

  /** Remove a clip from every event (e.g. clip deleted from library). */
  removeClipEverywhere(clipId: string): void {
    for (const event of GAME_EVENTS) this.unassignClip(event, clipId);
  }

  resetCooldowns(): void {
    this.lastTriggerMs.clear();
  }

  /**
   * Fire a game event. Returns what happened; never throws for missing
   * clips or cooldown — those are normal presentation outcomes.
   */
  trigger(event: GameEventName): TriggerResult {
    const a = this.assignments.get(event)!;
    let result: TriggerResult;
    if (a.clipIds.length === 0) {
      result = { status: 'no-clips', event };
    } else {
      const now = this.now();
      const last = this.lastTriggerMs.get(event) ?? null;
      if (!cooldownAllows(last, now, a.cooldownMs)) {
        result = { status: 'blocked-cooldown', event, remainingMs: a.cooldownMs - (now - (last ?? now)) };
      } else {
        const clipId = a.clipIds[Math.floor(this.random() * a.clipIds.length)] ?? a.clipIds[0]!;
        const pitch = variedPitch(a.pitch, a.pitchVariation, this.random());
        this.lastTriggerMs.set(event, now);
        this.player.play({ clipId, event, volume: a.volume, pitch, channel: a.channel });
        result = { status: 'played', event, clipId, volume: a.volume, pitch, channel: a.channel };
      }
    }
    this.onTrigger?.(result);
    return result;
  }
}
