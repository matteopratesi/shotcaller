// SPDX-License-Identifier: Apache-2.0
import { ROUND_SECONDS } from './config';
import { ROUND_MAP } from './maps';
import type { GameState } from './types';

function freshRound(phase: GameState['phase']): GameState {
  return {
    phase,
    x: ROUND_MAP.playerStart.x,
    y: ROUND_MAP.playerStart.y,
    cores: ROUND_MAP.cores.map(() => false),
    drones: ROUND_MAP.dronePaths.map((path) => {
      const first = path[0];
      if (first === undefined) throw new Error('Empty drone path');
      return { x: first.x, y: first.y, target: 1 % path.length };
    }),
    timeLeft: ROUND_SECONDS,
    hits: 0,
    invulnerableLeft: 0,
    score: 0,
    phaseTime: 0,
    released: false,
  };
}

/** Initial state: the title screen. */
export function createState(): GameState {
  return freshRound('title');
}

/** Starts a new round, discarding everything from the previous one. */
export function startRound(): GameState {
  return freshRound('playing');
}

/** Moves a finished round to the naming screen, keeping its results. It never leaves by itself. */
export function enterNaming(state: GameState): GameState {
  return { ...state, phase: 'naming', phaseTime: 0, released: false };
}

export function coresTaken(state: GameState): number {
  return state.cores.filter(Boolean).length;
}
