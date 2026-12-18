// SPDX-License-Identifier: Apache-2.0
import {
  DRONE_RADIUS,
  PLAYER_SIZE,
  PLAYER_SPEED,
  ROUND_MAP,
  moveDrone,
  type GameState,
  type Vec,
} from '../game';
import { cellCenter, type Grid } from './grid';
import { heading, type Direction, type Route } from './route';

/** What the caller says. */
export type CallWord = Direction | 'wait' | 'go';

/** How far ahead, in seconds, the caller looks for drones. */
export const DANGER_HORIZON_SECONDS = 1;
const SAMPLE_SECONDS = 0.1;
/** A drone closer than this to the player's future position counts as a danger. */
export const DANGER_DISTANCE = DRONE_RADIUS + PLAYER_SIZE * Math.SQRT1_2 + 24;
/** A drone closer than this to the spot where the player would stand still makes waiting useless. */
const STANDING_DISTANCE = DRONE_RADIUS + PLAYER_SIZE / 2 + 6;
/** Seconds a word stays on screen at least. */
export const MIN_WORD_SECONDS = 0.5;

export interface CallerContext {
  /** True when the previous advice was `wait`. */
  readonly waiting: boolean;
  /** True to never say `wait` (the player has waited long enough). */
  readonly suppressWait: boolean;
}

export interface Advice {
  readonly word: CallWord;
  /** What the player should press now (the word, unless lining up with the route). */
  readonly move: Direction | null;
}

/** Point at `distance` along a polyline (its end when the distance is longer). */
function pointAlong(points: readonly Vec[], distance: number): Vec {
  let remaining = distance;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a === undefined || b === undefined) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (remaining <= length && length > 0) {
      return { x: a.x + ((b.x - a.x) * remaining) / length, y: a.y + ((b.y - a.y) * remaining) / length };
    }
    remaining -= length;
  }
  return points[points.length - 1] ?? { x: 0, y: 0 };
}

/**
 * True when, following its patrol, a drone gets close to the stretch of route the player
 * is about to cover in the next second, and waiting in place would be safe.
 */
export function dangerAhead(state: GameState, grid: Grid, route: Route, fromIndex: number): boolean {
  const points: Vec[] = [{ x: state.x, y: state.y }];
  for (const cell of route.cells.slice(fromIndex)) points.push(cellCenter(grid, cell));
  let danger = false;
  for (let t = SAMPLE_SECONDS; t <= DANGER_HORIZON_SECONDS + 1e-9; t += SAMPLE_SECONDS) {
    const player = pointAlong(points, PLAYER_SPEED * t);
    for (let i = 0; i < state.drones.length; i++) {
      const drone = state.drones[i];
      if (drone === undefined) continue;
      const future = moveDrone(drone, ROUND_MAP.dronePaths[i] ?? [], t);
      if (Math.hypot(future.x - state.x, future.y - state.y) < STANDING_DISTANCE) return false;
      if (Math.hypot(future.x - player.x, future.y - player.y) < DANGER_DISTANCE) danger = true;
    }
  }
  return danger;
}

/**
 * The advice a coach would give, from the game state and the route alone. Pure: the same
 * inputs always give the same advice. Null when there is nothing to say (route finished).
 */
export function advise(
  state: GameState,
  grid: Grid,
  route: Route,
  context: CallerContext,
): Advice | null {
  const h = heading(grid, route, state.x, state.y);
  if (h === null) return null;
  if (!context.suppressWait && dangerAhead(state, grid, route, h.index)) {
    return { word: 'wait', move: null };
  }
  return { word: context.waiting ? 'go' : h.step, move: h.move };
}

export interface WordHold {
  /** The word on screen. */
  readonly word: CallWord | null;
  /** Seconds the word has been on screen. */
  readonly age: number;
  /** Words said meanwhile, waiting their turn (at most 2, oldest dropped). */
  readonly queue: readonly CallWord[];
}

export const EMPTY_HOLD: WordHold = { word: null, age: 0, queue: [] };

/** Keeps each word on screen for at least `MIN_WORD_SECONDS`; every new word gets its turn. */
export function holdWord(hold: WordHold, said: CallWord | null, dt: number): WordHold {
  if (hold.word === null) {
    return said === null ? hold : { word: said, age: 0, queue: [] };
  }
  const age = hold.age + dt;
  let queue = hold.queue;
  if (said !== null && said !== hold.word && queue[queue.length - 1] !== said) {
    queue = [...queue, said].slice(-2);
  }
  const next = queue[0];
  if (next !== undefined && age >= MIN_WORD_SECONDS) {
    return { word: next, age: 0, queue: queue.slice(1) };
  }
  return { word: hold.word, age, queue };
}
