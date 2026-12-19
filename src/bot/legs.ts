// SPDX-License-Identifier: Apache-2.0
import { PLAYER_SIZE, ROUND_MAP, squareOverlapsRect, type GameMap, type Vec } from '../game';
import { cellCenter, cellIndexAt, type Grid } from './grid';
import type { Direction } from './route';

/** A leg shorter than this has no word of its own: it is joined to a neighbor when it can be. */
export const MIN_LEG = 80;
/** The word changes when the player gets this close to the end of a leg, or passes it. */
export const CORNER_ZONE = 60;
/** The player is off the route when it is further than this from the legs. */
export const OFF_ROUTE_DISTANCE = 100;
/** Extra room kept around the player square when a leg is checked against the walls. */
const LEG_MARGIN = 8;
const SAMPLE_STEP = 2;

/** A straight stretch of the route, along one axis. */
export interface Leg {
  readonly from: Vec;
  readonly to: Vec;
  readonly dir: Direction;
  readonly length: number;
  /** Distance from the end of the leg to the wall it ends against, when the turn is made by the wall. */
  readonly overrun?: number;
}

const UNIT: Readonly<Record<Direction, Vec>> = {
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
};

export function unitOf(dir: Direction): Vec {
  return UNIT[dir];
}

export function oppositeOf(dir: Direction): Direction {
  return dir === 'left' ? 'right' : dir === 'right' ? 'left' : dir === 'up' ? 'down' : 'up';
}

/** True when a player square centered at (x, y) stays inside the map and off the walls. */
function squareFree(map: GameMap, x: number, y: number, margin: number): boolean {
  const size = PLAYER_SIZE + margin;
  const half = PLAYER_SIZE / 2;
  if (x < half || x > map.width - half || y < half || y > map.height - half) return false;
  return !map.walls.some((wall) => squareOverlapsRect(x, y, size, wall));
}

/** True when the player square can slide straight from `a` to `b` without touching a wall. */
export function segmentClear(a: Vec, b: Vec, map: GameMap = ROUND_MAP, margin: number = LEG_MARGIN): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(length / SAMPLE_STEP));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (!squareFree(map, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, margin)) return false;
  }
  return true;
}

function directionOf(a: Vec, b: Vec): Direction | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) > 1e-9 && Math.abs(dy) < 1e-9) return dx > 0 ? 'right' : 'left';
  if (Math.abs(dy) > 1e-9 && Math.abs(dx) < 1e-9) return dy > 0 ? 'down' : 'up';
  return null;
}

/** Drops repeated points and the middle point of three on one straight line going the same way. */
function tidy(points: Vec[]): Vec[] {
  const out: Vec[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last !== undefined && Math.abs(last.x - p.x) < 1e-9 && Math.abs(last.y - p.y) < 1e-9) continue;
    const before = out[out.length - 2];
    if (last !== undefined && before !== undefined) {
      const d1 = directionOf(before, last);
      const d2 = directionOf(last, p);
      if (d1 !== null && d1 === d2) out.pop();
    }
    out.push(p);
  }
  return out;
}

function shortLegs(points: readonly Vec[]): number {
  let n = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a !== undefined && b !== undefined && Math.hypot(b.x - a.x, b.y - a.y) < MIN_LEG) n++;
  }
  return n;
}

/**
 * Straightens the staircases of the cell route. Three legs where the first and the last go the
 * same way can swap the order of the two corners, so the straight pieces join the neighbors;
 * the swap is kept when the player square (with a margin) still passes and it leaves fewer
 * short legs, or as many but fewer legs.
 */
function squareCorners(points: Vec[], map: GameMap): Vec[] {
  let current = tidy(points);
  let improved = true;
  while (improved) {
    improved = false;
    const shortNow = shortLegs(current);
    const countNow = current.length;
    for (let i = 0; i + 3 < current.length; i++) {
      const p0 = current[i];
      const p1 = current[i + 1];
      const p2 = current[i + 2];
      const p3 = current[i + 3];
      if (p0 === undefined || p1 === undefined || p2 === undefined || p3 === undefined) continue;
      const dx = directionOf(p0, p1);
      const dz = directionOf(p2, p3);
      if (dx === null || dx !== dz) continue;
      const horizontal = dx === 'left' || dx === 'right';
      const corner: Vec = horizontal ? { x: p0.x, y: p3.y } : { x: p3.x, y: p0.y };
      if (!segmentClear(p0, corner, map) || !segmentClear(corner, p3, map)) continue;
      const candidate = tidy([...current.slice(0, i + 1), corner, ...current.slice(i + 3)]);
      const short = shortLegs(candidate);
      if (short < shortNow || (short === shortNow && candidate.length < countNow)) {
        current = candidate;
        improved = true;
        break;
      }
    }
  }
  return current;
}

/** Longest sideways drift, in units, of a straight leg from the direction of its word. */
export const MAX_SKEW = 50;
/** The last leg ends on a core, a small target: it drifts at most this much. */
export const MAX_FINAL_SKEW = 20;
/** The same drift as a share of the leg length. */
const SKEW_RATIO = 0.3;

