// SPDX-License-Identifier: Apache-2.0
import { PLAYER_SIZE, ROUND_MAP, squareOverlapsRect, type GameMap, type Vec } from '../game';
import { cellCenter, type Grid } from './grid';
import type { Direction } from './route';

/** The word changes when the player gets this close to the end of a leg, or passes it. */
export const CORNER_DISTANCE = 30;
/** A sideways offset from the leg up to this far does not change the word. */
export const LATERAL_TOLERANCE = 40;
/** A detour shorter than this between two parallel legs counts as a zigzag and is removed. */
export const ZIGZAG_MAX = 30;
/** Extra room kept around the player square when a leg is checked against the walls. */
const LEG_MARGIN = 4;
const SAMPLE_STEP = 2;

/** A straight stretch of the route, along one axis. */
export interface Leg {
  readonly from: Vec;
  readonly to: Vec;
  readonly dir: Direction;
  readonly length: number;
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

/** Removes short detours between two parallel legs going the same way, when the shortcut is clear. */
function removeZigzags(points: Vec[], map: GameMap): Vec[] {
  let current = tidy(points);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i + 3 < current.length; i++) {
      const p0 = current[i];
      const p1 = current[i + 1];
      const p2 = current[i + 2];
      const p3 = current[i + 3];
      if (p0 === undefined || p1 === undefined || p2 === undefined || p3 === undefined) continue;
      const d1 = directionOf(p0, p1);
      const d2 = directionOf(p1, p2);
      const d3 = directionOf(p2, p3);
      if (d1 === null || d2 === null || d1 !== d3) continue;
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > ZIGZAG_MAX) continue;
      const horizontal = d1 === 'left' || d1 === 'right';
      const first: Vec = horizontal ? { x: p3.x, y: p0.y } : { x: p0.x, y: p3.y };
      const second: Vec = horizontal ? { x: p0.x, y: p3.y } : { x: p3.x, y: p0.y };
      for (const corner of [first, second]) {
        if (segmentClear(p0, corner, map) && segmentClear(corner, p3, map)) {
          current = tidy([...current.slice(0, i + 1), corner, ...current.slice(i + 3)]);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }
  return current;
}

/** Turns a route of adjacent cells into straight legs: same-direction steps merged, zigzags removed. */
export function buildLegs(grid: Grid, cells: readonly number[], map: GameMap = ROUND_MAP): Leg[] {
  const points = removeZigzags(cells.map((cell) => cellCenter(grid, cell)), map);
  const legs: Leg[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const from = points[i];
    const to = points[i + 1];
    if (from === undefined || to === undefined) continue;
    const dir = directionOf(from, to);
    if (dir === null) continue;
    legs.push({ from, to, dir, length: Math.hypot(to.x - from.x, to.y - from.y) });
  }
  return legs;
}

export interface LegTrack {
  /** The leg the word comes from. */
  readonly index: number;
  /** Distance travelled along the leg, from its start. */
  readonly along: number;
  /** Signed sideways offset from the leg line (positive is to the right/down of the leg). */
  readonly lateral: number;
  /** True when the player is too far from the leg for the word to make sense: time to replan. */
  readonly offRoute: boolean;
}

/** Where the player is on the legs. Moves on to the next leg near the corner; never goes back. */
export function trackLegs(legs: readonly Leg[], startIndex: number, x: number, y: number): LegTrack | null {
  if (legs.length === 0) return null;
  let index = Math.min(Math.max(0, startIndex), legs.length - 1);
  const measure = (leg: Leg): { along: number; lateral: number } => {
    const u = UNIT[leg.dir];
    const dx = x - leg.from.x;
    const dy = y - leg.from.y;
    return { along: dx * u.x + dy * u.y, lateral: dx * -u.y + dy * u.x };
  };
  let leg = legs[index];
  if (leg === undefined) return null;
  let m = measure(leg);
  if (index < legs.length - 1 && m.along >= leg.length - CORNER_DISTANCE) {
    const next = legs[index + 1];
    if (next !== undefined) {
      index += 1;
      leg = next;
      m = measure(leg);
    }
  }
  const offRoute =
    Math.abs(m.lateral) > LATERAL_TOLERANCE ||
    m.along < -LATERAL_TOLERANCE ||
    m.along > leg.length + LATERAL_TOLERANCE;
  return { index, along: m.along, lateral: m.lateral, offRoute };
}

/** The direction that brings the player back onto the line of a leg. */
export function correction(leg: Leg, x: number, y: number): Direction {
  if (leg.dir === 'left' || leg.dir === 'right') return leg.from.y >= y ? 'down' : 'up';
  return leg.from.x >= x ? 'right' : 'left';
}

/** True when going on in the leg's direction from (x, y), sideways offset included, reaches the end of the leg. */
export function canReachEnd(leg: Leg, along: number, x: number, y: number, map: GameMap = ROUND_MAP): boolean {
  const remaining = leg.length - along;
  if (remaining <= 0) return true;
  const u = UNIT[leg.dir];
  // The player's own square, with no margin: pressed against a wall is still a way through.
  return segmentClear({ x, y }, { x: x + u.x * remaining, y: y + u.y * remaining }, map, 0);
}

/** The corners of the legs from the current one on, preceded by the player's own position. */
export function pathAhead(legs: readonly Leg[], index: number, x: number, y: number): Vec[] {
  const points: Vec[] = [{ x, y }];
  for (const leg of legs.slice(index)) points.push(leg.to);
  return points;
}

