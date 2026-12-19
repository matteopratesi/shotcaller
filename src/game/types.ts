// SPDX-License-Identifier: Apache-2.0
import type { LevelId } from './levels';
import type { GameMap } from './maps';

/** Abstract movement intent, independent of any input device. */
export interface InputState {
  readonly left: boolean;
  readonly right: boolean;
  readonly up: boolean;
  readonly down: boolean;
}

/** `naming` follows `end` when the finished game earned a place on the leaderboard. */
export type Phase = 'title' | 'select' | 'playing' | 'end' | 'naming';

export interface Drone {
  readonly x: number;
  readonly y: number;
  /** Index of the path point the drone is heading to. */
  readonly target: number;
}

export interface GameState {
  readonly phase: Phase;
  readonly level: LevelId;
  /** Unsigned 32-bit integer the map is built from. */
  readonly seed: number;
  /** Always `mapFor(level, seed)`, except in states made with `startRoundOn`. */
  readonly map: GameMap;
  /** Player center. */
  readonly x: number;
  readonly y: number;
  /** One flag per core of the map: true once collected. */
  readonly cores: readonly boolean[];
  readonly drones: readonly Drone[];
  /** Seconds left in the round; never below 0. */
  readonly timeLeft: number;
  /** Hits taken from drones. */
  readonly hits: number;
  /** Seconds of invulnerability left. */
  readonly invulnerableLeft: number;
  readonly score: number;
  /** Seconds spent in the current phase. */
  readonly phaseTime: number;
  /** True once all arrow keys have been released since the current screen began. */
  readonly released: boolean;
}

export const NO_INPUT: InputState = { left: false, right: false, up: false, down: false };
