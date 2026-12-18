// SPDX-License-Identifier: Apache-2.0
import type { GameState, Vec } from '../game';
import { SILENCE_TIMEOUT_MS, type SyncMessage } from './protocol';

/** Seconds of the player's path kept for the trail. */
export const TRAIL_SECONDS = 3;

export interface CoachView {
  readonly status: 'waiting' | 'live';
  /** Last received state; null while waiting. */
  readonly state: GameState | null;
  /** Recent player positions, oldest first; empty while waiting. */
  readonly trail: readonly Vec[];
}

export interface CoachTracker {
  /** Feeds a validated message received at `now` (milliseconds, any monotonic clock). */
  handle(message: SyncMessage, now: number): void;
  /** What the coach should show at `now`. */
  view(now: number): CoachView;
}

interface TrailPoint {
  readonly x: number;
  readonly y: number;
  readonly at: number;
}

const WAITING: CoachView = { status: 'waiting', state: null, trail: [] };

/**
 * Coach-side logic, free of DOM and timers. Follows the first player window it hears,
 * and switches only when that one has been silent for the timeout.
 */
export function createCoachTracker(timeoutMs: number = SILENCE_TIMEOUT_MS): CoachTracker {
  let followed: string | null = null;
  let lastSeq = -1;
  let lastHeard = 0;
  let state: GameState | null = null;
  let trail: TrailPoint[] = [];

  const silent = (now: number): boolean => followed === null || now - lastHeard >= timeoutMs;

  return {
    handle: (message, now) => {
      if (message.type !== 'snapshot') return;
      if (silent(now) && message.sender !== followed) {
        followed = message.sender;
        lastSeq = -1;
        trail = [];
        state = null;
      }
      if (message.sender !== followed) return;
      if (message.seq <= lastSeq && now - lastHeard < timeoutMs) return;
      lastSeq = message.seq;
      lastHeard = now;
      state = message.state;
      if (state.phase === 'playing') {
        trail.push({ x: state.x, y: state.y, at: now });
        trail = trail.filter((p) => now - p.at <= TRAIL_SECONDS * 1000);
      } else {
        trail = [];
      }
    },
    view: (now) => {
      if (state === null || silent(now)) return WAITING;
      const recent = trail.filter((p) => now - p.at <= TRAIL_SECONDS * 1000);
      return { status: 'live', state, trail: recent.map((p) => ({ x: p.x, y: p.y })) };
    },
  };
}
