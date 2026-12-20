// SPDX-License-Identifier: Apache-2.0
import { PLAYER_SIZE, squareOverlapsRect, type GameMap, type Vec } from '../game';
import { cellCenter, cellIndexAt, isSwept, type Grid } from './grid';
import type { Direction } from './route';

/** A leg shorter than this has no word of its own: it is joined to a neighbor when it can be. */
export const MIN_LEG = 80;
/** The player is off the route when it is further than this from the legs. */
export const OFF_ROUTE_DISTANCE = 100;
/** Extra room kept around the player square when a leg is checked against the walls. */
const LEG_MARGIN = 8;

/** A straight stretch of the route, along one axis. */
export interface Leg {
  readonly from: Vec;
  readonly to: Vec;
  readonly dir: Direction;
  readonly length: number;
  /** Distance from the end of the leg to the wall it ends against, when the turn is made by the wall. */
  readonly overrun?: number;
  /** True when the turn at the end of the leg is too tight to succeed if the player is 24 units off. */
  readonly narrow?: boolean;
}

/** How far, along a leg, a player may turn too early or too late and still make the turn. */
export const TURN_ERROR = 24;
/** A leg that ends against a wall closer than this is a wall leg: the wall makes the turn. */
export const OVERRUN_MAX = 100;
/** The corner of an open turn is moved by 12 to 48 units to make the turn easier. */
const CORNER_SHIFTS: readonly number[] = [12, -12, 24, -24, 36, -36, 48, -48];
/** A leg longer than this has at most `SWEPT_SHARE` of its points in swept cells. */
const SWEPT_LENGTH = 100;
const SWEPT_SHARE = 0.25;
/** A first leg shorter than this, only there to line the player up, can be dropped. */
export const HOP_MAX = 100;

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
export function segmentClear(a: Vec, b: Vec, map: GameMap, margin: number = LEG_MARGIN): boolean {
  if (Math.abs(a.x - b.x) < 1e-9 || Math.abs(a.y - b.y) < 1e-9) return alignedClear(a, b, map, margin);
  const half = PLAYER_SIZE / 2;
  if (a.x < half || a.x > map.width - half || a.y < half || a.y > map.height - half) return false;
  if (b.x < half || b.x > map.width - half || b.y < half || b.y > map.height - half) return false;
  const reach = (PLAYER_SIZE + margin) / 2;
  return !map.walls.some((wall) =>
    crossesBox(a, b, wall.x - reach, wall.y - reach, wall.x + wall.w + reach, wall.y + wall.h + reach),
  );
}

/** True when the segment from `a` to `b` goes through the inside of the box; touching its border does not count. */
function crossesBox(a: Vec, b: Vec, left: number, top: number, right: number, bottom: number): boolean {
  let enter = 0;
  let leave = 1;
  const axes: readonly (readonly [number, number, number, number])[] = [
    [a.x, b.x - a.x, left, right],
    [a.y, b.y - a.y, top, bottom],
  ];
  for (const [from, delta, low, high] of axes) {
    if (Math.abs(delta) < 1e-12) {
      if (from <= low || from >= high) return false;
      continue;
    }
    const t1 = (low - from) / delta;
    const t2 = (high - from) / delta;
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
  }
  return enter < leave - 1e-9;
}

