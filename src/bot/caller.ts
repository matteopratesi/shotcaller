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
import type { Grid } from './grid';
import { canReachEnd, correction, oppositeOf, pathAhead, trackLegs, unitOf } from './legs';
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
  /** The leg the player was on at the previous step. */
  readonly legIndex?: number;
  /** The last direction said, to keep the caller from flipping to the opposite one. */
  readonly said?: Said | null;
  /** How the player is moving now, in units per second. */
  readonly velocity?: Vec;
}

/** The caller judges the line of sight from where the player will be this soon, as a coach does. */
export const LOOKAHEAD_SECONDS = 0.3;

/** The last direction word and the leg it came from. */
export interface Said {
  readonly dir: Direction;
  /** Seconds since the caller started saying this direction. */
  readonly age: number;
  /** End of the leg the word was said for. */
  readonly end: Vec;
}

/** A direction is not reversed within this many seconds, unless the player is past the end of the leg. */
export const FLIP_SECONDS = 1;

export interface Advice {
  readonly word: CallWord;
  /** What the player should press now (the word, unless lining up with the route). */
  readonly move: Direction | null;
  /** The leg the player is on now. */
  readonly legIndex: number;
  /** True when the player is too far from the legs and the route should be recomputed. */
  readonly offRoute: boolean;
  /** End of the leg the word was said for. */
  readonly end: Vec | null;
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
 * True when, following its patrol, a drone gets close to the stretch the player is about to
 * cover in the next second (`points`: the player, then the corners of the legs), and waiting
 * in place would be safe.
 */
export function dangerAhead(state: GameState, points: readonly Vec[]): boolean {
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
  const track = trackLegs(route.legs, context.legIndex ?? 0, state.x, state.y);
  const leg = track === null ? undefined : route.legs[track.index];
  if (track === null || leg === undefined) {
    // A route of a single cell has no legs: fall back to the step direction.
    if (!context.suppressWait && dangerAhead(state, [{ x: state.x, y: state.y }])) {
      return { word: 'wait', move: null, legIndex: 0, offRoute: false, end: null };
    }
    return { word: context.waiting ? 'go' : h.step, move: h.move, legIndex: 0, offRoute: false, end: null };
  }

  if (!context.suppressWait && dangerAhead(state, pathAhead(route.legs, track.index, state.x, state.y))) {
    return { word: 'wait', move: null, legIndex: track.index, offRoute: track.offRoute, end: leg.to };
  }
  if (context.waiting) {
    return { word: 'go', move: h.move, legIndex: track.index, offRoute: track.offRoute, end: leg.to };
  }

  let dir: Direction = leg.dir;
  const v = context.velocity ?? { x: 0, y: 0 };
  const ahead = { x: state.x + v.x * LOOKAHEAD_SECONDS, y: state.y + v.y * LOOKAHEAD_SECONDS };
  const aheadAlong = track.along + (ahead.x - state.x) * unitOf(leg.dir).x + (ahead.y - state.y) * unitOf(leg.dir).y;
  if (track.offRoute || !canReachEnd(leg, aheadAlong, ahead.x, ahead.y)) {
    dir = correction(leg, state.x, state.y);
    // The leg line is right here: no sideways correction to say.
    if (Math.abs(track.lateral) < 1) dir = leg.dir;
  }
  const said = context.said ?? null;
  if (said !== null && dir === oppositeOf(said.dir) && said.age < FLIP_SECONDS) {
    const u = unitOf(said.dir);
    const pastEnd = (state.x - said.end.x) * u.x + (state.y - said.end.y) * u.y > 0;
    if (!pastEnd) dir = said.dir;
  }
  return { word: dir, move: h.move, legIndex: track.index, offRoute: track.offRoute, end: leg.to };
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
