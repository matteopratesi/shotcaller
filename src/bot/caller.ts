// SPDX-License-Identifier: Apache-2.0
import {
  DRONE_RADIUS,
  PLAYER_SIZE,
  PLAYER_SPEED,
  ROUND_MAP,
  moveDrone,
  squareOverlapsRect,
  type GameState,
  type Vec,
} from '../game';
import type { Grid } from './grid';
import { CORNER_ZONE, OFF_ROUTE_DISTANCE, alongLeg, distanceToLegs, oppositeOf, pathAhead, unitOf } from './legs';
import { heading, progressAt, unblockDirection, type Direction, type Route } from './route';

/** What the caller says. */
export type CallWord = Direction | 'wait' | 'go';

/** How far ahead, in seconds, the caller looks for drones. */
export const DANGER_HORIZON_SECONDS = 2;
const SAMPLE_SECONDS = 0.1;
/** A drone closer than this to the player's future position counts as a danger. */
export const DANGER_DISTANCE = DRONE_RADIUS + PLAYER_SIZE * Math.SQRT1_2 + 39;
/** A drone closer than this to the spot where the player would stand still makes waiting useless. */
const STANDING_DISTANCE = DRONE_RADIUS + PLAYER_SIZE / 2 + 6;
/** A drone that reaches the player's spot within this many seconds makes the caller call an escape. */
export const ESCAPE_HORIZON_SECONDS = 1.2;
/** The escape direction is the one that keeps the player furthest from the drones after walking this long. */
const ESCAPE_WALK_SECONDS = 1;
/** Seconds a direction stays on screen at least. */
export const MIN_WORD_SECONDS = 0.8;
/** Seconds `wait` and `go` stay on screen at least before something else replaces them. */
export const MIN_STATUS_SECONDS = 0.3;
/** A direction does not turn into its opposite within this many seconds, unless the player is stuck. */
export const FLIP_SECONDS = 1.5;
/** The player is stuck when it has not got closer to the core for this long. */
export const STUCK_SECONDS = 0.7;
/** Getting closer by less than this (units of path) does not count as progress. */
const PROGRESS_EPSILON = 2;
/** After a new word the stuck clock waits this long more: the player needs a moment to hear it. */
const WORD_GRACE_SECONDS = 0.3;
/** After a word that frees the player, the caller waits this long more before another one. */
const UNBLOCK_REST_SECONDS = 1.5;
/** A player that has moved further than this from where it last got closer is not pressed against a wall. */
const STUCK_RADIUS = 25;

/** Reaction time assumed before the caller has seen the player react, in seconds. */
export const DEFAULT_LATENCY = 0.25;
const MIN_LATENCY = 0.25;
const MAX_LATENCY = 0.45;
/** The corner zone never grows beyond this, whatever the reaction time. */
const MAX_CORNER_ZONE = 108;

/** What the caller remembers between two steps. */
export interface CallerMemory {
  /** The leg the player is on: the corner zone checked is the end of this leg. */
  readonly legIndex: number;
  /** The direction being said, or null before the first one. */
  readonly word: Direction | null;
  /** Seconds the word has been said. */
  readonly age: number;
  /** A newer direction waiting for its turn; a still newer one replaces it. */
  readonly pending: Direction | null;
  /** True when the pending direction comes from a stuck player: it may reverse the word. */
  readonly pendingUnblocks: boolean;
  /** Smallest path distance to the core seen so far, and for how long it has not got smaller. */
  readonly best: number;
  readonly stuck: number;
  /** Where the player was when it last got closer; it counts as stuck only while it stays near here. */
  readonly anchor: Vec | null;
  /** How long the player takes to start going the way of a new word, in seconds (smoothed). */
  readonly latency: number;
  /** True once the reaction to the current word has been measured (or given up on). */
  readonly measured: boolean;
  /** Where the player was at the previous step, to see how it moves. */
  readonly last: Vec | null;
}

export function createCaller(): CallerMemory {
  return { legIndex: 0, word: null, age: 0, pending: null, pendingUnblocks: false, best: Infinity, stuck: 0, anchor: null, latency: DEFAULT_LATENCY, measured: true, last: null };
}

/** The caller on a new route: starts from its first leg and says that direction. */
export function rerouteCaller(previous: CallerMemory | null, route: Route): CallerMemory {
  const base = previous ?? createCaller();
  const first = route.legs[0]?.dir ?? null;
  return {
    ...base,
    legIndex: 0,
    pending: first !== null && first !== base.word ? first : null,
    pendingUnblocks: false,
    best: Infinity,
    stuck: 0,
    anchor: null,
  };
}

export interface CallerContext {
  /** True when the previous advice was `wait`. */
  readonly waiting: boolean;
  /** True to never say `wait` (the player has waited long enough). */
  readonly suppressWait: boolean;
  /** What the caller remembered at the previous step. */
  readonly caller?: CallerMemory | null;
  /** Seconds since the previous step. */
  readonly dt?: number;
}