/** Exact for a segment along an axis: the square sweeps a rectangle, checked against the walls. */
function alignedClear(a: Vec, b: Vec, map: GameMap, margin: number): boolean {
  const half = PLAYER_SIZE / 2;
  const reach = (PLAYER_SIZE + margin) / 2;
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  if (minX < half || maxX > map.width - half || minY < half || maxY > map.height - half) return false;
  return !map.walls.some(
    (wall) =>
      minX - reach < wall.x + wall.w && maxX + reach > wall.x && minY - reach < wall.y + wall.h && maxY + reach > wall.y,
  );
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
function squareCorners(points: Vec[], grid: Grid, map: GameMap): Vec[] {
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
      if (isSwept(grid, corner.x, corner.y)) continue;
      if (!segmentClear(p0, corner, map) || !segmentClear(corner, p3, map)) continue;
      if (!sweptOk(grid, p0, corner) || !sweptOk(grid, corner, p3)) continue;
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
/** A first hop is dropped when the player is up to this far aside, if the second leg is not the last. */
export const HOP_SKEW = 100;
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
 * True when a straight line keeps off the drone lanes: a line longer than `SWEPT_LENGTH` has at
 * most a quarter of its points in swept cells, unless it starts inside one already.
 */
function sweptOk(grid: Grid, a: Vec, b: Vec): boolean {
  const length = lengthOf(a, b);
  if (length <= SWEPT_LENGTH || isSwept(grid, a.x, a.y)) return true;
  const n = Math.max(1, Math.ceil(length / 4));
  let swept = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (isSwept(grid, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) swept++;
  }
  return swept <= SWEPT_SHARE * (n + 1);
}

/** Distance along the axis of the word of `a` to `b`. */
function axisLength(a: Vec, b: Vec): number {
  const u = UNIT[wordOf(a, b)];
  return (b.x - a.x) * u.x + (b.y - a.y) * u.y;
}

/**
 * How far past the corner `b` the player goes before a wall stops it, when the wall makes the
 * turn: it is within `OVERRUN_MAX`, the way after is clear from the stopping point, and the
 * stretch to it is not swept. Null when the turn is open.
 */
function wallStop(grid: Grid, a: Vec, b: Vec, c: Vec, map: GameMap): number | null {
  const u = UNIT[wordOf(a, b)];
  const v = UNIT[wordOf(b, c)];
  if (Math.abs(u.x * v.x + u.y * v.y) > 0.5) return null;
  let d = 0;
  while (d < OVERRUN_MAX && squareFree(map, b.x + u.x * (d + 1), b.y + u.y * (d + 1), 0)) d++;
  if (d >= OVERRUN_MAX) return null;
  const stop = { x: b.x + u.x * d, y: b.y + u.y * d };
  const reach = Math.min(axisLength(b, c), OVERRUN_MAX);
  if (!segmentClear(stop, { x: stop.x + v.x * reach, y: stop.y + v.y * reach }, map, 0)) return null;
  for (let k = 0; k <= d; k += 4) {
    if (isSwept(grid, b.x + u.x * k, b.y + u.y * k)) return null;
  }
  return d;
}

/** True when the turn at `b` still works if the player turns `error` units too early or too late. */
function turnSucceeds(a: Vec, b: Vec, c: Vec, map: GameMap, error: number = TURN_ERROR): boolean {
  const u = UNIT[wordOf(a, b)];
  const v = UNIT[wordOf(b, c)];
  const reach = Math.min(axisLength(b, c), OVERRUN_MAX);
  for (const e of [-error, error]) {
    const at = { x: b.x + u.x * e, y: b.y + u.y * e };
    if (!segmentClear(b, at, map, 0)) return false;
    if (!segmentClear(at, { x: at.x + v.x * reach, y: at.y + v.y * reach }, map, 0)) return false;
  }
  return true;
}

/** True when the turn from `leg` to `next` works with the player `error` units off. */
export function legTurnSucceeds(leg: Leg, next: Leg, map: GameMap, error: number = TURN_ERROR): boolean {
  return turnSucceeds(leg.from, leg.to, next.to, map, error);
}

/** Moves the corners of open turns that fail with a player 24 units off, 12 to 48 units along the leg. */
function shiftCorners(grid: Grid, points: Vec[], map: GameMap): void {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i + 1 < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const c = points[i + 1];
      if (a === undefined || b === undefined || c === undefined) continue;
      if (wordOf(b, c) === wordOf(a, b) || wallStop(grid, a, b, c, map) !== null || turnSucceeds(a, b, c, map)) continue;
      const u = UNIT[wordOf(a, b)];
      const last = c === points[points.length - 1];
      for (const d of CORNER_SHIFTS) {
        const moved = { x: b.x + u.x * d, y: b.y + u.y * d };
        if (axisLength(a, moved) < 20 || wordOf(a, moved) !== wordOf(a, b) || wordOf(moved, c) !== wordOf(b, c)) continue;
        if (isSwept(grid, moved.x, moved.y)) continue;
        if (!segmentClear(a, moved, map) || !segmentClear(moved, c, map)) continue;
        if (!sweptOk(grid, a, moved) || !sweptOk(grid, moved, c)) continue;
        if (!skewOk(a, moved, MAX_SKEW + 10) || !skewOk(moved, c, last ? MAX_FINAL_SKEW : MAX_SKEW + 10)) continue;
        if (wallStop(grid, a, moved, c, map) === null && !turnSucceeds(a, moved, c, map)) continue;
        points[i] = moved;
        break;
      }
    }
  }
}

