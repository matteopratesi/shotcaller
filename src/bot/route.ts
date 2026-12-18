// SPDX-License-Identifier: Apache-2.0
import { PLAYER_SPEED } from '../game';
import { cellCenter, cellIndexAt, nearestFreeCell, type Grid } from './grid';
import { buildLegs, type Leg } from './legs';

export type Direction = 'left' | 'right' | 'up' | 'down';

/** A path of adjacent free cells, from the player's cell to a cell touching `core`. */
export interface Route {
  readonly cells: readonly number[];
  /** The same path as straight legs: the caller's words come from these. */
  readonly legs: readonly Leg[];
  /** Index of the core the route leads to. */
  readonly core: number;
}

export interface Heading {
  /** Direction of the route step the player is on (what the caller says). */
  readonly step: Direction;
  /** Direction to press now: first lines the player up with the route, then follows it. */
  readonly move: Direction;
  /** Index in `route.cells` of the cell the player is heading to. */
  readonly index: number;
}

/** Distance from a route line below which the player counts as lined up: half a fixed step. */
export const ALIGN_TOLERANCE = PLAYER_SPEED / 60 / 2;

const NEIGHBORS: readonly { dir: Direction; dc: number; dr: number }[] = [
  { dir: 'right', dc: 1, dr: 0 },
  { dir: 'left', dc: -1, dr: 0 },
  { dir: 'down', dc: 0, dr: 1 },
  { dir: 'up', dc: 0, dr: -1 },
];

function neighbor(grid: Grid, cell: number, dc: number, dr: number): number {
  const col = (cell % grid.cols) + dc;
  const row = Math.floor(cell / grid.cols) + dr;
  if (col < 0 || col >= grid.cols || row < 0 || row >= grid.rows) return -1;
  return row * grid.cols + col;
}

/**
 * Shortest route, in cells, from the player to the closest core not yet taken. One
 * breadth-first search runs from all target cells at once (cost O(cells)); the route
 * then descends the distance field, keeping straight whenever it can.
 */
export function findRoute(
  grid: Grid,
  x: number,
  y: number,
  taken: readonly boolean[],
): Route | null {
  const start = nearestFreeCell(grid, x, y);
  if (start < 0) return null;
  const total = grid.cols * grid.rows;
  const dist = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < total; i++) {
    const core = grid.coreAt[i] ?? -1;
    if (grid.free[i] === 1 && core >= 0 && taken[core] !== true) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail && dist[start] === -1) {
    const current = queue[head++] ?? 0;
    const next = (dist[current] ?? 0) + 1;
    for (const n of NEIGHBORS) {
      const cell = neighbor(grid, current, n.dc, n.dr);
      if (cell < 0 || grid.free[cell] !== 1 || dist[cell] !== -1) continue;
      dist[cell] = next;
      queue[tail++] = cell;
    }
  }
  if (dist[start] === -1) return null;

  const cells = [start];
  let current = start;
  let last: Direction | null = null;
  while ((dist[current] ?? 0) > 0) {
    const want = (dist[current] ?? 0) - 1;
    let chosen = -1;
    let chosenDir: Direction | null = null;
    for (const n of NEIGHBORS) {
      const cell = neighbor(grid, current, n.dc, n.dr);
      if (cell < 0 || dist[cell] !== want) continue;
      if (chosen < 0 || n.dir === last) {
        chosen = cell;
        chosenDir = n.dir;
        if (n.dir === last) break;
      }
    }
    if (chosen < 0) return null;
    cells.push(chosen);
    current = chosen;
    last = chosenDir;
  }
  return { cells, legs: buildLegs(grid, cells), core: grid.coreAt[current] ?? -1 };
}

/** Direction of the move between two adjacent cells. */
export function stepDirection(grid: Grid, from: number, to: number): Direction {
  const d = to - from;
  if (d === 1) return 'right';
  if (d === -1) return 'left';
  return d === grid.cols ? 'down' : 'up';
}

/** Where the player is on the route and what to press; null at the end or without a route. */
export function heading(grid: Grid, route: Route, x: number, y: number): Heading | null {
  const cells = route.cells;
  const here = cellIndexAt(grid, x, y);
  const at = here < 0 ? -1 : cells.lastIndexOf(here);
  let index: number;
  let step: Direction;
  if (at >= 0) {
    if (at >= cells.length - 1) {
      // In the last cell: walk to its center, where the core is surely touched.
      const last = cells[at];
      if (last === undefined) return null;
      const c = cellCenter(grid, last);
      const dx = c.x - x;
      const dy = c.y - y;
      if (Math.abs(dx) <= ALIGN_TOLERANCE && Math.abs(dy) <= ALIGN_TOLERANCE) return null;
      const move: Direction =
        Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      return { step: move, move, index: at };
    }
    const from = cells[at];
    const to = cells[at + 1];
    if (from === undefined || to === undefined) return null;
    index = at + 1;
    step = stepDirection(grid, from, to);
  } else {
    // Off the route (pushed away by a wall corner): head for the closest route cell.
    let bestDistance = Infinity;
    index = -1;
    cells.forEach((cell, i) => {
      const c = cellCenter(grid, cell);
      const distance = Math.hypot(c.x - x, c.y - y);
      if (distance < bestDistance) {
        bestDistance = distance;
        index = i;
      }
    });
    const cell = cells[index];
    if (cell === undefined) return null;
    const c = cellCenter(grid, cell);
    step =
      Math.abs(c.x - x) >= Math.abs(c.y - y) ? (c.x >= x ? 'right' : 'left') : c.y >= y ? 'down' : 'up';
  }
  const targetCell = cells[index];
  if (targetCell === undefined) return null;
  const target = cellCenter(grid, targetCell);
  if (step === 'left' || step === 'right') {
    const error = target.y - y;
    if (Math.abs(error) > ALIGN_TOLERANCE) return { step, move: error > 0 ? 'down' : 'up', index };
  } else {
    const error = target.x - x;
    if (Math.abs(error) > ALIGN_TOLERANCE) return { step, move: error > 0 ? 'right' : 'left', index };
  }
  return { step, move: step, index };
}
