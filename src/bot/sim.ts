// SPDX-License-Identifier: Apache-2.0
import {
  DRONE_RADIUS,
  LEVELS,
  PLAYER_SIZE,
  PLAYER_SPEED,
  distanceToRect,
  squareOverlapsRect,
  type GameMap,
  type GameState,
  type Vec,
} from '../game';
import { unitOf, type Leg } from './legs';
import type { Direction } from './route';

/** Seconds per simulation step. */
export const SIM_STEP = 0.05;
/** Seconds a player waits at a wall, after reaching it, before turning. */
export const WALL_LATE = 0.12;
/** Seconds per step of the game: a touch between two samples is looked for at these. */
const GAME_STEP = 1 / 60;

/** Where each drone is at any instant ahead, worked out from its patrol and not step by step. */
export interface DroneTimeline {
  readonly count: number;
  /** Position of drone `i` in `t` seconds (the same as what `step` of the game gives). */
  at(i: number, t: number): Vec;
}

interface Patrol {
  /** Distance from the drone to the point it is heading to. */
  readonly lead: number;
  /** Length of a whole lap. */
  readonly lap: number;
  /** Distance, along the path from the point the drone heads to, of each following point. */
  readonly cumulative: readonly number[];
}

function patrolOf(path: readonly Vec[], drone: { x: number; y: number; target: number }): Patrol | null {
  const goal = path[drone.target];
  if (goal === undefined) return null;
  const cumulative = [0];
  for (let k = 0; k < path.length; k++) {
    const a = path[(drone.target + k) % path.length];
    const b = path[(drone.target + k + 1) % path.length];
    if (a === undefined || b === undefined) return null;
    cumulative.push((cumulative[k] ?? 0) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const lap = cumulative[path.length] ?? 0;
  if (lap <= 0) return null;
  return { lead: Math.hypot(goal.x - drone.x, goal.y - drone.y), lap, cumulative };
}

export function droneTimeline(state: GameState): DroneTimeline {
  const patrols: (Patrol | null | undefined)[] = [];
  const speed = LEVELS[state.level].droneSpeed;
  return {
    count: state.drones.length,
    at(i: number, t: number): Vec {
      const drone = state.drones[i];
      const path = state.map.dronePaths[i];
      if (drone === undefined) return { x: -1e6, y: -1e6 };
      if (path === undefined) return drone;
      let patrol = patrols[i];
      if (patrol === undefined) {
        patrol = patrolOf(path, drone);
        patrols[i] = patrol;
      }
      if (patrol === null) return drone;
      const goal = path[drone.target] ?? drone;
      const travelled = speed * t;
      if (travelled <= patrol.lead) {
        const f = patrol.lead === 0 ? 0 : travelled / patrol.lead;
        return { x: drone.x + (goal.x - drone.x) * f, y: drone.y + (goal.y - drone.y) * f };
      }
      const along = (travelled - patrol.lead) % patrol.lap;
      let k = 0;
      while (k + 1 < path.length && (patrol.cumulative[k + 1] ?? Infinity) <= along) k++;
      const a = path[(drone.target + k) % path.length] ?? goal;
      const b = path[(drone.target + k + 1) % path.length] ?? goal;
      const from = patrol.cumulative[k] ?? 0;
      const length = (patrol.cumulative[k + 1] ?? 0) - from;
      const f = length === 0 ? 0 : (along - from) / length;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    },
  };
}

/** What the simulated player does for a while. */
export type Act =
  /** Keeps pressing a direction (or nothing, when null) for `seconds`. */
  | { readonly kind: 'hold'; readonly dir: Direction | null; readonly seconds: number }
  /** Follows the legs for `seconds`, turning `shift` seconds late (early when negative). */
  | { readonly kind: 'follow'; readonly seconds: number; readonly shift: number };

export function holdAct(dir: Direction | null, seconds: number): Act {
  return { kind: 'hold', dir, seconds };
}

export function followAct(seconds: number, shift = 0): Act {
  return { kind: 'follow', seconds, shift };
}

export interface SimContext {
  /** The legs of the route. */
  readonly legs: readonly Leg[];
  /** The leg the player is on when the simulation starts. */
  readonly index: number;
  /** Seconds the first turn comes later still: the word of the turn cannot be on screen yet. */
  readonly firstTurnLate?: number;
}

export interface SimResult {
  /** Seconds until a drone first comes closer than the margin (Infinity when never). */
  readonly hitAt: number;
  /** Smallest distance between the player square and a drone circle (negative when they touch). */
  readonly minGap: number;
  /** Where the player ends up. */
  readonly end: Vec;
}

/** Distance between the player square centered at `p` and the circle of a drone. */
export function gapTo(p: Vec, drone: Vec): number {
  const half = PLAYER_SIZE / 2;
  return distanceToRect(drone.x, drone.y, { x: p.x - half, y: p.y - half, w: PLAYER_SIZE, h: PLAYER_SIZE }) - DRONE_RADIUS;
}

/** Distance the player has covered along the axis of a leg, counted from the start of the leg. */
export function axisTravel(leg: Leg, p: Vec): number {
  const u = unitOf(leg.dir);
  return (p.x - leg.from.x) * u.x + (p.y - leg.from.y) * u.y;
}

/** Moves the square along one axis, stopping at the map edge and at the walls like the game does. */
function move(map: GameMap, p: Vec, dir: Direction, distance: number): Vec {
  const half = PLAYER_SIZE / 2;
  const u = unitOf(dir);
  let x = p.x + u.x * distance;
  let y = p.y + u.y * distance;
  x = Math.min(map.width - half, Math.max(half, x));
  y = Math.min(map.height - half, Math.max(half, y));
  for (const wall of map.walls) {
    if (!squareOverlapsRect(x, y, PLAYER_SIZE, wall)) continue;
    if (u.x > 0) x = wall.x - half;
    else if (u.x < 0) x = wall.x + wall.w + half;
    else if (u.y > 0) y = wall.y - half;
    else y = wall.y + wall.h + half;
  }
  return { x, y };
}

/** Where the player is after pressing `dir` for `seconds` (stopped by the walls like in the game). */
export function walk(map: GameMap, start: Vec, dir: Direction, seconds: number): Vec {
  let p = start;
  for (let left = seconds; left > 1e-9; left -= SIM_STEP) p = move(map, p, dir, PLAYER_SPEED * Math.min(SIM_STEP, left));
  return p;
}

/** The legs being followed: which one, and for how long the player has been held at its wall. */
interface Follow {
  index: number;
  blocked: number;
}

/** The leg whose turn is late, and by how long. */
interface Late {
  readonly index: number;
  readonly seconds: number;
}

/** Direction pressed while following, after turning whatever legs are due. */
function followDirection(follow: Follow, legs: readonly Leg[], p: Vec, shift: number, first: Late): Direction | null {
  for (;;) {
    const leg = legs[follow.index];
    if (leg === undefined) return null;
    if (legs[follow.index + 1] === undefined) return leg.dir;
    const travel = axisTravel(leg, p);
    const due =
      leg.overrun === undefined
        ? travel >= leg.length + (shift + (follow.index === first.index ? first.seconds : 0)) * PLAYER_SPEED
        : follow.blocked >= WALL_LATE || travel >= leg.length + leg.overrun + 30;
    if (!due) return leg.dir;
    follow.index += 1;
    follow.blocked = 0;
  }
}

/**
 * Plays the player forward in steps of `SIM_STEP`, against the drones of `timeline`. The first
 * moment a drone gets closer than `margin` gives `hitAt`; what happens before `immune` seconds
 * does not count (the player cannot be hit).
 */
export function simulate(
  map: GameMap,
  speed: number,
  start: Vec,
  acts: readonly Act[],
  context: SimContext,
  timeline: DroneTimeline,
  margin: number,
  immune = 0,
): SimResult {
  let p = start;
  let time = 0;
  let hitAt = Infinity;
  let minGap = Infinity;
  const follow: Follow = { index: context.index, blocked: 0 };
  const late: Late = { index: context.index, seconds: context.firstTurnLate ?? 0 };
  let gaps: number[] = [];
  /** Looks at the sample, and at the game steps since the previous one, where a touch could hide. */
  const look = (from: Vec | null, since: number, dir: Direction | null): void => {
    const counted = time >= immune - 1e-9;
    const dt = time - since;
    const reach = (PLAYER_SPEED + speed) * dt;
    const now: number[] = [];
    for (let i = 0; i < timeline.count; i++) {
      const gap = gapTo(p, timeline.at(i, time));
      now.push(gap);
      if (!counted) continue;
      const before = gaps[i];
      if (from !== null && before !== undefined && dt > GAME_STEP + 1e-9 && Math.min(before, gap) < Math.max(margin, minGap) + reach) {
        for (let t = since + GAME_STEP; t < time - 1e-9; t += GAME_STEP) {
          if (t < immune - 1e-9) continue;
          const where = dir === null ? from : walk(map, from, dir, t - since);
          const between = gapTo(where, timeline.at(i, t));
          if (between < minGap) minGap = between;
          if (between < margin && t < hitAt) hitAt = t;
        }
      }
      if (gap < minGap) minGap = gap;
      if (gap < margin && hitAt === Infinity) hitAt = time;
    }
    gaps = now;
  };
  look(null, 0, null);
  for (const act of acts) {
    let left = act.seconds;
    while (left > 1e-9) {
      const dt = Math.min(SIM_STEP, left);
      const before = p;
      const since = time;
      const dir = act.kind === 'hold' ? act.dir : followDirection(follow, context.legs, p, act.shift, late);
      if (dir !== null) {
        const next = move(map, p, dir, PLAYER_SPEED * dt);
        const moved = Math.abs(next.x - p.x) + Math.abs(next.y - p.y);
        const blocked = dt * (1 - Math.min(1, moved / (PLAYER_SPEED * dt)));
        follow.blocked = act.kind === 'follow' && blocked > 1e-9 ? follow.blocked + blocked : 0;
        p = next;
      }
      time += dt;
      left -= dt;
      look(before, since, dir);
    }
  }
  return { hitAt, minGap, end: p };
}