export interface Advice {
  readonly word: CallWord;
  /** What the player should press now (the word, unless lining up with the route). */
  readonly move: Direction | null;
  /** True when the player is too far from the legs and the route should be recomputed. */
  readonly offRoute: boolean;
  /** True when the word is an escape: it must be shown at once. */
  readonly escape?: boolean;
  readonly caller: CallerMemory;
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
export function dangerAhead(
  state: GameState,
  points: readonly Vec[],
  horizon: number = DANGER_HORIZON_SECONDS,
  delay = 0,
): boolean {
  let danger = false;
  for (let t = SAMPLE_SECONDS; t <= horizon + delay + 1e-9; t += SAMPLE_SECONDS) {
    const player = pointAlong(points, PLAYER_SPEED * Math.max(0, t - delay));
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

/** True when, following its patrol, a drone reaches the spot where the player stands within `seconds`. */
export function standingDanger(state: GameState, seconds: number = ESCAPE_HORIZON_SECONDS): boolean {
  for (let t = SAMPLE_SECONDS; t <= seconds + 1e-9; t += SAMPLE_SECONDS) {
    for (let i = 0; i < state.drones.length; i++) {
      const drone = state.drones[i];
      if (drone === undefined) continue;
      const future = moveDrone(drone, ROUND_MAP.dronePaths[i] ?? [], t);
      if (Math.hypot(future.x - state.x, future.y - state.y) < STANDING_DISTANCE) return true;
    }
  }
  return false;
}

const ESCAPES: readonly Direction[] = ['left', 'right', 'up', 'down'];

/**
 * Of the four directions free of walls, the one that, walking for a second, keeps the player
 * furthest from the drones (the smallest distance over that second counts). Null when walled in.
 */
export function escapeDirection(state: GameState): Direction | null {
  let best: Direction | null = null;
  let bestScore = -Infinity;
  const half = PLAYER_SIZE / 2;
  for (const dir of ESCAPES) {
    const u = unitOf(dir);
    let x = state.x;
    let y = state.y;
    let free = false;
    let score = Infinity;
    for (let t = SAMPLE_SECONDS; t <= ESCAPE_WALK_SECONDS + 1e-9; t += SAMPLE_SECONDS) {
      const nx = x + u.x * PLAYER_SPEED * SAMPLE_SECONDS;
      const ny = y + u.y * PLAYER_SPEED * SAMPLE_SECONDS;
      const inside = nx >= half && ny >= half && nx <= ROUND_MAP.width - half && ny <= ROUND_MAP.height - half;
      if (inside && !ROUND_MAP.walls.some((wall) => squareOverlapsRect(nx, ny, PLAYER_SIZE, wall))) {
        x = nx;
        y = ny;
        if (t < SAMPLE_SECONDS * 1.5) free = true;
      }
      for (let i = 0; i < state.drones.length; i++) {
        const drone = state.drones[i];
        if (drone === undefined) continue;
        const future = moveDrone(drone, ROUND_MAP.dronePaths[i] ?? [], t);
        score = Math.min(score, Math.hypot(future.x - x, future.y - y));
      }
    }
    if (free && score > bestScore) {
      bestScore = score;
      best = dir;
    }
  }
  return best;
}

/**
 * The advice a coach would give, from the game state and the route alone. Pure: the same
 * inputs always give the same advice. A coach speaks rarely: the direction changes only when
 * the player reaches the zone of a corner, when it has not got closer to the core for a
 * while, or when it is far from the route (the route is then recomputed by the caller of this
 * function). Null when there is nothing to say (route finished).
 */
export function advise(
  state: GameState,
  grid: Grid,
  route: Route,
  context: CallerContext,
): Advice | null {
  const h = heading(grid, route, state.x, state.y);
  if (h === null) return null;
  const dt = context.dt ?? 0;
  const memory = context.caller ?? rerouteCaller(null, route);
  const legs = route.legs;
  const offRoute = distanceToLegs(legs, state.x, state.y) > OFF_ROUTE_DISTANCE;
  const legIndex = Math.min(memory.legIndex, Math.max(0, legs.length - 1));
  const leg = legs[legIndex];
  if (leg === undefined) {
    // A route of a single cell has no legs: fall back to the step direction.
    if (!context.suppressWait && dangerAhead(state, [{ x: state.x, y: state.y }])) {
      return { word: 'wait', move: null, offRoute: false, caller: memory };
    }
    return { word: context.waiting ? 'go' : h.step, move: h.move, offRoute: false, caller: memory };
  }

  let age = memory.age + dt;
  const here: Vec = { x: state.x, y: state.y };
  let { latency, measured } = memory;
  // Only a player who is walking when the word changes tells anything about its reaction time.
  const walking =
    memory.last !== null && dt > 0 && Math.hypot(here.x - memory.last.x, here.y - memory.last.y) / dt >= 0.5 * PLAYER_SPEED;
  if (memory.word !== null && !measured && dt > 0 && memory.last !== null) {
    // How long the player takes to go the way of a word: the corner is called that much earlier.
    const u = unitOf(memory.word);
    const along = (((here.x - memory.last.x) * u.x + (here.y - memory.last.y) * u.y) / dt) / PLAYER_SPEED;
    if (along >= 0.6) {
      if (age > 0.15) latency = Math.min(MAX_LATENCY, Math.max(MIN_LATENCY, 0.6 * latency + 0.4 * age));
      measured = true;
    } else if (age > 1.5) {
      measured = true;
    }
  }
  if (standingDanger(state)) {
    // Standing still is not enough: call the way out. No minimum time, no ban on reversing.
    const out = escapeDirection(state);
    if (out !== null) {
      return {
        word: out,
        move: out,
        offRoute,
        escape: true,
        caller: { ...memory, word: null, pending: leg.dir, pendingUnblocks: false, age: 0, best: Infinity, stuck: 0, anchor: null, latency, measured: true, last: here },
      };
    }
  }
  if (!context.suppressWait && dangerAhead(state, pathAhead(legs, legIndex, state.x, state.y), DANGER_HORIZON_SECONDS + latency - DEFAULT_LATENCY, context.waiting ? latency : 0)) {
    // Standing still is not walking away: the stuck clock starts again afterwards.
    return { word: 'wait', move: null, offRoute, caller: { ...memory, age, best: Infinity, stuck: 0, anchor: null, latency, measured, last: here } };
  }

  let { best, stuck, pending, pendingUnblocks, word, anchor } = memory;
  let index = legIndex;
  const progress = progressAt(grid, route, state.x, state.y);
  if (progress < best - PROGRESS_EPSILON || !Number.isFinite(best)) {
    best = progress;
    stuck = 0;
    anchor = here;
  } else if (anchor !== null && Math.hypot(here.x - anchor.x, here.y - anchor.y) > STUCK_RADIUS) {
    // Walking, only not towards the core (a corner overshot, say): not pressed against anything.
    stuck = 0;
    anchor = here;
  } else {
    stuck += dt;
  }

  // (a) The corner zone: say the direction of the leg after.
  const next = legs[index + 1];
  if (next !== undefined && alongLeg(leg, state.x, state.y) >= leg.length - Math.min(Math.max(CORNER_ZONE, latency * PLAYER_SPEED), MAX_CORNER_ZONE, leg.length / 2)) {
    index += 1;
    pending = next.dir;
    pendingUnblocks = false;
  }
  // (b) Stuck: say the direction that frees the player.
  if (stuck >= STUCK_SECONDS) {
    const free = unblockDirection(grid, route, state.x, state.y, [
      ...(legs[index + 1] === undefined ? [] : [legs[index + 1]?.dir ?? 'left']),
      ...(legs[index] === undefined ? [] : [legs[index]?.dir ?? 'left']),
    ]);
    if (free !== null) {
      pending = free;
      pendingUnblocks = true;
    }
    stuck = free === null ? 0 : -UNBLOCK_REST_SECONDS;
    best = progress;
  }

  // A direction waits for its turn; a newer one takes its place and the old one is never said.
  if (pending !== null) {
    if (pending === word) {
      pending = null;
    } else if (word === null) {
      word = pending;
      age = 0;
      measured = !walking;
      pending = null;
      best = progress;
      stuck = -WORD_GRACE_SECONDS;
      anchor = here;
    } else {
      const reverses = pending === oppositeOf(word);
      if (age >= MIN_WORD_SECONDS && (!reverses || age >= FLIP_SECONDS || pendingUnblocks)) {
        word = pending;
        age = 0;
        measured = !walking;
        pending = null;
        // The player needs a moment to hear the new word: the stuck clock starts again.
        best = progress;
        stuck = -WORD_GRACE_SECONDS;
        anchor = here;
      }
    }
    if (pending === null) pendingUnblocks = false;
  }

  const caller: CallerMemory = { legIndex: index, word, age, pending, pendingUnblocks, best, stuck, anchor, latency, measured, last: here };
  if (context.waiting) return { word: 'go', move: h.move, offRoute, caller };
  return { word: word ?? h.step, move: h.move, offRoute, caller };
}

export interface WordHold {
  /** The word on screen. */
  readonly word: CallWord | null;
  /** Seconds the word has been on screen. */
  readonly age: number;
}

export const EMPTY_HOLD: WordHold = { word: null, age: 0 };

/**
 * What is shown: `wait` at once (it is a danger), any other word after the one on screen has
 * had its minimum time. An escape (`urgent`) is shown at once, like `wait`. There is no queue: the caller says its newest word at every step, so a
 * word that has been replaced by a newer one never shows up late.
 */
export function holdWord(hold: WordHold, said: CallWord | null, dt: number, urgent = false): WordHold {
  if (hold.word === null) return said === null ? hold : { word: said, age: 0 };
  const age = hold.age + dt;
  if (said === null || said === hold.word) return { word: hold.word, age };
  if (said === 'wait' || urgent) return { word: said, age: 0 };
  const minimum = hold.word === 'wait' || hold.word === 'go' ? MIN_STATUS_SECONDS : MIN_WORD_SECONDS;
  return age >= minimum ? { word: said, age: 0 } : { word: hold.word, age };
}