/** The word of a straight segment: the axis it mostly goes along. */
function wordOf(a: Vec, b: Vec): Direction {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'down' : 'up';
}

function skewOf(a: Vec, b: Vec): number {
  return Math.min(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
}

function skewOk(a: Vec, b: Vec, limit: number): boolean {
  const major = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return skewOf(a, b) <= Math.min(limit, SKEW_RATIO * major + 1e-9);
}

/** True when every sample of the straight line between two points falls in a free cell. */
function cellsFree(grid: Grid, a: Vec, b: Vec): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(length / 4));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const cell = cellIndexAt(grid, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    if (cell < 0 || grid.free[cell] !== 1) return false;
  }
  return true;
}

function lengthOf(a: Vec, b: Vec): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Turns a route of adjacent cells into long straight legs, as few as the walls allow: from each
 * point the leg is stretched as far as the player square (with a margin) goes through without
 * touching a wall, and its drift from the axis of its word stays small. A leg shorter than
 * `MIN_LEG` is then joined to a neighbor when the joined leg is still straight and clear.
 */
export function buildLegs(grid: Grid, cells: readonly number[], map: GameMap = ROUND_MAP): Leg[] {
  const centers = squareCorners(cells.map((cell) => cellCenter(grid, cell)), map);
  const points: Vec[] = [];
  let i = 0;
  const first = centers[0];
  if (first === undefined) return [];
  points.push(first);
  while (i < centers.length - 1) {
    const from = centers[i];
    if (from === undefined) break;
    let reach = i + 1;
    for (let j = i + 2; j < centers.length; j++) {
      const to = centers[j];
      const limit = j === centers.length - 1 ? MAX_FINAL_SKEW : MAX_SKEW;
      if (to === undefined || !skewOk(from, to, limit) || !cellsFree(grid, from, to)) break;
      reach = j;
    }
    let best = i + 1;
    for (let j = reach; j > i + 1; j--) {
      const to = centers[j];
      if (to !== undefined && segmentClear(from, to, map)) {
        best = j;
        break;
      }
    }
    const target = centers[best];
    if (target === undefined) break;
    points.push(target);
    i = best;
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (let k = 0; k + 1 < points.length; k++) {
      const a = points[k];
      const b = points[k + 1];
      if (a === undefined || b === undefined || lengthOf(a, b) >= MIN_LEG) continue;
      const before = points[k - 1];
      const after = points[k + 2];
      // Joined with the leg before (drop the start of this one), or with the leg after (drop its end).
      const lastPoint = points[points.length - 1];
      const beforeLimit = b === lastPoint ? MAX_FINAL_SKEW : MAX_SKEW + 10;
      const afterLimit = after === lastPoint ? MAX_FINAL_SKEW : MAX_SKEW + 10;
      if (before !== undefined && skewOk(before, b, beforeLimit) && segmentClear(before, b, map)) {
        points.splice(k, 1);
        changed = true;
        break;
      }
      if (after !== undefined && skewOk(a, after, afterLimit) && segmentClear(a, after, map)) {
        points.splice(k + 1, 1);
        changed = true;
        break;
      }
    }
  }

  const legs: Leg[] = [];
  for (let k = 0; k + 1 < points.length; k++) {
    const from = points[k];
    const to = points[k + 1];
    if (from === undefined || to === undefined) continue;
    const length = lengthOf(from, to);
    if (length < 1e-9) continue;
    legs.push({ from, to, dir: wordOf(from, to), length });
  }
  return legs;
}

/** Unit vector along a leg, from its start to its end. */
export function legUnit(leg: Leg): Vec {
  if (leg.length < 1e-9) return UNIT[leg.dir];
  return { x: (leg.to.x - leg.from.x) / leg.length, y: (leg.to.y - leg.from.y) / leg.length };
}

/** Distance travelled along a leg from its start (negative before it, beyond its length after it). */
export function alongLeg(leg: Leg, x: number, y: number): number {
  const u = legUnit(leg);
  return (x - leg.from.x) * u.x + (y - leg.from.y) * u.y;
}

/** Distance from a point to the closest of the legs. */
export function distanceToLegs(legs: readonly Leg[], x: number, y: number): number {
  let best = Infinity;
  for (const leg of legs) {
    const t = Math.min(Math.max(alongLeg(leg, x, y), 0), leg.length);
    const u = legUnit(leg);
    best = Math.min(best, Math.hypot(x - (leg.from.x + u.x * t), y - (leg.from.y + u.y * t)));
  }
  if (legs.length === 0) return 0;
  return best;
}

/** The corners of the legs from the current one on, preceded by the player's own position. */
export function pathAhead(legs: readonly Leg[], index: number, x: number, y: number): Vec[] {
  const points: Vec[] = [{ x, y }];
  for (const leg of legs.slice(index)) points.push(leg.to);
  return points;
}