/**
 * Cuts a long leg that runs too much in swept cells at its first swept point: the leg before it
 * ends at the lane, the one after starts inside it. Both go the same way, so nothing turns.
 */
function splitSwept(grid: Grid, points: Vec[]): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a === undefined || b === undefined || sweptOk(grid, a, b)) continue;
    const n = Math.max(1, Math.ceil(lengthOf(a, b) / 4));
    for (let k = 1; k <= n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      if (!isSwept(grid, p.x, p.y)) continue;
      points.splice(i + 1, 0, p);
      break;
    }
  }
}

/** Drops the corner of two consecutive legs that go opposite ways: a spur. */
function removeSpurs(points: Vec[], map: GameMap): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 1; i + 1 < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const c = points[i + 1];
      if (a === undefined || b === undefined || c === undefined) continue;
      if (wordOf(a, b) !== oppositeOf(wordOf(b, c)) || !segmentClear(a, c, map)) continue;
      points.splice(i, 1);
      changed = true;
      break;
    }
  }
}

/**
 * Drops a first leg shorter than `HOP_MAX` that only lines the player up, when the second leg can
 * be walked from where the player is. The second leg then starts at the player.
 */
export function withoutHop(legs: readonly Leg[], p: Vec, map: GameMap): readonly Leg[] {
  const first = legs[0];
  const second = legs[1];
  if (first === undefined || second === undefined || first.length >= HOP_MAX) return legs;
  const u = UNIT[second.dir];
  const lastLeg = legs[legs.length - 1] === second;
  if (wordOf(p, second.to) !== second.dir || lengthOf(p, second.to) < 1) return legs;
  if (!skewOk(p, second.to, lastLeg ? MAX_FINAL_SKEW : HOP_SKEW)) return legs;
  const reach = axisLength(p, second.to);
  if (!segmentClear(p, { x: p.x + u.x * reach, y: p.y + u.y * reach }, map, 0)) return legs;
  if (!segmentClear(p, second.to, map, 0)) return legs;
  return [{ ...second, from: p, length: lengthOf(p, second.to) }, ...legs.slice(2)];
}

/**
 * Turns a route of adjacent cells into long straight legs, as few as the walls allow: from each
 * point the leg is stretched as far as the player square (with a margin) goes through without
 * touching a wall, and its drift from the axis of its word stays small. A leg shorter than
 * `MIN_LEG` is then joined to a neighbor when the joined leg is still straight and clear.
 */
export function buildLegs(grid: Grid, cells: readonly number[], map: GameMap): Leg[] {
  const centers = squareCorners(cells.map((cell) => cellCenter(grid, cell)), grid, map);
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
      if (to === undefined || !skewOk(from, to, limit) || !cellsFree(grid, from, to) || !sweptOk(grid, from, to)) break;
      reach = j;
    }
    let best = i + 1;
    for (let j = reach; j > i + 1; j--) {
      const to = centers[j];
      if (to !== undefined && segmentClear(from, to, map) && sweptOk(grid, from, to)) {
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
      if (before !== undefined && skewOk(before, b, beforeLimit) && segmentClear(before, b, map) && sweptOk(grid, before, b)) {
        points.splice(k, 1);
        changed = true;
        break;
      }
      if (after !== undefined && skewOk(a, after, afterLimit) && segmentClear(a, after, map) && sweptOk(grid, a, after)) {
        points.splice(k + 1, 1);
        changed = true;
        break;
      }
    }
  }

  splitSwept(grid, points);
  shiftCorners(grid, points, map);
  removeSpurs(points, map);
  const legs: Leg[] = [];
  for (let k = 0; k + 1 < points.length; k++) {
    const from = points[k];
    const to = points[k + 1];
    const after = points[k + 2];
    if (from === undefined || to === undefined) continue;
    const length = lengthOf(from, to);
    if (length < 1e-9) continue;
    const turns = after !== undefined && wordOf(to, after) !== wordOf(from, to);
    const overrun = after === undefined || !turns ? null : wallStop(grid, from, to, after, map);
    const narrow = after !== undefined && turns && overrun === null && !turnSucceeds(from, to, after, map);
    legs.push({
      from,
      to,
      dir: wordOf(from, to),
      length,
      ...(overrun === null ? {} : { overrun }),
      ...(narrow ? { narrow } : {}),
    });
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
