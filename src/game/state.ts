// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_LEVEL, LEVELS } from './levels';
import type { LevelId } from './levels';
import { mapFor } from './mapgen';
import type { GameMap } from './maps';
import type { GameState } from './types';

function freshRound(phase: GameState['phase'], level: LevelId, seed: number, map: GameMap): GameState {
  return {
    phase,
    level,
    seed,
    map,
    x: map.playerStart.x,
    y: map.playerStart.y,
    cores: map.cores.map(() => false),
    drones: map.dronePaths.map((path) => {
      const first = path[0];
      if (first === undefined) throw new Error('Empty drone path');
      return { x: first.x, y: first.y, target: 1 % path.length };
    }),
    timeLeft: LEVELS[level].roundSeconds,
    hits: 0,
    invulnerableLeft: 0,
    score: 0,
    phaseTime: 0,
    released: false,
  };
}

/** Initial state: the title screen. */
export function createState(seed: number = 1, level: LevelId = DEFAULT_LEVEL): GameState {
  return freshRound('title', level, seed, mapFor(level, seed));
}

/** Starts a new round on the map of a level and seed, discarding everything from the previous one. */
export function startRound(level: LevelId, seed: number): GameState {
  return freshRound('playing', level, seed, mapFor(level, seed));
}

/** Starts a new round on a given map, with seed 0. */
export function startRoundOn(map: GameMap, level: LevelId = 'normal'): GameState {
  return freshRound('playing', level, 0, map);
}

/** Moves a finished round to the naming screen, keeping its results. It never leaves by itself. */
export function enterNaming(state: GameState): GameState {
  return { ...state, phase: 'naming', phaseTime: 0, released: false };
}

export function coresTaken(state: GameState): number {
  return state.cores.filter(Boolean).length;
}
